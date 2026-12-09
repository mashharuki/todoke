import { type ApiError, DATASET_IDS, type DatasetId } from "@todoke/shared";
import { Hono } from "hono";
import { createRun } from "./create-run";
import type { RunStore } from "./store";

const MAX_IDEMPOTENCY_KEY_LENGTH = 128;

function error(code: string, message: string): ApiError {
  return { error: { code, message } };
}

function isDatasetId(value: unknown): value is DatasetId {
  return typeof value === "string" && (DATASET_IDS as readonly string[]).includes(value);
}

export function runsRoutes(store: RunStore): Hono {
  const routes = new Hono();

  routes.post("/", async (c) => {
    const key = c.req.header("Idempotency-Key");
    if (key !== undefined && (key.length === 0 || key.length > MAX_IDEMPOTENCY_KEY_LENGTH)) {
      return c.json(
        error(
          "invalid_idempotency_key",
          `Idempotency-Key must be 1-${MAX_IDEMPOTENCY_KEY_LENGTH} characters`,
        ),
        400,
      );
    }

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json(error("invalid_json", "Request body must be JSON"), 400);
    }
    const datasetId = (body as { datasetId?: unknown } | null)?.datasetId;
    if (!isDatasetId(datasetId)) {
      return c.json(
        error("invalid_dataset", `datasetId must be one of: ${DATASET_IDS.join(", ")}`),
        400,
      );
    }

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

    const run = createRun(datasetId);
    store.save(run, key);
    return c.json(run, 202);
  });

  routes.get("/:runId", (c) => {
    const run = store.get(c.req.param("runId"));
    if (!run) return c.json(error("run_not_found", "Run not found"), 404);
    return c.json(run);
  });

  return routes;
}
