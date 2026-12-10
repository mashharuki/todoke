import type { DatasetId, DemoRun, OutageExtraction } from "@todoke/shared";
import { DATASETS } from "../oracle/datasets";
import { DEMO_POLICY } from "../oracle/policy";
import { scoreZone, type ZoneObservation } from "../oracle/score";

/**
 * Receives a fixed dataset and scores every zone.
 * The XRPL Testnet `OracleSet` submission and read-back are not implemented yet,
 * so the later stages stay "pending".
 * With `extracted`, the outage counts come from AI extraction checked against the source text.
 */
export function createRun(
  datasetId: DatasetId,
  extracted?: { observations: ZoneObservation[]; extraction: OutageExtraction[] },
): DemoRun {
  const observations = extracted?.observations ?? DATASETS[datasetId].observations;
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
    scores: observations.map((obs) => scoreZone(obs, DEMO_POLICY)),
    ...(extracted && { extraction: extracted.extraction }),
  };
}
