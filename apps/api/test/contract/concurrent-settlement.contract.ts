import { describe, expect, it } from "vitest";
import { payload as ticket } from "../../../web/test/payload";
import {
  acceptReceipts,
  executeSettlement,
  expireEscrows,
  fundTicket,
} from "../../src/settlement/service";
import type { FundingStore } from "../../src/settlement/store";
import { FakeLedger } from "../helpers/fake-ledger";

const NOW = 1_800_000_000;
const SETTLE = NOW + 200; // past FinishAfter (20 s + 10 s per unit) plus the settle margin
const receipt = (receiptId: string, amount: string) => ({ receiptId, ticketId: "t-1", amount });

async function funded(make: (now: number) => FundingStore) {
  const store = make(SETTLE);
  const ledger = new FakeLedger();
  const payload = ticket();
  await store.registerTicket(payload);
  await fundTicket(store, ledger, payload);
  return { store, ledger };
}

/** The whole path a shop's receipt takes, as one request would run it. */
const settle = async (
  store: FundingStore,
  ledger: FakeLedger,
  receipts: ReturnType<typeof receipt>[],
) => {
  const plan = await acceptReceipts(store, receipts, SETTLE);
  await executeSettlement(store, ledger, plan);
  return plan;
};

/** Runs against every FundingStore implementation: the whole path, with requests racing. */
export function concurrentSettlementContract(name: string, make: (now: number) => FundingStore) {
  describe(`concurrent settlement never pays twice: ${name}`, () => {
    it("settles one receipt ID sent 15 times at once exactly once", async () => {
      const { store, ledger } = await funded(make);
      const plans = await Promise.all(
        Array.from({ length: 15 }, () => settle(store, ledger, [receipt("r1", "3")])),
      );
      expect(plans.filter((p) => p.assignments.length === 1)).toHaveLength(1);
      expect(ledger.finished).toHaveLength(3);
      expect(new Set(ledger.finished).size).toBe(3); // no unit finished twice
      expect(await store.escrowsOfReceipt("r1")).toHaveLength(3);
    });

    it("never gives one unit to two receipts: 6 + 6 units from 10 settles exactly one", async () => {
      const { store, ledger } = await funded(make);
      const plans = await Promise.all([
        settle(store, ledger, [receipt("rA", "6")]),
        settle(store, ledger, [receipt("rB", "6")]),
      ]);
      expect(plans.flatMap((p) => p.assignments)).toHaveLength(1);
      expect(plans.flatMap((p) => p.rejected)).toEqual([
        expect.objectContaining({ reason: "exceeds-funding" }),
      ]);
      expect(ledger.finished).toHaveLength(6);
      expect(new Set(ledger.finished).size).toBe(6);
    });

    it("lets a receipt that lost a race for some units settle from the units left over", async () => {
      const { store, ledger } = await funded(make);
      // 4 + 4 + 2 fit in 10 units: whatever order the requests interleave, all three settle
      const plans = await Promise.all([
        settle(store, ledger, [receipt("rA", "4")]),
        settle(store, ledger, [receipt("rB", "4")]),
        settle(store, ledger, [receipt("rC", "2")]),
      ]);
      expect(plans.flatMap((p) => p.rejected)).toEqual([]);
      expect(ledger.finished).toHaveLength(10);
      expect(new Set(ledger.finished).size).toBe(10);
    });

    it("lets two workers run the same plan and still finishes each unit once", async () => {
      const { store, ledger } = await funded(make);
      const plan = await acceptReceipts(store, [receipt("r1", "5")], SETTLE);
      await Promise.all([
        executeSettlement(store, ledger, plan),
        executeSettlement(store, ledger, plan),
        executeSettlement(store, ledger, plan),
      ]);
      expect(ledger.finished).toHaveLength(5);
      expect(new Set(ledger.finished).size).toBe(5);
    });

    it("does not let the Keeper and a settlement send the same unit twice", async () => {
      const { store, ledger } = await funded(make);
      const plan = await acceptReceipts(store, [receipt("r1", "10")], SETTLE);
      const afterDeadline = NOW + 3600 + 3600 + 1;
      await Promise.all([
        executeSettlement(store, ledger, plan),
        expireEscrows(store, ledger, afterDeadline),
      ]);
      const closed = ledger.finished.length + ledger.cancelled.length;
      expect(closed).toBe(10); // every unit was sent exactly once, as a Finish or as a Cancel
      expect(new Set([...ledger.finished, ...ledger.cancelled]).size).toBe(10);
    });

    it("runs the Keeper from two workers at once without returning a unit twice", async () => {
      const { store, ledger } = await funded(make);
      const afterDeadline = NOW + 3600 + 3600 + 1;
      await Promise.all([
        expireEscrows(store, ledger, afterDeadline),
        expireEscrows(store, ledger, afterDeadline),
        expireEscrows(store, ledger, afterDeadline),
      ]);
      expect(ledger.cancelled).toHaveLength(10);
      expect(new Set(ledger.cancelled).size).toBe(10);
    });
  });
}
