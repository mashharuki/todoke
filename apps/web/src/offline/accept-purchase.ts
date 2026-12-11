import type { TicketRefusal } from "@todoke/shared";
import type { AcceptResult, Receipt, RegisterStore } from "./register-store";
import { verifyTicketToken } from "./ticket-token";

export type PurchaseOutcome =
  | { ok: true; receipt: Receipt; duplicate: boolean; remainingMicro: bigint }
  | { ok: false; reason: TicketRefusal | Extract<AcceptResult, { ok: false }>["reason"] };

/**
 * The register's whole offline flow for one purchase: verify the pass (signature, this shop,
 * expiry), then subtract and record it atomically. `receiptId` must stay the same across retries
 * of the same purchase so that a retry never charges twice.
 */
export async function acceptPurchase(
  store: RegisterStore,
  token: string,
  publicKeySpki: string,
  args: { shop: string; amount: string; receiptId: string; now: number },
): Promise<PurchaseOutcome> {
  const verified = await verifyTicketToken(token.trim(), publicKeySpki, {
    shop: args.shop,
    now: args.now,
  });
  if (!verified.ok) return verified;

  const accepted = await store.accept(verified.payload, {
    receiptId: args.receiptId,
    amount: args.amount,
    now: args.now,
    token: token.trim(),
  });
  if (!accepted.ok) return accepted;
  return {
    ok: true,
    receipt: accepted.receipt,
    duplicate: accepted.duplicate,
    remainingMicro: accepted.receipt.balanceAfterMicro,
  };
}
