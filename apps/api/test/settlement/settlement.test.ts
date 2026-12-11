import { describe, expect, it } from "vitest";
// Same synthetic pass as the register tests (test helper only, not production code).
import { payload as ticket } from "../../../web/test/payload";
import { fundingUnits } from "../../src/settlement/funding-plan";
import { loadView, planExpiry, planSettlement } from "../../src/settlement/plan";
import {
  acceptReceipts,
  executeSettlement,
  expireEscrows,
  fundTicket,
  MAX_FUNDING_ATTEMPTS,
  retryFailedFundings,
} from "../../src/settlement/service";
import { MemoryFundingStore } from "../../src/settlement/store";
import { toUnits } from "../../src/settlement/units";
import { FakeLedger } from "../helpers/fake-ledger";

const NOW = 1_800_000_000;
/** After FinishAfter (issuance + 20 s) plus the planning margin. */
const SETTLE = NOW + 200; // past FinishAfter (20 s + 10 s per unit) plus the settle margin
const SHOP = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";

async function funded(payload = ticket()) {
  const store = new MemoryFundingStore();
  const ledger = new FakeLedger();
  await store.registerTicket(payload);
  await fundTicket(store, ledger, payload);
  return { store, ledger, payload };
}

async function planWith(
  store: MemoryFundingStore,
  receipts: { receiptId: string; ticketId: string; amount: string }[],
  now: number,
) {
  return planSettlement({ receipts, view: await loadView(store, receipts), now });
}

const receipt = (receiptId: string, amount: string, ticketId = "t-1") => ({
  receiptId,
  ticketId,
  amount,
});

describe("toUnits", () => {
  it("accepts positive whole amounts only", () => {
    expect(toUnits("10")).toBe(10);
    expect(toUnits("3.000")).toBe(3);
    for (const bad of ["0", "-1", "2.5", "abc", "", "1e3", "1001"]) {
      expect(toUnits(bad)).toBeUndefined();
    }
  });
});

describe("fundingUnits", () => {
  it("backs a basic pass with 10 prefecture units, one Escrow per unit", () => {
    const units = fundingUnits(ticket());
    expect(units).toHaveLength(10);
    expect(units.every((u) => u.source === "prefecture" && u.amount === "1")).toBe(true);
  });

  it("splits an upper pass: prefecture funds the basic part, the NGO the extra", () => {
    const units = fundingUnits(ticket({ tier: "upper", amount: "15" }));
    expect(units.filter((u) => u.source === "prefecture")).toHaveLength(10);
    expect(units.filter((u) => u.source === "ngo")).toHaveLength(5);
  });

  it("keeps funds locked until the pass expires plus the settlement grace period", () => {
    const [u] = fundingUnits(ticket(), 600);
    expect(u?.cancelAfterUnix).toBe(NOW + 3600 + 600);
    expect(u?.finishAfterUnix).toBeLessThan(u?.cancelAfterUnix ?? 0);
  });

  it("gives every unit time to be created in turn before FinishAfter, more for bigger passes", () => {
    const small = fundingUnits(ticket({ amount: "1" }))[0];
    const big = fundingUnits(ticket({ amount: "10" }));
    const issuedAt = ticket().issuedAt;
    // ten units are created one after another, a few seconds each: 20 s was not enough
    expect((big[0]?.finishAfterUnix ?? 0) - issuedAt).toBeGreaterThanOrEqual(100);
    expect(new Set(big.map((u) => u.finishAfterUnix)).size).toBe(1);
    expect(big[0]?.finishAfterUnix).toBeGreaterThan(small?.finishAfterUnix ?? 0);
  });

  it("refuses a pass that is not a whole number of units", () => {
    expect(() => fundingUnits(ticket({ amount: "2.5" }))).toThrow(RangeError);
  });
});

describe("fundTicket", () => {
  it("locks every unit and marks the pass funded", async () => {
    const { store } = await funded();
    expect((await store.ticket("t-1"))?.funding).toBe("funded");
    expect(await store.escrowsOf("t-1")).toHaveLength(10);
    expect(
      (await store.escrowsOf("t-1")).every((e) => e.status === "locked" && e.shop === SHOP),
    ).toBe(true);
  });

  it("marks the pass failed but keeps the units already locked (they can still be returned)", async () => {
    const store = new MemoryFundingStore();
    const ledger = new FakeLedger();
    ledger.failCreateAt = 4;
    await store.registerTicket(ticket());
    await fundTicket(store, ledger, ticket());
    expect(await store.ticket("t-1")).toMatchObject({ funding: "failed" });
    expect(await store.escrowsOf("t-1")).toHaveLength(4);
  });
});

