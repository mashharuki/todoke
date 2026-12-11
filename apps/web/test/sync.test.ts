import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { getReceiptStatus } from "../src/api-client";
import { RegisterStore } from "../src/offline/register-store";
import { type SettlementApi, type SettleResponse, syncReceipts } from "../src/offline/sync";
import { NOW, payload } from "./helpers";

let n = 0;
const open = () => RegisterStore.open(`sync-${n++}`);

async function storeWith(...purchases: [receiptId: string, amount: string][]) {
  const store = await open();
  for (const [receiptId, amount] of purchases) {
    await store.accept(payload(), { receiptId, amount, now: NOW, token: "signed-pass" });
  }
  return store;
}

/** A settlement site whose answers the test controls. */
function fakeApi(over: {
  response?: Partial<SettleResponse>;
  progress?: Record<string, { units: number; finished: number }>;
  fail?: boolean;
}) {
  const sent: { receiptId: string; ticketId: string; amount: string; token: string }[][] = [];
  const api: SettlementApi = {
    async settle(receipts) {
      if (over.fail) throw new TypeError("network down");
      sent.push(receipts);
      return {
        accepted: receipts.map((r) => r.receiptId),
        resumed: [],
        alreadySettled: [],
        rejected: [],
        ...over.response,
      };
    },
    async status(receiptId) {
      return over.progress?.[receiptId];
    },
  };
  return { api, sent };
}

describe("syncReceipts", () => {
  it("sends the receipts and marks the ones the ledger shows as settled", async () => {
    const store = await storeWith(["r1", "3"], ["r2", "2"]);
    const { api, sent } = fakeApi({
      progress: { r1: { units: 3, finished: 3 }, r2: { units: 2, finished: 2 } },
    });

    const result = await syncReceipts(store, api, NOW + 100);
    expect(result).toEqual({ pending: 2, settled: 2, rejected: [] });
    expect(sent[0]).toEqual([
      { receiptId: "r1", ticketId: "t-1", amount: "3", token: "signed-pass" },
      { receiptId: "r2", ticketId: "t-1", amount: "2", token: "signed-pass" },
    ]);
    expect(await store.unsettled()).toEqual([]);
    expect((await store.receipts()).every((r) => r.settledAt === NOW + 100)).toBe(true);
  });

  it("does not call the server again once everything is settled", async () => {
    const store = await storeWith(["r1", "3"]);
    const { api, sent } = fakeApi({ progress: { r1: { units: 3, finished: 3 } } });
    await syncReceipts(store, api, NOW);
    expect(await syncReceipts(store, api, NOW)).toEqual({ pending: 0, settled: 0, rejected: [] });
    expect(sent).toHaveLength(1);
  });

  it("does not treat 'accepted' as 'settled': it keeps sending until the ledger is done", async () => {
    const store = await storeWith(["r1", "3"]);
    const progress: Record<string, { units: number; finished: number }> = {
      r1: { units: 3, finished: 1 },
    };
    const { api, sent } = fakeApi({ progress });

    expect((await syncReceipts(store, api, NOW)).settled).toBe(0);
    expect(await store.unsettled()).toHaveLength(1);

    progress.r1 = { units: 3, finished: 3 };
    expect((await syncReceipts(store, api, NOW + 5)).settled).toBe(1);
    expect(await store.unsettled()).toHaveLength(0);
    expect(sent).toHaveLength(2); // sent again, which the server treats as a resume
  });

  it("keeps a refused receipt pending and reports the reason", async () => {
    const store = await storeWith(["r1", "3"], ["r2", "2"]);
    const { api } = fakeApi({
      response: {
        accepted: ["r1"],
        rejected: [{ receiptId: "r2", reason: "exceeds-funding" }],
      },
      progress: { r1: { units: 3, finished: 3 }, r2: { units: 2, finished: 2 } },
    });
    const result = await syncReceipts(store, api, NOW);
    expect(result).toMatchObject({
      pending: 2,
      settled: 1,
      rejected: [{ receiptId: "r2", reason: "exceeds-funding" }],
    });
    expect((await store.unsettled()).map((r) => r.receiptId)).toEqual(["r2"]);
  });

  it("counts a receipt the server already settled earlier", async () => {
    const store = await storeWith(["r1", "3"]);
    const { api } = fakeApi({
      response: { accepted: [], alreadySettled: ["r1"] },
      progress: { r1: { units: 3, finished: 3 } },
    });
    expect((await syncReceipts(store, api, NOW)).settled).toBe(1);
  });

  it("changes nothing when there is no network, so the next run starts from the same place", async () => {
    const store = await storeWith(["r1", "3"]);
    await expect(syncReceipts(store, fakeApi({ fail: true }).api, NOW)).rejects.toThrow(
      "network down",
    );
    expect(await store.unsettled()).toHaveLength(1);
  });

  it("does not mark a receipt the server does not know", async () => {
    const store = await storeWith(["r1", "3"]);
    const { api } = fakeApi({ progress: {} }); // accepted, but no status
    expect((await syncReceipts(store, api, NOW)).settled).toBe(0);
  });
});

describe("RegisterStore.markSettled", () => {
  it("ignores unknown IDs and never overwrites the first settlement time", async () => {
    const store = await storeWith(["r1", "3"]);
    await store.markSettled(["r1", "ghost"], 100);
    await store.markSettled(["r1"], 200);
    const [receipt] = await store.receipts();
    expect(receipt?.settledAt).toBe(100);
    expect(await store.receipts()).toHaveLength(1);
  });

  it("leaves the balance and the receipt contents untouched", async () => {
    const store = await storeWith(["r1", "3"]);
    const before = (await store.receipts())[0];
    await store.markSettled(["r1"], 100);
    expect({ ...(await store.receipts())[0], settledAt: undefined }).toEqual({
      ...before,
      settledAt: undefined,
    });
    expect(await store.remaining(payload())).toBe(7_000_000n);
  });
});

describe("getReceiptStatus", () => {
  it("returns the progress, and undefined for an unknown receipt", async () => {
    const ok = (async () => Response.json({ units: 3, finished: 2 })) as typeof fetch;
    expect(await getReceiptStatus("http://api", "r1", ok)).toEqual({ units: 3, finished: 2 });

    const missing = (async () =>
      Response.json(
        { error: { code: "receipt_not_found", message: "no" } },
        { status: 404 },
      )) as typeof fetch;
    expect(await getReceiptStatus("http://api", "ghost", missing)).toBeUndefined();

    const down = (async () => new Response("x", { status: 500 })) as typeof fetch;
    await expect(getReceiptStatus("http://api", "r1", down)).rejects.toMatchObject({ status: 500 });
  });
});
