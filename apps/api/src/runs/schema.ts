import { DATASET_IDS } from "@todoke/shared";
import { z } from "zod";

/** Body of `POST /api/demo/runs`. Unknown keys are rejected. */
export const createRunRequestSchema = z.strictObject({
  datasetId: z.enum(DATASET_IDS),
});

/** Optional `Idempotency-Key` header. */
export const idempotencyKeySchema = z.string().min(1).max(128);

/** One-line description of the first validation issue, e.g. `datasetId: Invalid option ...`. */
export function describeIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request";
  const path = issue.path.join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
}
