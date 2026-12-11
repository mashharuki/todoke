import type { DemoRun, OracleReceipt, RunStage } from "@todoke/shared";
import type { OraclePublisher } from "../oracle/publisher";
import type { RunStore } from "./store";

const MAX_ERROR_LENGTH = 300;

function markDone(run: DemoRun, stage: RunStage): DemoRun {
  return {
    ...run,
    status: stage,
    stages: run.stages.map((s) => (s.stage === stage ? { ...s, status: "done" } : s)),
  };
}

function markFailed(run: DemoRun, stage: RunStage, cause: unknown): DemoRun {
  const message = (cause instanceof Error ? cause.message : String(cause)).slice(
    0,
    MAX_ERROR_LENGTH,
  );
  return {
    ...run,
    stages: run.stages.map((s) => (s.stage === stage ? { ...s, status: "failed" } : s)),
    error: { stage, message },
  };
}

/** Oracle document IDs are UInt32; unix seconds keep every run on its own document. */
function newDocumentId(): number {
  return Math.floor(Date.now() / 1000);
}

/**
 * Publishes the run's confirmed zone priorities and advances the run:
 * scored → oracle-submitted (hash saved before submission) → oracle-confirmed (read back).
 * Zones whose priority is unknown (missing observation) are NOT published; issuance treats them as held.
 * Never throws: failures are recorded on the run.
 */
export async function publishRun(
  store: RunStore,
  publisher: OraclePublisher,
  runId: string,
): Promise<void> {
  const initial = await store.get(runId);
  if (!initial) return;

  const priorities = initial.scores.flatMap((s) =>
    s.priority === null ? [] : [{ zoneId: s.zoneId, priority: s.priority }],
  );
  if (priorities.length === 0) {
    await store.save(
      markFailed(initial, "oracle-submitted", "no zone has a confirmed priority to publish"),
    );
    return;
  }

  // Tracks the stage that is in flight so a failure is attributed to the right one.
  let inFlight: RunStage = "oracle-submitted";
  try {
    const result = await publisher.publish({
      documentId: newDocumentId(),
      priorities,
      onSubmitted: async (receipt: OracleReceipt) => {
        const current = (await store.get(runId)) ?? initial;
        await store.save({ ...markDone(current, "oracle-submitted"), oracle: receipt });
        inFlight = "oracle-confirmed";
      },
    });
    const current = (await store.get(runId)) ?? initial;
    await store.save({
      ...markDone(current, "oracle-confirmed"),
      oracle: { ...(current.oracle as OracleReceipt), ...result },
    });
  } catch (cause) {
    await store.save(markFailed((await store.get(runId)) ?? initial, inFlight, cause));
  }
}
