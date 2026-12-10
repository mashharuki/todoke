import type { HealthResponse } from "@todoke/shared";
import { Hono } from "hono";
import { cors } from "hono/cors";
import type { OutageExtractor } from "./extraction/bedrock-extractor";
import type { OraclePublisher } from "./oracle/publisher";
import { runsRoutes } from "./runs/routes";
import { RunStore } from "./runs/store";
import { protectWrites, type RateLimitOptions, rateLimitWrites } from "./security/protect";
import { type SettlementDeps, settlementRoutes } from "./settlement/routes";
import { loadTicketKeys, type TicketKeys } from "./ticket/keys";
import { ticketRoutes } from "./ticket/routes";
import type { EligibilityGate } from "./zk/eligibility";
import { registryRoutes } from "./zk/routes";

export type AppDeps = {
  store?: RunStore;
  publisher?: OraclePublisher;
  extractor?: OutageExtractor;
  ticketKeys?: TicketKeys;
  /** Browser origins allowed to call the API. Defaults to the local Vite dev server. */
  corsOrigins?: string[];
  /** Escrow funding and settlement. Without it, passes are not backed and settlement is off. */
  settlement?: SettlementDeps;
  /** Secret required (as a Bearer credential) on every write request. Unset = guard off (local dev). */
  adminToken?: string;
  /** Household eligibility proofs. Without it, passes are issued without a proof (dev only). */
  eligibility?: EligibilityGate;
  /** Per-client limit on write requests. Defaults to 60 per minute. */
  rateLimit?: RateLimitOptions;
  /** Clock in unix seconds (tests inject a fixed one). */
  now?: () => number;
};

export function createApp({
  store = new RunStore(),
  publisher,
  extractor,
  ticketKeys = loadTicketKeys(undefined),
  corsOrigins = ["http://localhost:5173"],
  settlement,
  adminToken,
  eligibility,
  rateLimit = { max: 60, windowMs: 60_000 },
  now,
}: AppDeps = {}): Hono {
  const app = new Hono();

  // Registered before the routes. Only the listed origins get CORS headers.
  app.use(
    cors({
      origin: corsOrigins,
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: ["Content-Type", "Idempotency-Key", "Authorization"],
      maxAge: 600,
    }),
  );
  // After CORS (so preflights pass), before the routes: limit first, then authenticate.
  app.use("/api/*", rateLimitWrites(rateLimit));
  app.use("/api/*", protectWrites(adminToken));

  app.get("/health", (c) => {
    const body: HealthResponse = { status: "ok", service: "todoke-api" };
    return c.json(body);
  });

  app.route("/api/demo/runs", runsRoutes(store, publisher, extractor));
  app.route("/api/demo", ticketRoutes(store, ticketKeys, now, settlement, eligibility));

  app.route("/api/demo", settlementRoutes(settlement, now));
  app.route("/api/demo", registryRoutes(eligibility));

  return app;
}

export const app = createApp();
