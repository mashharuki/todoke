import { type ApiError, ZONES } from "@todoke/shared";
import { Hono } from "hono";
import { z } from "zod";
import { describeIssue } from "../runs/schema";
import type { RunStore } from "../runs/store";
import { exportPublicKey, type TicketKeys } from "./keys";
import { issueTicket } from "./ticket";

const DAY_SECONDS = 86_400;

/** XRPL classic address: starts with `r`, base58 alphabet, 25-35 chars. */
const xrplAddress = z.string().regex(/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/);

const issueRequestSchema = z.strictObject({
  zoneId: z.enum(Object.keys(ZONES) as [keyof typeof ZONES, ...(keyof typeof ZONES)[]]),
  shop: xrplAddress,
  /** Seconds the ticket stays valid. Defaults to one day, at most 30 days. */
  ttlSeconds: z
    .number()
    .int()
    .min(60)
    .max(30 * DAY_SECONDS)
    .default(DAY_SECONDS),
});

function error(code: string, message: string): ApiError {
  return { error: { code, message } };
}

export function ticketRoutes(
  store: RunStore,
  keys: TicketKeys,
  nowSeconds: () => number = () => Math.floor(Date.now() / 1000),
): Hono {
  const routes = new Hono();

  routes.get("/ticket-key", (c) =>
    c.json({ algorithm: "ed25519", publicKey: exportPublicKey(keys.publicKey) }),
  );

  routes.post("/runs/:runId/tickets", async (c) => {
    const run = store.get(c.req.param("runId"));
    if (!run) return c.json(error("run_not_found", "Run not found"), 404);

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json(error("invalid_json", "Request body must be JSON"), 400);
    }
    const parsed = issueRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(error("invalid_request", describeIssue(parsed.error)), 400);
    }

    const now = nowSeconds();
    const result = issueTicket(
      run,
      {
        zoneId: parsed.data.zoneId,
        shop: parsed.data.shop,
        expiresAt: now + parsed.data.ttlSeconds,
        now,
      },
      keys.privateKey,
    );
    if (!result.ok) {
      const status = result.reason === "zone-not-in-run" ? 404 : 409;
      return c.json(
        error(result.reason.replaceAll("-", "_"), `Ticket refused: ${result.reason}`),
        status,
      );
    }
    return c.json({ token: result.token, payload: result.payload }, 201);
  });

  return routes;
}
