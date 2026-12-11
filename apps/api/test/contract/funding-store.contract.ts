import { describe, expect, it } from "vitest";
import { payload as ticket } from "../../../web/test/payload";
import {
  EXECUTION_LEASE_SECONDS,
  type FundingStore,
  type UnitEscrow,
} from "../../src/settlement/store";

const NOW = 1_800_000_000;

const unit = (ticketId: string, index: number): UnitEscrow => ({
  ticketId,
  index,
  source: "prefecture",
  owner: "rOwner",
  shop: "rShop",
  sequence: 100 + index,
  createTxHash: `CREATE-${index}`,
  finishAfterUnix: NOW,
  cancelAfterUnix: NOW + 7_200,
  status: "locked",
});

/** Runs against every FundingStore implementation (memory now, DynamoDB later). */
export function fundingStoreContract(name: string, make: (clock: { now: number }) => FundingStore) {
  describe(`FundingStore contract: ${name}`, () => {
    async function setup(units = 4) {
      const clock = { now: NOW };
      const store = make(clock);
      const payload = ticket();
      await store.registerTicket(payload);
      for (let i = 0; i < units; i++) await store.addEscrow(unit(payload.ticketId, i));
      await store.setFunding(payload.ticketId, "funded");
      return { store, clock, id: payload.ticketId };
    }
    const receipt = (receiptId: string, ticketId: string) => ({ receiptId, ticketId, amount: "1" });

    it("registers one pass per run and zone when asked, even under concurrency", async () => {
      const store = make({ now: NOW });
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          store.registerTicket(ticket({ ticketId: `t-${i}` }), { oncePerZone: true }),
        ),
      );
      expect(results.filter(Boolean)).toHaveLength(1);
    });

    it("allows several passes for the same run and zone when not asked", async () => {
      const store = make({ now: NOW });
      expect(await store.registerTicket(ticket({ ticketId: "a" }))).toBe(true);
      expect(await store.registerTicket(ticket({ ticketId: "b" }))).toBe(true);
    });

    it("returns copies: changing a result never changes the store", async () => {
      const { store, id } = await setup();
      const [first] = await store.escrowsOf(id);
      if (first) first.status = "finished";
      expect((await store.escrowsOf(id))[0]?.status).toBe("locked");
    });

    it("records a unit once: of 20 workers adding it at once only the first is told so", async () => {
      const { store, id } = await setup(0);
      const results = await Promise.all(
        Array.from({ length: 20 }, () => store.addEscrow(unit(id, 0))),
      );
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await store.escrowsOf(id)).toHaveLength(1);
      expect(await store.addEscrow(unit(id, 0))).toBe(false);
    });

    it("assigns a receipt once, even when the same receipt ID arrives 20 times at once", async () => {
      const { store, id } = await setup();
      const units = (await store.escrowsOf(id)).slice(0, 2);
      const results = await Promise.all(
        Array.from({ length: 20 }, () => store.assignReceipt(receipt("r1", id), units)),
      );
      expect(results.filter((r) => r === "ok")).toHaveLength(1);
      expect(results.filter((r) => r === "receipt-exists")).toHaveLength(19);
      expect(await store.escrowsOfReceipt("r1")).toHaveLength(2);
    });

    it("gives a unit to only one of two receipts, and the loser takes nothing", async () => {
      const { store, id } = await setup();
      const all = await store.escrowsOf(id);
      const [a, b] = await Promise.all([
        store.assignReceipt(receipt("rA", id), [all[0], all[1]] as UnitEscrow[]),
        store.assignReceipt(receipt("rB", id), [all[1], all[2]] as UnitEscrow[]),
      ]);
      expect([a, b].sort()).toEqual(["conflict", "ok"]);
      const winner = a === "ok" ? "rA" : "rB";
      const loser = a === "ok" ? "rB" : "rA";
      expect(await store.receipt(loser)).toBeUndefined();
      expect(await store.escrowsOfReceipt(loser)).toHaveLength(0);
      expect(await store.escrowsOfReceipt(winner)).toHaveLength(2);
      // the loser's other unit (not shared) stays free
      const free = (await store.escrowsOf(id)).filter((e) => e.status === "locked");
      expect(free).toHaveLength(2);
    });

    it("refuses to assign a unit that is not locked any more", async () => {
      const { store, id } = await setup();
      const [first] = await store.escrowsOf(id);
      await store.assignReceipt(receipt("r1", id), [first as UnitEscrow]);
      expect(await store.assignReceipt(receipt("r2", id), [first as UnitEscrow])).toBe("conflict");
    });

    it("hands the right to send a unit to one worker at a time", async () => {
      const { store, id } = await setup();
      const [first] = await store.escrowsOf(id);
      const results = await Promise.all(
        Array.from({ length: 20 }, () => store.acquireExecution(first as UnitEscrow)),
      );
      expect(results.filter(Boolean)).toHaveLength(1);
    });

    it("lets another worker take over after the lease runs out, or after a release", async () => {
      const { store, clock, id } = await setup();
      const [first] = (await store.escrowsOf(id)) as [UnitEscrow];
      expect(await store.acquireExecution(first)).toBe(true);
      clock.now += EXECUTION_LEASE_SECONDS - 1;
      expect(await store.acquireExecution(first)).toBe(false);
      clock.now += 2;
      expect(await store.acquireExecution(first)).toBe(true);
      await store.releaseExecution(first);
      expect(await store.acquireExecution(first)).toBe(true);
    });

    it("closes a unit once, keeps the hash, and refuses further work on it", async () => {
      const { store, id } = await setup();
      const [first] = (await store.escrowsOf(id)) as [UnitEscrow];
      await store.recordPending(first, "FIN-1");
      expect((await store.escrowsOf(id))[0]?.pendingTxHash).toBe("FIN-1");
      expect(await store.closeEscrow(first, "finished", "FIN-1")).toBe(true);
      expect(await store.closeEscrow(first, "cancelled", "CAN-1")).toBe(false);
      expect(await store.acquireExecution(first)).toBe(false);
      const closed = (await store.escrowsOf(id))[0];
      expect(closed).toMatchObject({ status: "finished", finishTxHash: "FIN-1" });
      expect(closed?.pendingTxHash).toBeUndefined();
      expect(closed?.cancelTxHash).toBeUndefined();
    });

    it("lists only open units past their deadline as due", async () => {
      const { store, id } = await setup();
      const [first, second] = (await store.escrowsOf(id)) as [UnitEscrow, UnitEscrow];
      await store.closeEscrow(first, "finished", "FIN-1");
      expect(await store.dueEscrows(NOW + 7_199)).toHaveLength(0);
      const due = await store.dueEscrows(NOW + 7_200);
      expect(due).toHaveLength(3);
      expect(due.some((e) => e.index === second.index)).toBe(true);
    });
  });
}

