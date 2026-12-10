import { SETTLEMENT_UNIT, type TicketPayload } from "@todoke/shared";
import type { FundingSource } from "../funding/escrow";
import { DEMO_TICKET_AMOUNTS } from "../ticket/ticket";
import { toUnits } from "./units";

/** Seconds after a pass expires during which the shop can still settle before funds return. */
const DEFAULT_SETTLEMENT_GRACE_SECONDS = 3600;

/**
 * FinishAfter delay after issuance. The ledger compares against its own close time, which differs
 * from our clock by seconds: a smaller margin got tecNO_PERMISSION on Testnet (2026-12-10).
 */
const FINISH_AFTER_SECONDS = 20;

export type UnitFunding = {
  source: FundingSource;
  amount: string;
  finishAfterUnix: number;
  cancelAfterUnix: number;
};

/**
 * One Escrow per settlement unit of the pass. Demo split (an assumption, not an official rule):
 * the prefecture funds the basic grant, the NGO funds the extra of the upper tier.
 */
export function fundingUnits(
  payload: TicketPayload,
  graceSeconds = DEFAULT_SETTLEMENT_GRACE_SECONDS,
): UnitFunding[] {
  const units = toUnits(payload.amount);
  if (units === undefined)
    throw new RangeError(`pass amount is not whole units: ${payload.amount}`);
  const prefectureUnits = Math.min(units, toUnits(DEMO_TICKET_AMOUNTS.basic) ?? 0);
  return Array.from({ length: units }, (_, i) => ({
    source: i < prefectureUnits ? "prefecture" : "ngo",
    amount: String(SETTLEMENT_UNIT),
    finishAfterUnix: payload.issuedAt + FINISH_AFTER_SECONDS,
    cancelAfterUnix: payload.expiresAt + graceSeconds,
  }));
}
