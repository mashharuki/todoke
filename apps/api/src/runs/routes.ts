import type { ApiError } from "@todoke/shared";
import { Hono } from "hono";
import type { OutageExtractor } from "../extraction/bedrock-extractor";
import { extractOutages } from "../extraction/extract-outages";
import type { Jobs } from "../jobs";
import type { OraclePublisher } from "../oracle/publisher";
import { createRun } from "./create-run";
import { createRunRequestSchema, describeIssue, idempotencyKeySchema } from "./schema";
import type { RunStore } from "./store";

function error(code: string, message: string): ApiError {
  return { error: { code, message } };
}

export function runsRoutes(
  store: RunStore,
  publisher?: OraclePublisher,
  extractor?: OutageExtractor,
  jobs?: Jobs,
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
      const existing = await store.getByIdempotencyKey(key);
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
    // Extraction is async, so another request with the same key may have created the run by now:
    // `create` is the atomic step that decides who made it.
    const { run, created } = await store.create(createRun(datasetId, extracted), key);
    if (!created) return c.json(run, run.datasetId === datasetId ? 200 : 409);
    // Publish in the background; progress is visible via GET.
    if (publisher) await jobs?.enqueue({ kind: "publish", runId: run.runId });
    return c.json(run, 202);
  });

  routes.get("/:runId", async (c) => {
    const run = await store.get(c.req.param("runId"));
    if (!run) return c.json(error("run_not_found", "Run not found"), 404);
    return c.json(run);
  });

  return routes;
}
