import { type KeyObject, randomUUID, sign, verify } from "node:crypto";
import {
  checkTicketContext,
  type DemoRun,
  RLUSD_TESTNET,
  refuseTicket,
  splitTicketToken,
  type TicketContext,
  type TicketPayload,
  type TicketVerifyResult,
  type ZoneId,
} from "@todoke/shared";
import { z } from "zod";

/**
 * Demo face values per grant tier (RLUSD, Testnet, no financial value).
 * These are demo assumptions, not values from an official source.
 */
export const DEMO_TICKET_AMOUNTS = { basic: "10", upper: "15" } as const;

const payloadSchema = z.strictObject({
  v: z.literal(1),
  ticketId: z.string().min(1),
  runId: z.string().min(1),
  /** The confirmed Oracle entry this ticket is bound to: `<txHash>@<ledgerIndex>`. */
  oracleSnapshotId: z.string().min(1),
  policyVersion: z.string().min(1),
  zoneId: z.string().min(1),
  tier: z.enum(["basic", "upper"]),
  asset: z.strictObject({ currency: z.string(), issuer: z.string() }),
  amount: z.string().regex(/^\d+(\.\d+)?$/),
  /** XRPL address of the one shop that may accept this ticket. */
  shop: z.string().min(1),
  issuedAt: z.number().int(),
  expiresAt: z.number().int(),
}) satisfies z.ZodType<TicketPayload>;

type IssueRefusal =
  | "oracle-not-confirmed"
  | "zone-not-in-run"
  | "zone-not-granted"
  | "oracle-mismatch"
  | "invalid-expiry";

export type IssueResult =
  | { ok: true; payload: TicketPayload; token: string }
  | { ok: false; reason: IssueRefusal };

const b64 = (buf: Buffer) => buf.toString("base64url");

/**
 * Issues a signed ticket. Refuses unless the run's Oracle is confirmed on the ledger, the zone
 * is granted, and the value read back from the ledger equals the score used to grant it.
 * The token is `<base64url(payload JSON)>.<base64url(Ed25519 signature)>` (the QR content).
 */
export function issueTicket(
  run: DemoRun,
  args: { zoneId: ZoneId; shop: string; expiresAt: number; now: number },
  privateKey: KeyObject,
): IssueResult {
  const refuse = (reason: IssueRefusal): IssueResult => ({ ok: false, reason });
  const { oracle } = run;
  if (run.status !== "oracle-confirmed" || !oracle || oracle.ledgerIndex === undefined) {
    return refuse("oracle-not-confirmed");
  }
  const score = run.scores.find((s) => s.zoneId === args.zoneId);
  if (!score) return refuse("zone-not-in-run");
  if (score.decision.status !== "granted" || score.priority === null) {
    return refuse("zone-not-granted");
  }
  const tier = score.decision.tier;
  if (tier !== "basic" && tier !== "upper") return refuse("zone-not-granted");
  const confirmed = oracle.readBack?.find((r) => r.zoneId === args.zoneId);
  if (!confirmed || confirmed.priority !== score.priority) return refuse("oracle-mismatch");
  if (!Number.isInteger(args.expiresAt) || args.expiresAt <= args.now) {
    return refuse("invalid-expiry");
  }

  const payload: TicketPayload = {
    v: 1,
    ticketId: randomUUID(),
    runId: run.runId,
    oracleSnapshotId: `${oracle.txHash}@${oracle.ledgerIndex}`,
    policyVersion: run.policyVersion,
    zoneId: args.zoneId,
    tier,
    asset: { currency: RLUSD_TESTNET.currency, issuer: RLUSD_TESTNET.issuer },
    amount: DEMO_TICKET_AMOUNTS[tier],
    shop: args.shop,
    issuedAt: args.now,
    expiresAt: args.expiresAt,
  };
  const body = b64(Buffer.from(JSON.stringify(payload), "utf8"));
  const signature = b64(sign(null, Buffer.from(body, "utf8"), privateKey));
  return { ok: true, payload, token: `${body}.${signature}` };
}

/**
 * Checks only that the token is a genuine pass issued with this key, whatever the clock says.
 * Settlement uses it: a shop may report a purchase after the pass expired (within the grace
 * period), and the Escrows decide how long the funds stay available.
 */
export function readSignedTicket(token: string, publicKey: KeyObject): TicketVerifyResult {
  const fail = refuseTicket;
  const split = splitTicketToken(token);
  if (!split) return fail("malformed");
  const { body, signature } = split;

  let signatureOk = false;
  try {
    signatureOk = verify(
      null,
      Buffer.from(body, "utf8"),
      publicKey,
      Buffer.from(signature, "base64url"),
    );
  } catch {
    return fail("malformed");
  }
  if (!signatureOk) return fail("bad-signature");

  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return fail("malformed");
  }
  const parsed = payloadSchema.safeParse(json);
  if (!parsed.success) return fail("malformed");
  return { ok: true, payload: parsed.data };
}

/**
 * Offline check done by the shop's register: needs only the issuer's public key,
 * the shop's own address, and the clock. No network access.
 */
export function verifyTicket(
  token: string,
  publicKey: KeyObject,
  ctx: TicketContext,
): TicketVerifyResult {
  const read = readSignedTicket(token, publicKey);
  if (!read.ok) return read;
  const refusal = checkTicketContext(read.payload, ctx);
  return refusal ? refuseTicket(refusal) : read;
}
