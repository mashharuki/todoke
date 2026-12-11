import { describe, expect, it } from "vitest";
import { payload as ticket } from "../../../web/test/payload";
import { expireEscrows, fundTicket } from "../../src/settlement/service";
import type { FundingStore } from "../../src/settlement/store";
import { FakeLedger } from "../helpers/fake-ledger";

const NOW = 1_800_000_000;
const UNITS = 10;

async function setup(make: (now: number) => FundingStore) {
  const store = make(NOW);
  const ledger = new FakeLedger();
  const payload = ticket();
  await store.registerTicket(payload);
  return { store, ledger, payload };
}

/** A first attempt in which the worker dies right after sending its `at`-th EscrowCreate. */
async function crashedAt(
  make: (now: number) => FundingStore,
  at: number,
  hash?: { txHash: string; outcome: "failed" | "pending" },
) {
  const env = await setup(make);
  env.ledger.loseResponseAt = at;
  if (hash) env.ledger.outcomes.set(hash.txHash, hash.outcome);
  await fundTicket(env.store, env.ledger, env.payload);
  return env;
}

/** Every unit of the pass is locked, once. */
async function expectFullyLocked(store: FundingStore) {
  const escrows = await store.escrowsOf("t-1");
  expect(escrows).toHaveLength(UNITS);
  expect(escrows.every((e) => e.status === "locked")).toBe(true);
}

const statuses = async (store: FundingStore) => (await store.escrowsOf("t-1")).map((e) => e.status);

/** Runs against every FundingStore implementation: a worker dying while it locks the Escrows. */
export function fundingRecoveryContract(name: string, make: (now: number) => FundingStore) {
  describe(`funding a pass survives a worker that dies mid-way: ${name}`, () => {
    it("records each unit as creating before sending it", async () => {
      const { store } = await crashedAt(make, 3); // the 4th EscrowCreate is sent, then the worker dies
      expect((await store.ticket("t-1"))?.funding).toBe("failed");
      expect(await statuses(store)).toEqual(["locked", "locked", "locked", "creating"]);
    });

    it("resumes without creating a unit twice when the lost EscrowCreate did land", async () => {
      const { store, ledger, payload } = await crashedAt(make, 3);

      await fundTicket(store, ledger, payload); // the retried invocation
      expect((await store.ticket("t-1"))?.funding).toBe("funded");
      await expectFullyLocked(store);
      expect(ledger.sent).toHaveLength(UNITS); // 10 units, 10 EscrowCreates: none repeated
      expect(new Set(ledger.sent).size).toBe(UNITS);
    });

    it("creates the unit again when the lost EscrowCreate is proven never to land", async () => {
      const { store, ledger, payload } = await crashedAt(make, 3, {
        txHash: "CREATE-prefecture-103",
        outcome: "failed",
      });

      await fundTicket(store, ledger, payload);
      await expectFullyLocked(store);
      expect(ledger.sent).toHaveLength(UNITS); // the one that never landed is not counted as sent
    });

    it("does not create anything while the lost EscrowCreate may still land", async () => {
      const { store, ledger, payload } = await crashedAt(make, 3, {
        txHash: "CREATE-prefecture-103",
        outcome: "pending",
      });

      await fundTicket(store, ledger, payload);
      expect((await store.ticket("t-1"))?.funding).toBe("failed");
      expect((await store.ticket("t-1"))?.error).toContain("may still land");
      expect(ledger.sent).toHaveLength(4); // nothing new was sent

      ledger.outcomes.delete("CREATE-prefecture-103"); // the ledger now says: applied
      await fundTicket(store, ledger, payload);
      expect((await store.ticket("t-1"))?.funding).toBe("funded");
      expect(ledger.sent).toHaveLength(UNITS);
    });

    it("is harmless to run twice on a pass that is already funded", async () => {
      const { store, ledger, payload } = await setup(make);
      await fundTicket(store, ledger, payload);
      await fundTicket(store, ledger, payload);
      expect(ledger.sent).toHaveLength(UNITS);
      expect(await store.escrowsOf("t-1")).toHaveLength(UNITS);
    });

    it("returns the funds of a unit whose result was never recorded (the Keeper resolves it)", async () => {
      const { store, ledger } = await crashedAt(make, 0); // nobody ever retries this pass

      const afterDeadline = NOW + 3600 + 3600 + 1;
      const { cancelled } = await expireEscrows(store, ledger, afterDeadline);
      expect(cancelled).toHaveLength(1);
      expect(ledger.cancelled).toHaveLength(1);
    });

    it("drops a creating unit the ledger proves never landed, so nothing is left dangling", async () => {
      const { store, ledger } = await crashedAt(make, 0, {
        txHash: "CREATE-prefecture-100",
        outcome: "failed",
      });

      await expireEscrows(store, ledger, NOW + 3600 + 3600 + 1);
      expect(await store.escrowsOf("t-1")).toHaveLength(0);
      expect(ledger.cancelled).toHaveLength(0);
    });
  });
}