/** The `creating` state: a unit is written before its EscrowCreate is sent. */
export function creatingUnitContract(name: string, make: () => FundingStore) {
  describe(`FundingStore creating-unit contract: ${name}`, () => {
    const creating = (ticketId: string, index: number): UnitEscrow => ({
      ...unit(ticketId, index),
      status: "creating",
      lastLedgerSequence: 5_000,
    });

    async function setup() {
      const store = make();
      const payload = ticket();
      await store.registerTicket(payload);
      await store.addEscrow(creating(payload.ticketId, 0));
      return { store, id: payload.ticketId };
    }

    it("lists creating units, locks one, and leaves it open for settlement only once locked", async () => {
      const { store, id } = await setup();
      expect(await store.creatingEscrows()).toHaveLength(1);
      expect(await store.dueEscrows(NOW + 99_999)).toHaveLength(0); // not confirmed: not due yet
      expect(await store.markLocked({ ticketId: id, index: 0 })).toBe(true);
      expect(await store.markLocked({ ticketId: id, index: 0 })).toBe(false);
      expect(await store.creatingEscrows()).toHaveLength(0);
      expect(await store.dueEscrows(NOW + 99_999)).toHaveLength(1);
    });

    it("discards only a creating unit, so the unit can be created again", async () => {
      const { store, id } = await setup();
      expect(await store.discardCreating({ ticketId: id, index: 0 })).toBe(true);
      expect(await store.escrowsOf(id)).toHaveLength(0);
      await store.addEscrow(creating(id, 0));
      await store.markLocked({ ticketId: id, index: 0 });
      expect(await store.discardCreating({ ticketId: id, index: 0 })).toBe(false); // already locked
      expect(await store.escrowsOf(id)).toHaveLength(1);
    });

    it("does not let a creating unit be assigned to a receipt", async () => {
      const { store, id } = await setup();
      const [first] = (await store.escrowsOf(id)) as [UnitEscrow];
      const r = { receiptId: "r1", ticketId: id, amount: "1" };
      expect(await store.assignReceipt(r, [first])).toBe("conflict");
    });
    it("reopens a failed pass, counts each attempt and stops at the limit", async () => {
      const { store, id } = await setup();
      expect(await store.reopenFunding(id, 2)).toBe(false); // funded: nothing to reopen
      await store.setFunding(id, "failed", "out of tokens");
      expect(await store.reopenFunding(id, 2)).toBe(true);
      expect(await store.ticket(id)).toMatchObject({ funding: "pending", fundingAttempts: 1 });
      expect((await store.ticket(id))?.error).toBeUndefined();
      expect(await store.reopenFunding(id, 2)).toBe(false); // already running again
      await store.setFunding(id, "failed", "still out");
      expect(await store.reopenFunding(id, 2)).toBe(true);
      await store.setFunding(id, "failed", "still out");
      expect(await store.reopenFunding(id, 2)).toBe(false); // out of attempts
      expect(await store.ticket(id)).toMatchObject({ funding: "failed", fundingAttempts: 2 });
      expect(await store.reopenFunding("no-such-pass", 2)).toBe(false);
    });

    it("lets exactly one of several workers reopen a failed pass", async () => {
      const { store, id } = await setup();
      await store.setFunding(id, "failed", "boom");
      const wins = await Promise.all(Array.from({ length: 8 }, () => store.reopenFunding(id, 5)));
      expect(wins.filter(Boolean)).toHaveLength(1);
      expect((await store.ticket(id))?.fundingAttempts).toBe(1);
    });
  });
}
