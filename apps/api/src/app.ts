import type { HealthResponse } from "@todoke/shared";
import { Hono } from "hono";
import type { OutageExtractor } from "./extraction/bedrock-extractor";
import type { OraclePublisher } from "./oracle/publisher";
import { runsRoutes } from "./runs/routes";
import { RunStore } from "./runs/store";
import { loadTicketKeys, type TicketKeys } from "./ticket/keys";
import { ticketRoutes } from "./ticket/routes";

export type AppDeps = {
  store?: RunStore;
  publisher?: OraclePublisher;
  extractor?: OutageExtractor;
  ticketKeys?: TicketKeys;
  /** Clock in unix seconds (tests inject a fixed one). */
  now?: () => number;
};

export function createApp({
  store = new RunStore(),
  publisher,
  extractor,
  ticketKeys = loadTicketKeys(undefined),
  now,
}: AppDeps = {}): Hono {
  const app = new Hono();

  app.get("/health", (c) => {
    const body: HealthResponse = { status: "ok", service: "todoke-api" };
    return c.json(body);
  });

  app.route("/api/demo/runs", runsRoutes(store, publisher, extractor));
  app.route("/api/demo", ticketRoutes(store, ticketKeys, now));

  return app;
}

export const app = createApp();
