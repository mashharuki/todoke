import {
  checkTicketContext,
  refuseTicket,
  splitTicketToken,
  type TicketContext,
  type TicketPayload,
  type TicketVerifyResult,
} from "@todoke/shared";

function fromBase64(input: string, urlSafe: boolean): Uint8Array<ArrayBuffer> {
  const normalized = urlSafe ? input.replaceAll("-", "+").replaceAll("_", "/") : input;
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

const isString = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

/** Mirrors the API's payload schema (apps/api/src/ticket/ticket.ts). */
function parsePayload(json: unknown): TicketPayload | undefined {
  if (typeof json !== "object" || json === null) return undefined;
  const o = json as Record<string, unknown>;
  const asset = o.asset as Record<string, unknown> | null | undefined;
  if (
    o.v !== 1 ||
    !isString(o.ticketId) ||
    !isString(o.runId) ||
    !isString(o.oracleSnapshotId) ||
    !isString(o.policyVersion) ||
    !isString(o.zoneId) ||
    (o.tier !== "basic" && o.tier !== "upper") ||
    typeof asset !== "object" ||
    asset === null ||
    typeof asset.currency !== "string" ||
    typeof asset.issuer !== "string" ||
    typeof o.amount !== "string" ||
    !/^\d+(\.\d+)?$/.test(o.amount) ||
    !isString(o.shop) ||
    !isInt(o.issuedAt) ||
    !isInt(o.expiresAt)
  ) {
    return undefined;
  }
  return {
    v: 1,
    ticketId: o.ticketId,
    runId: o.runId,
    oracleSnapshotId: o.oracleSnapshotId,
    policyVersion: o.policyVersion,
    zoneId: o.zoneId,
    tier: o.tier,
    asset: { currency: asset.currency, issuer: asset.issuer },
    amount: o.amount,
    shop: o.shop,
    issuedAt: o.issuedAt,
    expiresAt: o.expiresAt,
  };
}

/**
 * Offline verification in the register (WebCrypto Ed25519): needs only the issuer's public key
 * (base64 SPKI DER from `GET /api/demo/ticket-key`), the shop's own address, and the clock.
 */
export async function verifyTicketToken(
  token: string,
  publicKeySpki: string,
  ctx: TicketContext,
): Promise<TicketVerifyResult> {
  const fail = refuseTicket;
  const split = splitTicketToken(token);
  if (!split) return fail("malformed");
  const { body, signature } = split;

  let signatureOk: boolean;
  let json: unknown;
  try {
    const key = await crypto.subtle.importKey(
      "spki",
      fromBase64(publicKeySpki, false),
      "Ed25519",
      false,
      ["verify"],
    );
    signatureOk = await crypto.subtle.verify(
      "Ed25519",
      key,
      fromBase64(signature, true),
      new TextEncoder().encode(body),
    );
    json = JSON.parse(new TextDecoder().decode(fromBase64(body, true)));
  } catch {
    return fail("malformed");
  }
  if (!signatureOk) return fail("bad-signature");

  const payload = parsePayload(json);
  if (!payload) return fail("malformed");
  const refusal = checkTicketContext(payload, ctx);
  if (refusal) return fail(refusal);
  return { ok: true, payload };
}
