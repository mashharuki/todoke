import { RLUSD_TESTNET } from "@todoke/shared";
import type { EscrowCancel, EscrowCreate, EscrowFinish } from "xrpl";

/** XRPL timestamps count seconds since 2000-01-01T00:00:00Z. */
const RIPPLE_EPOCH_OFFSET = 946684800;

export const toRippleTime = (unixSeconds: number): number => unixSeconds - RIPPLE_EPOCH_OFFSET;

const toHex = (s: string) => Buffer.from(s, "utf8").toString("hex").toUpperCase();

export type FundingSource = "prefecture" | "ngo";

export type EscrowPlan = {
  /** Donor account that locks the RLUSD (and gets it back on cancel). */
  donor: string;
  /** Partner shop that receives the RLUSD on finish. */
  shop: string;
  /** Fixed amount of one escrow, as a decimal string of RLUSD. */
  amount: string;
  source: FundingSource;
  /** Shop may finish at or after this time (unix seconds). */
  finishAfterUnix: number;
  /** Anyone may cancel at or after this time; the amount returns to the donor (unix seconds). */
  cancelAfterUnix: number;
};

/**
 * Token Escrow (RLUSD) with a fixed destination. `FinishAfter` gates settlement and `CancelAfter`
 * is the expiry after which the unused amount goes back to the donor. Because the destination is
 * fixed to the shop, who submits EscrowFinish does not matter.
 */
export function buildEscrowCreate(plan: EscrowPlan): EscrowCreate {
  if (!/^\d+(\.\d+)?$/.test(plan.amount) || Number(plan.amount) <= 0) {
    throw new Error("escrow amount must be a positive decimal string");
  }
  if (plan.finishAfterUnix >= plan.cancelAfterUnix) {
    throw new Error("FinishAfter must be earlier than CancelAfter");
  }
  return {
    TransactionType: "EscrowCreate",
    Account: plan.donor,
    Destination: plan.shop,
    Amount: {
      currency: RLUSD_TESTNET.currency,
      issuer: RLUSD_TESTNET.issuer,
      value: plan.amount,
    },
    FinishAfter: toRippleTime(plan.finishAfterUnix),
    CancelAfter: toRippleTime(plan.cancelAfterUnix),
    // Per-source tracking: the funding source is recorded on the ledger with the escrow itself.
    Memos: [
      {
        Memo: {
          MemoType: toHex("todoke/source"),
          MemoData: toHex(plan.source),
        },
      },
    ],
  };
}

export function buildEscrowFinish(args: {
  submitter: string;
  owner: string;
  offerSequence: number;
}): EscrowFinish {
  return {
    TransactionType: "EscrowFinish",
    Account: args.submitter,
    Owner: args.owner,
    OfferSequence: args.offerSequence,
  };
}

export function buildEscrowCancel(args: {
  submitter: string;
  owner: string;
  offerSequence: number;
}): EscrowCancel {
  return {
    TransactionType: "EscrowCancel",
    Account: args.submitter,
    Owner: args.owner,
    OfferSequence: args.offerSequence,
  };
}
