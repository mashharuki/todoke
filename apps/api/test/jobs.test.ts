import { describe, expect, it } from "vitest";
import { payload as ticket } from "../../web/test/payload";
import { type Job, runJob } from "../src/jobs";
import { MemoryRunStore } from "../src/runs/store";
import { acceptReceipts } from "../src/settlement/service";
import { MemoryFundingStore } from "../src/settlement/store";
import { FakeLedger } from "./helpers/fake-ledger";

const NOW = 1_800_000_000;
const SETTLE = NOW + 200; // past FinishAfter (20 s + 10 s per unit) plus the settle margin

async function setup() {
  const store = new MemoryFundingStore(() => SETTLE);
  const ledger = new FakeLedger();
  const payload = ticket();
  await store.registerTicket(payload);
  const ctx = { runs: new MemoryRunStore(), settlement: { store, ledger }, now: () => SETTLE };
  return { store, ledger, payload, ctx };
}

/** The pass is funded with its 10 units, each created on the ledger exactly once. */
async function expectFundedOnce(store: MemoryFundingStore, ledger: FakeLedger) {
  expect((await store.ticket("t-1"))?.funding).toBe("funded");
  expect(await store.escrowsOf("t-1")).toHaveLength(10);
  expect(ledger.sent).toHaveLength(10);
}

/** A job delivered several times, some at once, as a queue does. */
const deliver = (job: Job, ctx: Awaited<ReturnType<typeof setup>>["ctx"], times = 4) =>
  Promise.all(Array.from({ length: times }, () => runJob(job, ctx)));

describe("jobs are safe to deliver more than once", () => {
  it("funds a pass once however often the job arrives", async () => {
    const { store, ledger, ctx } = await setup();
    await deliver({ kind: "fund", ticketId: "t-1" }, ctx);
    await runJob({ kind: "fund", ticketId: "t-1" }, ctx);
    await expectFundedOnce(store, ledger);
  });

  it("settles a receipt once however often the job arrives", async () => {
    const { store, ledger, ctx } = await setup();
    await runJob({ kind: "fund", ticketId: "t-1" }, ctx);
    await acceptReceipts(store, [{ receiptId: "r1", ticketId: "t-1", amount: "3" }], SETTLE);
    await deliver({ kind: "settle", receiptIds: ["r1"] }, ctx);
    expect(ledger.finished).toHaveLength(3);
    expect(new Set(ledger.finished).size).toBe(3);
  });

  it("returns expired units once however often the job arrives", async () => {
    const { store, ledger, ctx } = await setup();
    await runJob({ kind: "fund", ticketId: "t-1" }, ctx);
    const late = { ...ctx, now: () => NOW + 3600 + 3600 + 1 };
    await deliver({ kind: "expire" }, late);
    expect(ledger.cancelled).toHaveLength(10);
    expect(new Set(ledger.cancelled).size).toBe(10);
    expect((await store.escrowsOf("t-1")).every((e) => e.status === "cancelled")).toBe(true);
  });

  it("starts a failed funding again when the schedule runs", async () => {
    const { store, ledger, ctx } = await setup();
    ledger.failCreateAt = 4;
    await runJob({ kind: "fund", ticketId: "t-1" }, ctx);
    expect((await store.ticket("t-1"))?.funding).toBe("failed");
    ledger.failCreateAt = undefined;
    await deliver({ kind: "expire" }, ctx);
    await expectFundedOnce(store, ledger);
  });

  it("ignores jobs for things that do not exist or features that are off", async () => {
    const { ctx } = await setup();
    await runJob({ kind: "fund", ticketId: "nope" }, ctx);
    await runJob({ kind: "settle", receiptIds: ["nope"] }, ctx);
    await runJob({ kind: "publish", runId: "nope" }, ctx);
    await runJob({ kind: "expire" }, { runs: ctx.runs });
    await runJob({ kind: "fund", ticketId: "t-1" }, { runs: ctx.runs });
  });
});
