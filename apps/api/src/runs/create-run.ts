import type { DatasetId, DemoRun } from "@todoke/shared";
import { DATASETS } from "../oracle/datasets";
import { DEMO_POLICY } from "../oracle/policy";
import { scoreZone } from "../oracle/score";

/**
 * Receives a fixed dataset and scores every zone.
 * The XRPL Testnet `OracleSet` submission and read-back are not implemented yet,
 * so the later stages stay "pending".
 */
export function createRun(datasetId: DatasetId): DemoRun {
  const dataset = DATASETS[datasetId];
  return {
    runId: crypto.randomUUID(),
    datasetId,
    createdAt: new Date().toISOString(),
    policyVersion: DEMO_POLICY.version,
    status: "scored",
    stages: [
      { stage: "received", status: "done" },
      { stage: "scored", status: "done" },
      { stage: "oracle-submitted", status: "pending" },
      { stage: "oracle-confirmed", status: "pending" },
    ],
    scores: dataset.observations.map((obs) => scoreZone(obs, DEMO_POLICY)),
  };
}
