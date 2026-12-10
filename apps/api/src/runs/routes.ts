import type { ApiError } from "@todoke/shared";
import { Hono } from "hono";
import type { OutageExtractor } from "../extraction/bedrock-extractor";
import { extractOutages } from "../extraction/extract-outages";
import type { OraclePublisher } from "../oracle/publisher";
import { createRun } from "./create-run";
import { publishRun } from "./publish-run";
import { createRunRequestSchema, describeIssue, idempotencyKeySchema } from "./schema";
import type { RunStore } from "./store";

function error(code: string, message: string): ApiError {
  return { error: { code, message } };
}

export function runsRoutes(
  store: RunStore,
  publisher?: OraclePublisher,
  extractor?: OutageExtractor,
): Hono {
  const routes = new Hono();

  routes.post("/", async (c) => {
    const rawKey = c.req.header("Idempotency-Key");
    let key: string | undefined;
    if (rawKey !== undefined) {
      const parsedKey = idempotencyKeySchema.safeParse(rawKey);
      if (!parsedKey.success) {
        return c.json(
          error("invalid_idempotency_key", "Idempotency-Key must be 1-128 characters"),
          400,
        );
      }
      key = parsedKey.data;
    }

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json(error("invalid_json", "Request body must be JSON"), 400);
    }
    const parsed = createRunRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(error("invalid_request", describeIssue(parsed.error)), 400);
    }
    const { datasetId } = parsed.data;

    // A replayed start request returns the existing run instead of creating a new one.
    if (key !== undefined) {
      const existing = store.getByIdempotencyKey(key);
      if (existing) {
        if (existing.datasetId !== datasetId) {
          return c.json(
            error("idempotency_key_reused", "Idempotency-Key was used with a different datasetId"),
            409,
          );
        }
        return c.json(existing, 200);
      }
    }

    const extracted = extractor ? await extractOutages(datasetId, extractor) : undefined;
    // Extraction is async: re-check so concurrent requests with the same key share one run.
    if (key !== undefined) {
      const raced = store.getByIdempotencyKey(key);
      if (raced) return c.json(raced, raced.datasetId === datasetId ? 200 : 409);
    }
    const run = createRun(datasetId, extracted);
    store.save(run, key);
    // Publish in the background; progress is visible via GET. (On Lambda this moves to Step Functions.)
    if (publisher) void publishRun(store, publisher, run.runId);
    return c.json(run, 202);
  });

  routes.get("/:runId", (c) => {
    const run = store.get(c.req.param("runId"));
    if (!run) return c.json(error("run_not_found", "Run not found"), 404);
    return c.json(run);
  });

  return routes;
}
