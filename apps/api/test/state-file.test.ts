import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { payload } from "../../web/test/payload";
import { startKeeper } from "../src/settlement/keeper";
import { acceptReceipts, executeSettlement, fundTicket } from "../src/settlement/service";
import { MemoryFundingStore } from "../src/settlement/store";
import { applyState, collectState, loadState, saveState, startAutosave } from "../src/state-file";
import { createEligibilityGate } from "../src/zk/eligibility";
import type { MemoryNullifierStore } from "../src/zk/nullifier-store";
import { Registry } from "../src/zk/registry";
import { FakeLedger } from "./helpers/fake-ledger";

const NOW = 1_800_000_000;
const SETTLE = NOW + 200; // past FinishAfter (20 s + 10 s per unit) plus the settle margin

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "todoke-state-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A funded pass with 3 units settled, the way a running server would hold it. */
async function populated() {
  const funding = new MemoryFundingStore();
  const ledger = new FakeLedger();
  const pass = payload();
  await funding.registerTicket(pass);
  await fundTicket(funding, ledger, pass);
  await executeSettlement(
    funding,
    ledger,
    await acceptReceipts(
      funding,
      [{ receiptId: "r1", ticketId: pass.ticketId, amount: "3" }],
      SETTLE,
    ),
  );
  return { funding, ledger };
}

/** Saves the funding state to disk and loads it into a fresh store, as a restart would. */
async function restartFrom(funding: MemoryFundingStore): Promise<MemoryFundingStore> {
  const path = join(dir, "state.json");
  saveState(path, await collectState({ funding }));
  const restored = new MemoryFundingStore();
  await applyState(loadState(path) ?? { version: 1 }, { funding: restored });
  return restored;
}

describe("state file", () => {
  it("round-trips the funding state exactly", async () => {
    const { funding } = await populated();
    const restored = await restartFrom(funding);
    expect(restored.snapshot()).toEqual(funding.snapshot());
    expect((await restored.escrowsOf("t-1")).filter((e) => e.status === "finished")).toHaveLength(
      3,
    );
    expect(await restored.receipt("r1")).toBeDefined();
    expect(existsSync(join(dir, "state.json.tmp"))).toBe(false); // written by rename, nothing left behind
  });

  it("keeps a settled receipt settled after a restart (a replay pays nothing more)", async () => {
    const { funding, ledger } = await populated();
    const restored = await restartFrom(funding);

    const replay = await acceptReceipts(
      restored,
      [{ receiptId: "r1", ticketId: "t-1", amount: "3" }],
      SETTLE,
    );
    expect(replay.alreadySettled).toEqual(["r1"]);
    const before = ledger.finished.length;
    await executeSettlement(restored, ledger, replay);
    expect(ledger.finished).toHaveLength(before);
  });

  it("marks a pass whose funding was interrupted as failed, but keeps its Escrows", async () => {
    const funding = new MemoryFundingStore();
    const ledger = new FakeLedger();
    ledger.failCreateAt = 4;
    await funding.registerTicket(payload());
    await fundTicket(funding, ledger, payload());
    // Simulate the crash: the pass is still pending when the snapshot is taken.
    const snapshot = funding.snapshot();
    const first = snapshot.tickets[0];
    if (first) first.funding = "pending";

    const restored = new MemoryFundingStore();
    restored.restore(snapshot);
    expect(await restored.ticket("t-1")).toMatchObject({
      funding: "failed",
      error: "interrupted by a server restart",
    });
    expect(await restored.escrowsOf("t-1")).toHaveLength(4); // still there: they can be returned
  });

  it("restores the registry and the used nullifiers", async () => {
    const hash = async (inputs: bigint[]) =>
      inputs.reduce((a, b) => (a * 31n + b) % 1_000_003n, 7n);
    const gate = createEligibilityGate({ registry: new Registry(hash) });
    await gate.registry.add(5n, 17205n);
    await gate.registry.add(6n, 17204n);
    const claim = await gate.nullifiers.reserve("0xabc");
    if (!claim.ok) throw new Error("expected a reservation");
    await gate.nullifiers.confirm("0xabc", claim.claimId);
    await gate.nullifiers.reserve("0xdef"); // only reserved: not saved

    const path = join(dir, "state.json");
    saveState(path, await collectState({ eligibility: gate }));
    const fresh = createEligibilityGate({ registry: new Registry(hash) });
    await applyState(loadState(path) ?? { version: 1 }, { eligibility: fresh });
    expect(fresh.registry.leafList).toEqual(gate.registry.leafList);
    expect(await fresh.registry.root()).toBe(await gate.registry.root());
    expect(await (fresh.nullifiers as MemoryNullifierStore).confirmedList()).toEqual(["0xabc"]);
  });

  it("returns undefined when there is no file, and refuses a corrupt one", () => {
    expect(loadState(join(dir, "missing.json"))).toBeUndefined();

    const broken = join(dir, "broken.json");
    writeFileSync(broken, "{ not json");
    expect(() => loadState(broken)).toThrow("not valid JSON");

    const unknown = join(dir, "unknown.json");
    writeFileSync(unknown, JSON.stringify({ version: 99 }));
    expect(() => loadState(unknown)).toThrow("unknown format");
  });

  it("autosave writes only when something changed, and flush saves immediately", async () => {
    const funding = new MemoryFundingStore();
    const path = join(dir, "state.json");
    const autosave = startAutosave({ path, parts: { funding }, intervalMs: 60_000 });

    await autosave.flush();
    expect(existsSync(path)).toBe(true);
    rmSync(path);
    await autosave.flush(); // nothing changed: no new write
    expect(existsSync(path)).toBe(false);

    await funding.registerTicket(payload({ ticketId: "t-new" }));
    await autosave.flush();
    expect(loadState(path)?.funding?.tickets).toHaveLength(1);
    autosave.stop();
  });
});

