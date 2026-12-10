import { describe, expect, it } from "vitest";
// The register's sync logic (browser code) against the real settlement API.
import {
  type SettlementApi,
  type SettleResponse,
  type SyncStore,
  syncReceipts,
} from "../../../web/src/offline/sync";
import { payload } from "../../../web/test/payload";
import { createApp } from "../../src/app";
import { fundTicket } from "../../src/settlement/service";
import { FundingStore } from "../../src/settlement/store";
import { FakeLedger } from "../helpers/fake-ledger";
import { jsonPoster } from "../helpers/http";

const NOW = 1_800_000_000;
const SETTLE = NOW + 60; // past FinishAfter

/** A register holding receipts, reduced to what the sync touches (no IndexedDB in this package). */
function fakeRegister(receipts: { receiptId: string; units: number }[]) {
  const settled = new Map<string, number>();
  const store = {
    async unsettled() {
      return receipts
        .filter((r) => !settled.has(r.receiptId))
        .map((r) => ({
          receiptId: r.receiptId,
          ticketId: "t-1",
          amountMicro: BigInt(r.units) * 1_000_000n,
          balanceAfterMicro: 0n,
          acceptedAt: NOW,
        }));
    },
    async markSettled(ids: string[], now: number) {
      for (const id of ids) settled.set(id, now);
    },
  } satisfies SyncStore;
  return { store, settled };
}

async function setup() {
  const funding = new FundingStore();
  const ledger = new FakeLedger();
  const pass = payload();
  funding.registerTicket(pass);
  await fundTicket(funding, ledger, pass);
  const app = createApp({ settlement: { store: funding, ledger }, now: () => SETTLE });
  const post = jsonPoster(app);

  // The same two calls the browser makes.
  const api: SettlementApi = {
    async settle(receipts) {
      return (await (await post("/api/demo/settlements", { receipts })).json()) as SettleResponse;
    },
    async status(receiptId) {
      const res = await app.request(`/api/demo/receipts/${receiptId}`);
      return res.status === 404
        ? undefined
        : ((await res.json()) as { units: number; finished: number });
    },
  };
  return { api, ledger, funding };
}

describe("register sync against the real settlement API", () => {
  it("settles every receipt, and then stops sending", async () => {
    const { api, ledger } = await setup();
    const { store, settled } = fakeRegister([
      { receiptId: "r1", units: 3 },
      { receiptId: "r2", units: 2 },
    ]);

    // The first run is accepted; Finish runs in the background, so poll like the register does.
    for (let i = 0; i < 20 && settled.size < 2; i++) {
      await syncReceipts(store, api, SETTLE);
      await new Promise((r) => setTimeout(r, 5));
    }
    expect([...settled.keys()].sort()).toEqual(["r1", "r2"]);
    expect(ledger.finished).toHaveLength(5); // 3 + 2 units, each finished once

    // Nothing is pending any more: no further calls reach the ledger.
    expect(await syncReceipts(store, api, SETTLE)).toEqual({
      pending: 0,
      settled: 0,
      rejected: [],
    });
    expect(ledger.finished).toHaveLength(5);
  });

  it("keeps a receipt the funding cannot cover pending, with the reason", async () => {
    const { api, ledger } = await setup();
    const { store, settled } = fakeRegister([{ receiptId: "big", units: 11 }]); // pass has 10 units

    const result = await syncReceipts(store, api, SETTLE);
    expect(result.rejected).toEqual([{ receiptId: "big", reason: "exceeds-funding" }]);
    expect(settled.size).toBe(0);
    expect(ledger.finished).toHaveLength(0);
  });

  it("resends after a failed Finish and still pays each unit once", async () => {
    const { api, ledger } = await setup();
    ledger.failFinishTimes = 1; // the first Finish fails, as on a flaky network
    const { store, settled } = fakeRegister([{ receiptId: "r1", units: 3 }]);

    for (let i = 0; i < 20 && settled.size < 1; i++) {
      await syncReceipts(store, api, SETTLE);
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(settled.has("r1")).toBe(true);
    expect(ledger.finished).toHaveLength(3);
    expect(new Set(ledger.finished).size).toBe(3); // no unit was finished twice
  });
});
