import type { HealthResponse } from "@todoke/shared";
import { Hono } from "hono";
import type { OraclePublisher } from "./oracle/publisher";
import { runsRoutes } from "./runs/routes";
import { RunStore } from "./runs/store";

export type AppDeps = { store?: RunStore; publisher?: OraclePublisher };

export function createApp({ store = new RunStore(), publisher }: AppDeps = {}): Hono {
  const app = new Hono();

  app.get("/health", (c) => {
    const body: HealthResponse = { status: "ok", service: "todoke-api" };
    return c.json(body);
  });

  app.route("/api/demo/runs", runsRoutes(store, publisher));

  return app;
}

export const app = createApp();
