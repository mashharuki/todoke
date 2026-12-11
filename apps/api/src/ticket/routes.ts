import { type ApiError, ZONES } from "@todoke/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { Jobs } from "../jobs";
import { describeIssue } from "../runs/schema";
import type { RunStore } from "../runs/store";
import type { SettlementDeps } from "../settlement/routes";
import {
  claimEligibility,
  confirmClaim,
  type EligibilityGate,
  releaseClaim,
} from "../zk/eligibility";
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
  /** Eligibility proof. Required when the server enforces proofs, ignored otherwise. */
  eligibility: z
    .strictObject({
      /** Base64 of the proof bytes. */
      proof: z.string().min(1).max(60_000),
      /** The proof's public inputs as 0x hex field elements. */
      publicInputs: z.array(z.string().max(80)).length(5),
    })
    .optional(),
});

function error(code: string, message: string): ApiError {
  return { error: { code, message } };
}

export function ticketRoutes(
  store: RunStore,
  keys: TicketKeys,
  nowSeconds: () => number = () => Math.floor(Date.now() / 1000),
  funding?: SettlementDeps,
  eligibility?: EligibilityGate,
  jobs?: Jobs,
): Hono {
  const routes = new Hono();

  routes.get("/ticket-key", (c) =>
    c.json({ algorithm: "ed25519", publicKey: exportPublicKey(keys.publicKey) }),
  );

  routes.post("/runs/:runId/tickets", async (c) => {
    const run = await store.get(c.req.param("runId"));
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

    let claim: { nullifier: string; claimId: string } | undefined;
    if (eligibility) {
      if (!parsed.data.eligibility) {
        return c.json(error("proof_required", "An eligibility proof is required"), 400);
      }
      const claimed = await claimEligibility(eligibility, {
        runId: run.runId,
        zoneId: parsed.data.zoneId,
        shop: parsed.data.shop,
        proof: parsed.data.eligibility,
      });
      if (!claimed.ok) {
        return c.json(
          error(claimed.reason, `Eligibility refused: ${claimed.reason}`),
          claimed.reason === "household_already_claimed" ? 409 : 403,
        );
      }
      claim = { nullifier: claimed.nullifier, claimId: claimed.claimId };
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
      // The household did not get a pass: give its claim back so it can retry.
      if (eligibility && claim) await releaseClaim(eligibility, claim.nullifier, claim.claimId);
      const status = result.reason === "zone-not-in-run" ? 404 : 409;
      return c.json(
        error(result.reason.replaceAll("-", "_"), `Ticket refused: ${result.reason}`),
        status,
      );
    }
    if (eligibility && claim) await confirmClaim(eligibility, claim.nullifier, claim.claimId);
    if (funding) {
      // With funding enabled, each pass locks real Escrows. Without proofs we only know the zone,
      // so allow one pass per run and zone (decided atomically here); with proofs the
      // household's nullifier is the limit.
      const registered = await funding.store.registerTicket(result.payload, {
        oncePerZone: !eligibility,
      });
      if (!registered) {
        return c.json(
          error("ticket_already_issued", "A funded pass already exists for this run and zone"),
          409,
        );
      }
      // Lock the Escrows in the background; progress: GET /tickets/{ticketId}/funding.
      await jobs?.enqueue({ kind: "fund", ticketId: result.payload.ticketId });
    }
    return c.json(
      { token: result.token, payload: result.payload, funding: funding ? "pending" : "disabled" },
      201,
    );
  });

  return routes;
}
