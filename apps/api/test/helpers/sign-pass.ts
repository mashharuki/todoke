import { type KeyObject, sign } from "node:crypto";
import type { TicketPayload } from "@todoke/shared";

/** Signs an arbitrary pass the way the issuer does (test helper: production issues through `issueTicket`). */
export function signPass(payload: TicketPayload, privateKey: KeyObject): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = sign(null, Buffer.from(body, "utf8"), privateKey).toString("base64url");
  return `${body}.${signature}`;
}
