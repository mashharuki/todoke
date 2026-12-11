import type { KeyObject } from "node:crypto";
import type { ApiError } from "@todoke/shared";
import { Hono } from "hono";
import { z } from "zod";
import { readJson } from "../http";
import type { Jobs } from "../jobs";
import { readSignedTicket } from "../ticket/ticket";
import { buildDashboard } from "./dashboard";
import type { EscrowLedger } from "./ledger";
import { acceptReceipts } from "./service";
import type { FundingStore, UnitEscrow } from "./store";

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
        /** The signed pass the purchase was made with: proof that the shop really holds it. */
        token: z.string().min(1).max(4096),
      }),
    )
    .min(1)
    .max(MAX_RECEIPTS),
});

const error = (code: string, message: string): ApiError => ({ error: { code, message } });

/** Escrow fields that are safe to publish: ledger references only, no keys. */
const publicEscrow = (e: UnitEscrow) => ({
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
  jobs?: Jobs,
  /** Public key the passes were signed with. */
  passKey?: KeyObject,
): Hono {
  const routes = new Hono();
  const disabled = () =>
    error("settlement_disabled", "Settlement is not configured on this server (XRPL seeds)");

  routes.post("/settlements", async (c) => {
    if (!deps) return c.json(disabled(), 503);
    const body = await readJson(c, settleRequestSchema);
    if (!body.ok) return body.response;

    // A receipt counts only with the genuine pass it was made with: a ticket ID alone is public
    // (the dashboard shows it), so anyone could otherwise spend somebody else's pass.
    const refused: { receiptId: string; reason: string }[] = [];
    const receipts = [];
    for (const { token, ...receipt } of body.data.receipts) {
      const pass = passKey ? readSignedTicket(token, passKey) : undefined;
      if (pass?.ok && pass.payload.ticketId === receipt.ticketId) receipts.push(receipt);
      else refused.push({ receiptId: receipt.receiptId, reason: "invalid-token" });
    }
    const plan = await acceptReceipts(deps.store, receipts, nowSeconds());
    // Finish in the background; progress is visible via GET /receipts/{receiptId}.
    const receiptIds = [
      ...plan.assignments.map((a) => a.receipt.receiptId),
      ...plan.resume.map((r) => r.receiptId),
    ];
    if (receiptIds.length > 0) await jobs?.enqueue({ kind: "settle", receiptIds });
    return c.json(
      {
        accepted: plan.assignments.map((a) => a.receipt.receiptId),
        resumed: plan.resume.map((r) => r.receiptId),
        alreadySettled: plan.alreadySettled,
        rejected: [...refused, ...plan.rejected],
      },
      202,
    );
  });

  // The Keeper: returns expired, unused Escrows to the donors.
  routes.post("/settlements/expire", async (c) => {
    if (!deps) return c.json(disabled(), 503);
    const now = nowSeconds();
    const due = (await deps.store.dueEscrows(now)).length;
    await jobs?.enqueue({ kind: "expire" });
    return c.json({ due }, 202);
  });

  routes.get("/dashboard", async (c) => {
    if (!deps) return c.json(disabled(), 503);
    return c.json(await buildDashboard(deps.store, nowSeconds()));
  });

  routes.get("/receipts/:receiptId", async (c) => {
    if (!deps) return c.json(disabled(), 503);
    const receipt = await deps.store.receipt(c.req.param("receiptId"));
    if (!receipt) return c.json(error("receipt_not_found", "Receipt not found"), 404);
    const escrows = await deps.store.escrowsOfReceipt(receipt.receiptId);
    return c.json({
      ...receipt,
      units: escrows.length,
      finished: escrows.filter((e) => e.status === "finished").length,
      escrows: escrows.map(publicEscrow),
    });
  });

  routes.get("/tickets/:ticketId/funding", async (c) => {
    if (!deps) return c.json(disabled(), 503);
    const ticket = await deps.store.ticket(c.req.param("ticketId"));
    if (!ticket) return c.json(error("ticket_not_found", "Ticket not found"), 404);
    return c.json({
      funding: ticket.funding,
      error: ticket.error,
      escrows: (await deps.store.escrowsOf(ticket.payload.ticketId)).map(publicEscrow),
    });
  });

  return routes;
}
