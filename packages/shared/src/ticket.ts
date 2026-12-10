/**
 * Signed content of an aid pass (the QR token carries it as base64url JSON).
 * The API signs it (Ed25519) and the shop's register verifies it offline.
 */
export type TicketPayload = {
  v: 1;
  ticketId: string;
  runId: string;
  /** The confirmed Oracle entry this pass is bound to: `<txHash>@<ledgerIndex>`. */
  oracleSnapshotId: string;
  policyVersion: string;
  zoneId: string;
  tier: "basic" | "upper";
  asset: { currency: string; issuer: string };
  /** Face value as a decimal string of the asset. */
  amount: string;
  /** XRPL address of the one shop that may accept this pass. */
  shop: string;
  /** Unix seconds. */
  issuedAt: number;
  /** Unix seconds. */
  expiresAt: number;
};

/** Why a pass was refused at the register. */
export type TicketRefusal = "malformed" | "bad-signature" | "wrong-shop" | "expired";

/** This shop's address and the clock (unix seconds), the only inputs of an offline check. */
export type TicketContext = { shop: string; now: number };

export type TicketVerifyResult =
  | { ok: true; payload: TicketPayload }
  | { ok: false; reason: TicketRefusal };

export const refuseTicket = (reason: TicketRefusal): TicketVerifyResult => ({ ok: false, reason });

/** Splits `<body>.<signature>` (both base64url). Returns undefined unless there are exactly two parts. */
export function splitTicketToken(token: string): { body: string; signature: string } | undefined {
  const parts = token.split(".");
  const [body, signature] = parts;
  return parts.length === 2 && body && signature ? { body, signature } : undefined;
}

/** Checks a verified payload against this shop and the clock (unix seconds). */
export function checkTicketContext(
  payload: TicketPayload,
  ctx: TicketContext,
): "wrong-shop" | "expired" | undefined {
  if (payload.shop !== ctx.shop) return "wrong-shop";
  if (ctx.now >= payload.expiresAt) return "expired";
  return undefined;
}
