import type { HealthResponse } from "@todoke/shared";
import { Hono } from "hono";
import { runsRoutes } from "./runs/routes";
import { RunStore } from "./runs/store";

export function createApp(store: RunStore = new RunStore()): Hono {
  const app = new Hono();

  app.get("/health", (c) => {
    const body: HealthResponse = { status: "ok", service: "todoke-api" };
    return c.json(body);
  });

  app.route("/api/demo/runs", runsRoutes(store));

  return app;
}

export const app = createApp();
