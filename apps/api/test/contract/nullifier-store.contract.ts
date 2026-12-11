import { describe, expect, it } from "vitest";
import type { NullifierStore } from "../../src/zk/nullifier-store";

/** Runs against every NullifierStore implementation (memory now, DynamoDB later). */
export function nullifierStoreContract(
  name: string,
  make: (clock: { now: number }) => NullifierStore,
) {
  describe(`NullifierStore contract: ${name}`, () => {
    const setup = () => {
      const clock = { now: 1_000 };
      return { clock, store: make(clock) };
    };

    it("lets exactly one of many concurrent reservations through", async () => {
      const { store } = setup();
      const results = await Promise.all(Array.from({ length: 20 }, () => store.reserve("0xaa")));
      expect(results.filter((r) => r.ok)).toHaveLength(1);
    });

    it("keeps different nullifiers independent", async () => {
      const { store } = setup();
      expect((await store.reserve("0xaa")).ok).toBe(true);
      expect((await store.reserve("0xbb")).ok).toBe(true);
    });

    it("gives the reservation back on release, only to its owner", async () => {
      const { store } = setup();
      const first = await store.reserve("0xaa");
      if (!first.ok) throw new Error("expected a reservation");
      await store.release("0xaa", "someone-else");
      expect((await store.reserve("0xaa")).ok).toBe(false);
      await store.release("0xaa", first.claimId);
      expect((await store.reserve("0xaa")).ok).toBe(true);
    });

    it("lets another request take over a reservation whose lease ran out", async () => {
      const { store, clock } = setup();
      expect((await store.reserve("0xaa")).ok).toBe(true);
      clock.now += 119;
      expect((await store.reserve("0xaa")).ok).toBe(false);
      clock.now += 2;
      expect((await store.reserve("0xaa")).ok).toBe(true);
    });

    it("never gives away a confirmed claim, and the old owner cannot release it", async () => {
      const { store, clock } = setup();
      const first = await store.reserve("0xaa");
      if (!first.ok) throw new Error("expected a reservation");
      await store.confirm("0xaa", first.claimId);
      clock.now += 10_000;
      expect((await store.reserve("0xaa")).ok).toBe(false);
      await store.release("0xaa", first.claimId);
      expect((await store.reserve("0xaa")).ok).toBe(false);
    });

    it("does not let a taken-over owner confirm or release the new owner's reservation", async () => {
      const { store, clock } = setup();
      const old = await store.reserve("0xaa");
      if (!old.ok) throw new Error("expected a reservation");
      clock.now += 200;
      const fresh = await store.reserve("0xaa");
      expect(fresh.ok).toBe(true);
      await store.confirm("0xaa", old.claimId);
      await store.release("0xaa", old.claimId);
      // the new owner still holds its lease: the old owner neither freed nor confirmed it
      expect((await store.reserve("0xaa")).ok).toBe(false);
      clock.now += 200;
      expect((await store.reserve("0xaa")).ok).toBe(true);
    });
  });
}
