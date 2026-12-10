import type { ZoneId } from "./index";

/** Fixed demo datasets that an administrator can start a run from. */
export const DATASET_IDS = ["noto-full-v1", "noto-missing-v1"] as const;
export type DatasetId = (typeof DATASET_IDS)[number];

export type RequiredInput = "shindo" | "outage" | "terrain";

export type BaseScore =
  | {
      kind: "complete";
      total: number;
      breakdown: { shindo: number; outage: number; terrain: number };
    }
  | { kind: "incomplete"; missing: RequiredInput[] };

export type GrantDecision =
  | { status: "held"; missing: RequiredInput[] }
  | { status: "ineligible" }
  | { status: "granted"; tier: "basic" | "upper" | "upper-pending" };

export type ZoneScore = {
  zoneId: ZoneId;
  policyVersion: string;
  base: BaseScore;
  /** `null` when the weather observation is missing. */
  coldBonus: number | null;
  /** min(100, base + coldBonus). `null` when either part is missing. */
  priority: number | null;
  decision: GrantDecision;
};

/** Pipeline stages of a demo run, in order. */
export const RUN_STAGES = ["received", "scored", "oracle-submitted", "oracle-confirmed"] as const;
export type RunStage = (typeof RUN_STAGES)[number];

/** XRPL Testnet `OracleSet` receipt. Filled in progressively as the run advances. */
export type OracleReceipt = {
  /** Publisher account (public address). */
  account: string;
  documentId: number;
  txHash: string;
  /** Unix seconds sent as `LastUpdateTime`. */
  lastUpdateTime: number;
  /** Validated ledger that contains the transaction. Set once confirmed. */
  ledgerIndex?: number;
  /** Priorities read back from the Oracle entry in that validated ledger. Set once confirmed. */
  readBack?: { zoneId: ZoneId; priority: number }[];
};

/** How one zone's water-outage count was obtained from the source text. */
export type OutageExtraction = {
  zoneId: ZoneId;
  status: "verified" | "held";
  /** The verified count. `null` when held. */
  outageHouseholds: number | null;
  /** Why the value was held (verification failure, not extracted, extractor error). */
  reason?: string;
  /** Where a verified value was read from. */
  source?: { page: number; quote: string };
};

export type DemoRun = {
  runId: string;
  datasetId: DatasetId;
  createdAt: string;
  policyVersion: string;
  /** The last completed stage. */
  status: RunStage;
  stages: { stage: RunStage; status: "done" | "pending" | "failed" }[];
  scores: ZoneScore[];
  /** Present when the outage counts came from AI extraction checked against the source text. */
  extraction?: OutageExtraction[];
  oracle?: OracleReceipt;
  /** Set when a stage failed. */
  error?: { stage: RunStage; message: string };
};

export type CreateRunRequest = { datasetId: DatasetId };

export type ApiError = { error: { code: string; message: string } };