describe("Keeper", () => {
  it("returns expired, unused units on its own and leaves the rest", async () => {
    const { funding, ledger } = await populated();
    const afterDeadline = NOW + 3600 + 3600;
    const results: { cancelled: number; failed: number }[] = [];
    const keeper = startKeeper({
      store: funding,
      ledger,
      intervalMs: 60_000,
      now: () => afterDeadline,
      onResult: (r) => results.push(r),
    });
    await keeper.tick();
    keeper.stop();
    expect(results).toEqual([{ cancelled: 7, failed: 0 }]); // 10 units, 3 settled
    expect((await funding.escrowsOf("t-1")).filter((e) => e.status === "cancelled")).toHaveLength(
      7,
    );
  });

  it("does nothing before the deadline and reports nothing", async () => {
    const { funding, ledger } = await populated();
    const results: unknown[] = [];
    const keeper = startKeeper({
      store: funding,
      ledger,
      intervalMs: 60_000,
      now: () => SETTLE,
      onResult: (r) => results.push(r),
    });
    await keeper.tick();
    keeper.stop();
    expect(results).toEqual([]);
    expect(ledger.cancelled).toHaveLength(0);
  });

  it("never runs two passes at once", async () => {
    const { funding, ledger } = await populated();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slow = Object.create(ledger) as FakeLedger;
    slow.cancel = async (ref, onSubmitted) => {
      await gate;
      return ledger.cancel(ref, onSubmitted);
    };
    const keeper = startKeeper({
      store: funding,
      ledger: slow,
      intervalMs: 60_000,
      now: () => NOW + 3600 + 3600,
    });
    const first = keeper.tick();
    await keeper.tick(); // returns at once: a run is already in progress
    expect(ledger.cancelled).toHaveLength(0);
    release();
    await first;
    keeper.stop();
    expect(ledger.cancelled).toHaveLength(7); // each unit cancelled exactly once
  });
});