describe("retryFailedFundings", () => {
  /** A pass whose funding stopped after `locked` units (the donor ran out of tokens). */
  async function failedAfter(locked: number) {
    const store = new MemoryFundingStore();
    const ledger = new FakeLedger();
    ledger.failCreateAt = locked;
    await store.registerTicket(ticket());
    await fundTicket(store, ledger, ticket());
    return { store, ledger };
  }

  it("creates only the missing units, later than the first ones, and marks the pass funded", async () => {
    const { store, ledger } = await failedAfter(4);
    ledger.failCreateAt = undefined; // the donor was topped up
    const later = NOW + 500;
    expect(await retryFailedFundings(store, ledger, later)).toEqual(["t-1"]);

    const units = await store.escrowsOf("t-1");
    expect(units).toHaveLength(10);
    expect(units.every((u) => u.status === "locked")).toBe(true);
    expect(new Set(ledger.sent).size).toBe(10); // nothing was created twice
    expect(await store.ticket("t-1")).toMatchObject({ funding: "funded", fundingAttempts: 1 });
    // The ledger refuses a FinishAfter in the past: the new units count from the retry.
    const [first] = units.filter((u) => u.index === 0);
    const [last] = units.filter((u) => u.index === 9);
    expect(last?.finishAfterUnix ?? 0).toBeGreaterThanOrEqual(later + 100);
    expect(first?.finishAfterUnix ?? 0).toBeLessThan(later);
  });

  it("leaves a pass alone when it is funded, expired, or out of attempts", async () => {
    const funded = await failedAfter(10); // all 10 locked: nothing failed
    expect(await retryFailedFundings(funded.store, funded.ledger, NOW + 10)).toEqual([]);

    const { store, ledger } = await failedAfter(4);
    expect(await retryFailedFundings(store, ledger, NOW + 3600)).toEqual([]); // the pass expired

    let runs = 0; // the donor never recovers
    for (let i = 0; i < MAX_FUNDING_ATTEMPTS + 3; i++) {
      runs += (await retryFailedFundings(store, ledger, NOW + 100 + i)).length;
    }
    expect(runs).toBe(MAX_FUNDING_ATTEMPTS);
    expect((await store.ticket("t-1"))?.funding).toBe("failed");
    expect(await store.escrowsOf("t-1")).toHaveLength(4); // what was locked stays, to be returned
  });

  it("runs once when several workers try at the same time", async () => {
    const { store, ledger } = await failedAfter(4);
    ledger.failCreateAt = undefined;
    const results = await Promise.all(
      Array.from({ length: 5 }, () => retryFailedFundings(store, ledger, NOW + 500)),
    );
    expect(results.flat()).toEqual(["t-1"]);
    expect(ledger.sent).toHaveLength(10);
  });
});

describe("planSettlement", () => {
  it("assigns as many whole units as the receipt amount, prefecture units first", async () => {
    const { store } = await funded(ticket({ tier: "upper", amount: "15" }));
    const plan = await planWith(store, [receipt("r1", "12")], SETTLE);
    const chosen = plan.assignments[0]?.escrows ?? [];
    expect(chosen).toHaveLength(12);
    expect(chosen.filter((e) => e.source === "prefecture")).toHaveLength(10);
    expect(chosen.filter((e) => e.source === "ngo")).toHaveLength(2);
  });

  it("never gives the same Escrow to two receipts", async () => {
    const { store } = await funded();
    const plan = await planWith(store, [receipt("r1", "6"), receipt("r2", "4")], SETTLE);
    const all = plan.assignments.flatMap((a) => a.escrows);
    expect(new Set(all).size).toBe(10);
  });

  it("rejects what cannot be settled and settles the rest", async () => {
    const { store } = await funded();
    const plan = await planWith(
      store,
      [
        receipt("r1", "6"),
        receipt("r2", "5"), // only 4 left
        receipt("r3", "1.5"),
        receipt("r4", "1", "nope"),
      ],
      SETTLE,
    );
    expect(plan.assignments.map((a) => a.receipt.receiptId)).toEqual(["r1"]);
    expect(plan.rejected).toEqual([
      { receiptId: "r2", reason: "exceeds-funding" },
      { receiptId: "r3", reason: "not-whole-unit" },
      { receiptId: "r4", reason: "unknown-ticket" },
    ]);
  });

  it("does not settle a pass that is not funded yet", async () => {
    const store = new MemoryFundingStore();
    await store.registerTicket(ticket());
    const plan = await planWith(store, [receipt("r1", "1")], SETTLE);
    expect(plan.rejected).toEqual([{ receiptId: "r1", reason: "not-funded" }]);
  });

  it("does not use Escrows at or near CancelAfter", async () => {
    const { store } = await funded();
    const cancelAfter = NOW + 3600 + 3600;
    const plan = await planWith(store, [receipt("r1", "1")], cancelAfter - 10);
    expect(plan.rejected).toEqual([{ receiptId: "r1", reason: "exceeds-funding" }]);
  });

  it("does not use an Escrow before its FinishAfter (the ledger would refuse the Finish)", async () => {
    const { store } = await funded();
    const early = await planWith(store, [receipt("r1", "1")], NOW + 10);
    expect(early.rejected).toEqual([{ receiptId: "r1", reason: "exceeds-funding" }]);
    // The same receipt ID works once the Escrows are finishable, since a rejection records nothing.
    const later = await planWith(store, [receipt("r1", "1")], SETTLE);
    expect(later.assignments).toHaveLength(1);
  });

  it("ignores a receipt repeated inside one request", async () => {
    const { store } = await funded();
    const plan = await planWith(store, [receipt("r1", "2"), receipt("r1", "2")], SETTLE);
    expect(plan.assignments).toHaveLength(1);
  });
});

