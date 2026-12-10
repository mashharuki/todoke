import type { DemoRun } from "@todoke/shared";
import { createRun } from "../../src/runs/create-run";

/** A scored run whose Oracle entry is confirmed on the ledger (the read-back equals the scores). */
export function confirmedRun(now: number): DemoRun {
  const run = createRun("noto-full-v1");
  return {
    ...run,
    status: "oracle-confirmed",
    oracle: {
      account: "rOracle",
      documentId: 1,
      txHash: "ABC",
      lastUpdateTime: now,
      ledgerIndex: 7,
      readBack: run.scores.flatMap((s) =>
        s.priority === null ? [] : [{ zoneId: s.zoneId, priority: s.priority }],
      ),
    },
  };
}
