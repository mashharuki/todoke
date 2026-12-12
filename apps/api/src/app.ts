import type { HealthResponse } from "@todoke/shared";
import { Hono } from "hono";
import { cors } from "hono/cors";
import type { OutageExtractor } from "./extraction/bedrock-extractor";
import { inProcessJobs, type Jobs } from "./jobs";
import type { OraclePublisher } from "./oracle/publisher";
import { runsRoutes } from "./runs/routes";
import { MemoryRunStore, type RunStore } from "./runs/store";
import { operatorCheck, type RateLimitOptions, rateLimitWrites } from "./security/protect";
import { type SettlementDeps, settlementRoutes } from "./settlement/routes";
import { loadTicketKeys, type TicketKeys } from "./ticket/keys";
import { ticketRoutes } from "./ticket/routes";
import type { ApplePassConfig } from "./wallet/apple-pass";
import { walletRoutes } from "./wallet/routes";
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
  /**
   * The operator's secret (a Bearer credential). Only the registrar's actions need it (adding a
   * household to the registry). Unset = every request counts as the operator's (local dev).
   */
  adminToken?: string;
  /**
   * Demo only: how many households may register themselves without the operator's credential.
   * 0 (default) = only the operator registers. Households are synthetic in the demo.
   */
  demoSelfRegistration?: number;
  /** Household eligibility proofs. Without it, passes are issued without a proof (dev only). */
  eligibility?: EligibilityGate;
  /** Signing setup for Apple Wallet passes. Without it the Wallet endpoint answers 501. */
  appleWallet?: ApplePassConfig;
  /** Per-client limit on write requests. Defaults to 60 per minute. */
  rateLimit?: RateLimitOptions;
  /** Clock in unix seconds (tests inject a fixed one). */
  now?: () => number;
  /** Where follow-up work goes after a response. Defaults to running it in this process. */
  jobs?: Jobs;
};

export function createApp({
  store = new MemoryRunStore(),
  publisher,
  extractor,
  ticketKeys = loadTicketKeys(undefined),
  corsOrigins = ["http://localhost:5173"],
  settlement,
  adminToken,
  demoSelfRegistration = 0,
  eligibility,
  appleWallet,
  rateLimit = { max: 60, windowMs: 60_000 },
  now,
  jobs = inProcessJobs({ runs: store, publisher, settlement, now }),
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
  // After CORS (so preflights pass), before the routes. Every write is rate limited; what lets a
  // request through is decided by each route (a proof, a signed pass, or the operator).
  app.use("/api/*", rateLimitWrites(rateLimit));

  app.get("/health", (c) => {
    const body: HealthResponse = { status: "ok", service: "todoke-api" };
    return c.json(body);
  });

  app.route("/api/demo/runs", runsRoutes(store, publisher, extractor, jobs));
  app.route("/api/demo", ticketRoutes(store, ticketKeys, now, settlement, eligibility, jobs));

  app.route("/api/demo", walletRoutes(appleWallet, ticketKeys.publicKey, now));
  app.route("/api/demo", settlementRoutes(settlement, now, jobs, ticketKeys.publicKey));
  app.route(
    "/api/demo",
    registryRoutes(eligibility, {
      isOperator: operatorCheck(adminToken),
      demoSelfRegistration,
    }),
  );

  return app;
}

export const app = createApp();