describe("settlement is idempotent per receipt ID", () => {
  it("finishes the units once, and a replay changes nothing", async () => {
    const { store, ledger } = await funded();
    const first = await acceptReceipts(store, [receipt("r1", "3")], SETTLE);
    await executeSettlement(store, ledger, first);
    expect(ledger.finished).toHaveLength(3);

    const replay = await acceptReceipts(store, [receipt("r1", "3")], SETTLE);
    expect(replay.alreadySettled).toEqual(["r1"]);
    expect(replay.assignments).toHaveLength(0);
    await executeSettlement(store, ledger, replay);
    expect(ledger.finished).toHaveLength(3); // no second payment
    expect((await store.escrowsOf("t-1")).filter((e) => e.status === "finished")).toHaveLength(3);
  });

  it("rejects the same receipt ID with a different amount", async () => {
    const { store, ledger } = await funded();
    await executeSettlement(
      store,
      ledger,
      await acceptReceipts(store, [receipt("r1", "3")], SETTLE),
    );
    const again = await acceptReceipts(store, [receipt("r1", "4")], SETTLE);
    expect(again.rejected).toEqual([{ receiptId: "r1", reason: "receipt-conflict" }]);
  });

  it("resumes only the unfinished units after a failure, without paying twice", async () => {
    const { store, ledger } = await funded();
    ledger.failFinishTimes = 1; // the 2nd Finish of the receipt fails... after the first succeeded
    const plan = await acceptReceipts(store, [receipt("r1", "3")], SETTLE);
    // First unit fails immediately: nothing finished, the error is kept on the receipt.
    await executeSettlement(store, ledger, plan);
    expect((await store.receipt("r1"))?.error).toContain("network down");
    expect(ledger.finished).toHaveLength(0);

    const retry = await acceptReceipts(store, [receipt("r1", "3")], SETTLE);
    expect(retry.resume).toHaveLength(1);
    expect(retry.assignments).toHaveLength(0);
    await executeSettlement(store, ledger, retry);
    expect(ledger.finished).toHaveLength(3);
    expect((await store.receipt("r1"))?.error).toBeUndefined();
    const again = await acceptReceipts(store, [receipt("r1", "3")], SETTLE);
    expect(again.alreadySettled).toEqual(["r1"]);
  });

  it("records the pending hash before submitting so a lost response can be resolved", async () => {
    const { store, ledger } = await funded();
    ledger.failFinishTimes = 1;
    await executeSettlement(
      store,
      ledger,
      await acceptReceipts(store, [receipt("r1", "1")], SETTLE),
    );
    const unit = (await store.escrowsOfReceipt("r1"))[0];
    expect(unit?.status).toBe("assigned");
    expect(unit?.pendingTxHash).toMatch(/^FIN-/);
  });
});

describe("expiry returns the unused amount to the donors", () => {
  it("cancels only expired open Escrows and leaves the settled ones", async () => {
    const { store, ledger } = await funded(ticket({ tier: "upper", amount: "15" }));
    await executeSettlement(
      store,
      ledger,
      await acceptReceipts(store, [receipt("r1", "4")], SETTLE),
    );

    const cancelAfter = NOW + 3600 + 3600;
    expect(planExpiry(await store.allEscrows(), cancelAfter - 1)).toHaveLength(0);
    const { cancelled, failed } = await expireEscrows(store, ledger, cancelAfter);
    expect(failed).toHaveLength(0);
    expect(cancelled).toHaveLength(11); // 15 - 4 settled
    expect(ledger.cancelled).toHaveLength(11);
    expect((await store.escrowsOf("t-1")).filter((e) => e.status === "finished")).toHaveLength(4);
    // per-source return: the NGO's 5 units all come back, the prefecture's 6 unused ones too
    expect(cancelled.filter((e) => e.source === "ngo")).toHaveLength(5);
    expect(cancelled.filter((e) => e.source === "prefecture")).toHaveLength(6);

    // Running the Keeper again does nothing.
    const second = await expireEscrows(store, ledger, cancelAfter + 100);
    expect(second.cancelled).toHaveLength(0);
  });

  it("returns units that were assigned but could not be finished before the deadline", async () => {
    const { store, ledger } = await funded();
    ledger.failFinishTimes = 99;
    await executeSettlement(
      store,
      ledger,
      await acceptReceipts(store, [receipt("r1", "2")], SETTLE),
    );
    const { cancelled } = await expireEscrows(store, ledger, NOW + 3600 + 3600);
    expect(cancelled).toHaveLength(10);
  });
});
