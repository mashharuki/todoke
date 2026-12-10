import type { TicketPayload } from "@todoke/shared";
import { fundingUnits } from "./funding-plan";
import type { EscrowLedger } from "./ledger";
import { planExpiry, planSettlement, type ReceiptInput, type SettlementPlan } from "./plan";
import type { FundingStore, UnitEscrow } from "./store";

const MAX_ERROR_LENGTH = 300;

const describe = (cause: unknown): string =>
  (cause instanceof Error ? cause.message : String(cause)).slice(0, MAX_ERROR_LENGTH);

/**
 * Locks every unit of a pass in its own Escrow (sequentially, so each donor's sequence numbers
 * stay ordered). Never throws: a failure marks the pass `failed`; already locked units stay
 * recorded, so they can still be cancelled back to the donors after expiry.
 */
export async function fundTicket(
  store: FundingStore,
  ledger: EscrowLedger,
  payload: TicketPayload,
  graceSeconds?: number,
): Promise<void> {
  try {
    for (const unit of fundingUnits(payload, graceSeconds)) {
      const created = await ledger.create({ ...unit, shop: payload.shop });
      store.addEscrow({
        ticketId: payload.ticketId,
        source: unit.source,
        owner: created.owner,
        shop: payload.shop,
        sequence: created.sequence,
        createTxHash: created.txHash,
        finishAfterUnix: unit.finishAfterUnix,
        cancelAfterUnix: unit.cancelAfterUnix,
        status: "locked",
      });
    }
    store.setFunding(payload.ticketId, "funded");
  } catch (cause) {
    store.setFunding(payload.ticketId, "failed", describe(cause));
  }
}

/** Plans a settlement and records the assignments. Execution is separate (`executeSettlement`). */
export function acceptReceipts(
  store: FundingStore,
  receipts: ReceiptInput[],
  now: number,
): SettlementPlan {
  const plan = planSettlement({ receipts, store, now });
  for (const { receipt, escrows } of plan.assignments) {
    store.saveReceipt({ ...receipt });
    for (const e of escrows) {
      e.status = "assigned";
      e.receiptId = receipt.receiptId;
    }
  }
  return plan;
}

/** Finishes the assigned Escrows of each receipt. A failure is kept on the receipt; replay resumes. */
export async function executeSettlement(
  store: FundingStore,
  ledger: EscrowLedger,
  plan: SettlementPlan,
): Promise<void> {
  const jobs = [
    ...plan.assignments.map((a) => ({ receiptId: a.receipt.receiptId, escrows: a.escrows })),
    ...plan.resume,
  ];
  for (const { receiptId, escrows } of jobs) {
    const receipt = store.receipt(receiptId);
    if (receipt) receipt.error = undefined;
    for (const escrow of escrows) {
      try {
        const { txHash } = await ledger.finish(escrow, (h) => {
          escrow.pendingTxHash = h;
        });
        escrow.status = "finished";
        escrow.finishTxHash = txHash;
        escrow.pendingTxHash = undefined;
      } catch (cause) {
        if (receipt) receipt.error = describe(cause);
        break; // keep the remaining units assigned; a retry with the same receipt resumes them
      }
    }
  }
}

/** Cancels expired, still-open Escrows so the unused amount returns to the donors. */
export async function expireEscrows(
  store: FundingStore,
  ledger: EscrowLedger,
  now: number,
): Promise<{ cancelled: UnitEscrow[]; failed: { escrow: UnitEscrow; error: string }[] }> {
  const cancelled: UnitEscrow[] = [];
  const failed: { escrow: UnitEscrow; error: string }[] = [];
  for (const escrow of planExpiry(store, now)) {
    try {
      const { txHash } = await ledger.cancel(escrow, (h) => {
        escrow.pendingTxHash = h;
      });
      escrow.status = "cancelled";
      escrow.cancelTxHash = txHash;
      escrow.pendingTxHash = undefined;
      cancelled.push(escrow);
    } catch (cause) {
      failed.push({ escrow, error: describe(cause) });
    }
  }
  return { cancelled, failed };
}
