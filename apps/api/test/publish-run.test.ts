import type { DemoRun } from "@todoke/shared";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import type { OraclePublisher, PublishInput } from "../src/oracle/publisher";
import { createRun } from "../src/runs/create-run";
import { publishRun } from "../src/runs/publish-run";
import { MemoryRunStore } from "../src/runs/store";

const receipt = (input: PublishInput) => ({
  account: "rTESTACCOUNT",
  documentId: input.documentId,
  txHash: "ABC123",
  lastUpdateTime: 1_800_000_000,
});

/** Fake that confirms exactly what it was asked to publish. */
function okPublisher(seen: PublishInput[] = []): OraclePublisher {
  return {
    async publish(input) {
      seen.push(input);
      input.onSubmitted(receipt(input));
      return { ledgerIndex: 4242, readBack: input.priorities };
    },
  };
}

async function waitForStage(
  app: ReturnType<typeof createApp>,
  runId: string,
  status: DemoRun["status"],
) {
  let run: DemoRun | undefined;
  await vi.waitFor(async () => {
    run = (await (await app.request(`/api/demo/runs/${runId}`)).json()) as DemoRun;
    expect(run.status).toBe(status);
  });
  return run as DemoRun;
}

async function start(app: ReturnType<typeof createApp>, datasetId: string) {
  const res = await app.request("/api/demo/runs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ datasetId }),
  });
  return (await res.json()) as DemoRun;
}

describe("Oracle publishing via POST /api/demo/runs", () => {
  it("advances to oracle-confirmed and records the receipt", async () => {
    const seen: PublishInput[] = [];
    const app = createApp({ publisher: okPublisher(seen) });
    const created = await start(app, "noto-full-v1");
    expect(created.status).toBe("scored"); // 202 returns before publishing completes

    const run = await waitForStage(app, created.runId, "oracle-confirmed");
    expect(run.stages.every((s) => s.status === "done")).toBe(true);
    expect(run.oracle).toMatchObject({ txHash: "ABC123", ledgerIndex: 4242 });
    expect(run.oracle?.readBack).toEqual([
      { zoneId: "NOTO-SUZU", priority: 97 },
      { zoneId: "NOTO-WAJIMA", priority: 100 },
    ]);
    expect(run.error).toBeUndefined();
  });

  it("publishes only zones with a confirmed priority", async () => {
    const seen: PublishInput[] = [];
    const app = createApp({ publisher: okPublisher(seen) });
    const created = await start(app, "noto-missing-v1");
    await waitForStage(app, created.runId, "oracle-confirmed");
    // Wajima's outage report is missing → priority unknown → not on the ledger.
    expect(seen[0]?.priorities).toEqual([{ zoneId: "NOTO-SUZU", priority: 97 }]);
  });

  it("without a publisher the run stops after scoring", async () => {
    const app = createApp();
    const created = await start(app, "noto-full-v1");
    await new Promise((r) => setTimeout(r, 20));
    const run = (await (await app.request(`/api/demo/runs/${created.runId}`)).json()) as DemoRun;
    expect(run.status).toBe("scored");
  });
});

describe("publishRun failures", () => {
  it("fails oracle-submitted when the publisher fails before submitting", async () => {
    const store = new MemoryRunStore();
    const run = createRun("noto-full-v1");
    await store.save(run);
    await publishRun(
      store,
      {
        publish: async () => {
          throw new Error("connect failed");
        },
      },
      run.runId,
    );
    const after = (await store.get(run.runId)) as DemoRun;
    expect(after.status).toBe("scored");
    expect(after.stages.find((s) => s.stage === "oracle-submitted")?.status).toBe("failed");
    expect(after.error).toEqual({ stage: "oracle-submitted", message: "connect failed" });
  });

  it("keeps the saved tx hash and fails oracle-confirmed when confirmation fails", async () => {
    const store = new MemoryRunStore();
    const run = createRun("noto-full-v1");
    await store.save(run);
    await publishRun(
      store,
      {
        publish: async (input) => {
          input.onSubmitted(receipt(input));
          throw new Error("read-back mismatch for NOTO-SUZU");
        },
      },
      run.runId,
    );
    const after = (await store.get(run.runId)) as DemoRun;
    expect(after.status).toBe("oracle-submitted");
    expect(after.oracle?.txHash).toBe("ABC123"); // lets an operator query the hash later
    expect(after.stages.find((s) => s.stage === "oracle-confirmed")?.status).toBe("failed");
    expect(after.error?.stage).toBe("oracle-confirmed");
  });

  it("fails without calling the publisher when no zone has a priority", async () => {
    const store = new MemoryRunStore();
    const run = createRun("noto-full-v1");
    await store.save({ ...run, scores: run.scores.map((s) => ({ ...s, priority: null })) });
    const publish = vi.fn();
    await publishRun(store, { publish }, run.runId);
    expect(publish).not.toHaveBeenCalled();
    expect(((await store.get(run.runId)) as DemoRun).error?.stage).toBe("oracle-submitted");
  });

  it("truncates long error messages", async () => {
    const store = new MemoryRunStore();
    const run = createRun("noto-full-v1");
    await store.save(run);
    await publishRun(
      store,
      {
        publish: async () => {
          throw new Error("x".repeat(1000));
        },
      },
      run.runId,
    );
    expect(((await store.get(run.runId)) as DemoRun).error?.message).toHaveLength(300);
  });
});
