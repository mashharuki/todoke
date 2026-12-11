import { describe, expect, it } from "vitest";
import { payload } from "../../../web/test/payload";
import { createApp } from "../../src/app";
import { buildDashboard } from "../../src/settlement/dashboard";
import {
  acceptReceipts,
  executeSettlement,
  expireEscrows,
  fundTicket,
} from "../../src/settlement/service";
import { MemoryFundingStore } from "../../src/settlement/store";
import { FakeLedger } from "../helpers/fake-ledger";

const NOW = 1_800_000_000;
const SETTLE = NOW + 200; // past FinishAfter (20 s + 10 s per unit) plus the settle margin
const AFTER_DEADLINE = NOW + 3600 + 3600; // pass expiry + default grace

async function scenario() {
  const store = new MemoryFundingStore();
  const ledger = new FakeLedger();
  const upper = payload({ ticketId: "t-up", tier: "upper", amount: "15", zoneId: "NOTO-WAJIMA" });
  await store.registerTicket(upper);
  await fundTicket(store, ledger, upper);
  await executeSettlement(
    store,
    ledger,
    await acceptReceipts(store, [{ receiptId: "r1", ticketId: "t-up", amount: "12" }], SETTLE),
  );
  return { store, ledger };
}

describe("buildDashboard", () => {
  it("tracks each funding source separately: settled vs still locked", async () => {
    const { store } = await scenario();
    const d = await buildDashboard(store, SETTLE);
    // 12 settled: 10 prefecture units first, then 2 NGO units. 3 NGO units are still locked.
    expect(d.totals.prefecture).toEqual({ locked: 0, expired: 0, settled: 10, returned: 0 });
    expect(d.totals.ngo).toEqual({ locked: 3, expired: 0, settled: 2, returned: 0 });
    expect(d.tickets[0]).toMatchObject({
      ticketId: "t-up",
      zoneId: "NOTO-WAJIMA",
      funding: "funded",
      oracleSnapshotId: "ABC@7",
      policyVersion: "demo-policy-v1",
    });
  });

  it("shows expired units as awaiting return, then as returned after the Keeper ran", async () => {
    const { store, ledger } = await scenario();
    const before = await buildDashboard(store, AFTER_DEADLINE);
    expect(before.totals.ngo).toEqual({ locked: 0, expired: 3, settled: 2, returned: 0 });

    await expireEscrows(store, ledger, AFTER_DEADLINE);
    const after = await buildDashboard(store, AFTER_DEADLINE);
    expect(after.totals.ngo).toEqual({ locked: 0, expired: 0, settled: 2, returned: 3 });
    expect(after.totals.prefecture.settled).toBe(10);
  });

  it("conserves units: every funded unit is in exactly one bucket", async () => {
    const { store, ledger } = await scenario();
    await expireEscrows(store, ledger, AFTER_DEADLINE);
    const d = await buildDashboard(store, AFTER_DEADLINE);
    const sum = (c: { locked: number; expired: number; settled: number; returned: number }) =>
      c.locked + c.expired + c.settled + c.returned;
    expect(sum(d.totals.prefecture) + sum(d.totals.ngo)).toBe(15);
  });

  it("carries the ledger transaction hashes of every step", async () => {
    const { store, ledger } = await scenario();
    await expireEscrows(store, ledger, AFTER_DEADLINE);
    const escrows = (await buildDashboard(store, AFTER_DEADLINE)).tickets[0]?.escrows ?? [];
    expect(escrows.every((e) => e.createTxHash.startsWith("CREATE-"))).toBe(true);
    expect(escrows.filter((e) => e.finishTxHash?.startsWith("FIN-"))).toHaveLength(12);
    expect(escrows.filter((e) => e.cancelTxHash?.startsWith("CAN-"))).toHaveLength(3);
  });

  it("is empty before anything is funded", async () => {
    const d = await buildDashboard(new MemoryFundingStore(), NOW);
    expect(d.tickets).toEqual([]);
    expect(d.totals.ngo).toEqual({ locked: 0, expired: 0, settled: 0, returned: 0 });
  });
});

describe("GET /api/demo/dashboard", () => {
  it("serves the dashboard, and 503s when settlement is not configured", async () => {
    const { store, ledger } = await scenario();
    const on = createApp({ settlement: { store, ledger }, now: () => SETTLE });
    const res = await on.request("/api/demo/dashboard");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ totals: { prefecture: { settled: 10 } } });
    expect((await createApp().request("/api/demo/dashboard")).status).toBe(503);
  });
});
