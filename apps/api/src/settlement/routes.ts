import type { ApiError } from "@todoke/shared";
import { Hono } from "hono";
import { z } from "zod";
import { readJson } from "../http";
import { buildDashboard } from "./dashboard";
import type { EscrowLedger } from "./ledger";
import { planExpiry } from "./plan";
import { acceptReceipts, executeSettlement, expireEscrows } from "./service";
import type { FundingStore } from "./store";

export type SettlementDeps = {
  store: FundingStore;
  ledger: EscrowLedger;
  /** Seconds after a pass expires during which the shop can still settle. */
  graceSeconds?: number;
};

const MAX_RECEIPTS = 200;

const settleRequestSchema = z.strictObject({
  receipts: z
    .array(
      z.strictObject({
        receiptId: z.string().min(1).max(128),
        ticketId: z.string().min(1).max(128),
        amount: z.string().min(1).max(32),
      }),
    )
    .min(1)
    .max(MAX_RECEIPTS),
});

const error = (code: string, message: string): ApiError => ({ error: { code, message } });

/** Escrow fields that are safe to publish: ledger references only, no keys. */
const publicEscrow = (e: ReturnType<FundingStore["allEscrows"]>[number]) => ({
  source: e.source,
  status: e.status,
  owner: e.owner,
  sequence: e.sequence,
  createTxHash: e.createTxHash,
  finishTxHash: e.finishTxHash,
  cancelTxHash: e.cancelTxHash,
});

export function settlementRoutes(
  deps: SettlementDeps | undefined,
  nowSeconds: () => number = () => Math.floor(Date.now() / 1000),
): Hono {
  const routes = new Hono();
  const disabled = () =>
    error("settlement_disabled", "Settlement is not configured on this server (XRPL seeds)");

  routes.post("/settlements", async (c) => {
    if (!deps) return c.json(disabled(), 503);
    const body = await readJson(c, settleRequestSchema);
    if (!body.ok) return body.response;

    const plan = acceptReceipts(deps.store, body.data.receipts, nowSeconds());
    // Finish in the background; progress is visible via GET /receipts/{receiptId}.
    void executeSettlement(deps.store, deps.ledger, plan);
    return c.json(
      {
        accepted: plan.assignments.map((a) => a.receipt.receiptId),
        resumed: plan.resume.map((r) => r.receiptId),
        alreadySettled: plan.alreadySettled,
        rejected: plan.rejected,
      },
      202,
    );
  });

  // The Keeper: returns expired, unused Escrows to the donors.
  routes.post("/settlements/expire", (c) => {
    if (!deps) return c.json(disabled(), 503);
    const now = nowSeconds();
    const due = planExpiry(deps.store, now).length;
    void expireEscrows(deps.store, deps.ledger, now);
    return c.json({ due }, 202);
  });

  routes.get("/dashboard", (c) => {
    if (!deps) return c.json(disabled(), 503);
    return c.json(buildDashboard(deps.store, nowSeconds()));
  });

  routes.get("/receipts/:receiptId", (c) => {
    if (!deps) return c.json(disabled(), 503);
    const receipt = deps.store.receipt(c.req.param("receiptId"));
    if (!receipt) return c.json(error("receipt_not_found", "Receipt not found"), 404);
    const escrows = deps.store.escrowsOfReceipt(receipt.receiptId);
    return c.json({
      ...receipt,
      units: escrows.length,
      finished: escrows.filter((e) => e.status === "finished").length,
      escrows: escrows.map(publicEscrow),
    });
  });

  routes.get("/tickets/:ticketId/funding", (c) => {
    if (!deps) return c.json(disabled(), 503);
    const ticket = deps.store.ticket(c.req.param("ticketId"));
    if (!ticket) return c.json(error("ticket_not_found", "Ticket not found"), 404);
    return c.json({
      funding: ticket.funding,
      error: ticket.error,
      escrows: deps.store.escrowsOf(ticket.payload.ticketId).map(publicEscrow),
    });
  });

  return routes;
}
