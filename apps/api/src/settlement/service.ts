import type { TicketPayload } from "@todoke/shared";
import { fundingUnits } from "./funding-plan";
import type { CreateOutcome, EscrowLedger } from "./ledger";
import {
  loadView,
  planExpiry,
  planSettlement,
  type ReceiptInput,
  type SettlementPlan,
} from "./plan";
import type { FundingStore, UnitEscrow } from "./store";

const MAX_ERROR_LENGTH = 300;

/** Planning is a proposal: when another request takes the same units first, plan again. */
const MAX_ASSIGN_ATTEMPTS = 3;

/** How many times the Keeper starts a failed funding again before it gives up (one per minute). */
export const MAX_FUNDING_ATTEMPTS = 10;

/** Another worker already took this unit: stop quietly, it is theirs to create. */
class UnitTaken extends Error {}

const describe = (cause: unknown): string =>
  (cause instanceof Error ? cause.message : String(cause)).slice(0, MAX_ERROR_LENGTH);

/**
 * Locks every unit of a pass in its own Escrow (sequentially, so each donor's sequence numbers
 * stay ordered). Never throws: a failure marks the pass `failed`; already locked units stay
 * recorded, so they can still be cancelled back to the donors after expiry. `retryFailedFundings`
 * runs a failed pass again (`notBefore`: the time of that retry, see `fundingUnits`).
 *
 * Safe to run again for the same pass (a worker that died, a retried invocation): each unit is
 * written as `creating` BEFORE its EscrowCreate is sent, and a rerun first asks the ledger what
 * became of it, so a unit is never created twice and never lost.
 */
export async function fundTicket(
  store: FundingStore,
  ledger: EscrowLedger,
  payload: TicketPayload,
  graceSeconds?: number,
  notBefore?: number,
): Promise<void> {
  try {
    const existing = await store.escrowsOf(payload.ticketId);
    for (const [index, unit] of fundingUnits(payload, graceSeconds, notBefore).entries()) {
      const before = existing.find((e) => e.index === index);
      if (before?.status === "creating") {
        const resolved = await resolveCreating(store, ledger, before);
        if (resolved === "pending") {
          throw new Error(`EscrowCreate of unit ${index} may still land: try again later`);
        }
      } else if (before) {
        continue; // already locked (or further along)
      }
      if ((await store.escrowsOf(payload.ticketId)).some((e) => e.index === index)) continue;

      await ledger.create({ ...unit, shop: payload.shop }, async (attempt) => {
        // Awaited before the EscrowCreate is sent: only the worker that records the unit sends it.
        const mine = await store.addEscrow({
          ticketId: payload.ticketId,
          index,
          source: unit.source,
          owner: attempt.owner,
          shop: payload.shop,
          sequence: attempt.sequence,
          createTxHash: attempt.txHash,
          lastLedgerSequence: attempt.lastLedgerSequence,
          finishAfterUnix: unit.finishAfterUnix,
          cancelAfterUnix: unit.cancelAfterUnix,
          status: "creating",
        });
        if (!mine) throw new UnitTaken();
      });
      await store.markLocked({ ticketId: payload.ticketId, index });
    }
    await store.setFunding(payload.ticketId, "funded");
  } catch (cause) {
    if (cause instanceof UnitTaken) return; // the other worker finishes the pass and sets its state
    await store.setFunding(payload.ticketId, "failed", describe(cause));
  }
}

/**
 * Starts failed fundings again (the donor ran out of tokens, the network dropped, a worker died).
 * The pass keeps its units that are already locked; only the missing ones are created. Passes that
 * ran out of attempts or whose pass has expired stay failed: their locked units go back to the
 * donors after the deadline. Returns the passes it ran again.
 */
export async function retryFailedFundings(
  store: FundingStore,
  ledger: EscrowLedger,
  now: number,
  graceSeconds?: number,
): Promise<string[]> {
  const retried: string[] = [];
  for (const ticket of await store.allTickets()) {
    const { payload } = ticket;
    if (ticket.funding !== "failed" || payload.expiresAt <= now) continue;
    // Only the worker that moves `failed` to `pending` runs it; the others skip the pass.
    if (!(await store.reopenFunding(payload.ticketId, MAX_FUNDING_ATTEMPTS))) continue;
    await fundTicket(store, ledger, payload, graceSeconds, now);
    retried.push(payload.ticketId);
  }
  return retried;
}

/**
 * Settles what became of a `creating` unit: `applied` locks it, `failed` removes it so it can be
 * created again, `pending` leaves it alone (the transaction may still land).
 */
async function resolveCreating(
  store: FundingStore,
  ledger: EscrowLedger,
  escrow: UnitEscrow,
): Promise<CreateOutcome> {
  const outcome = await ledger.resolveCreate({
    txHash: escrow.createTxHash,
    lastLedgerSequence: escrow.lastLedgerSequence ?? Number.MAX_SAFE_INTEGER,
  });
  if (outcome === "applied") await store.markLocked(escrow);
  else if (outcome === "failed") await store.discardCreating(escrow);
  return outcome;
}

/**
 * Plans a settlement and records the assignments. Execution is separate (`executeSettlement`).
 * Several requests may run at once: each receipt is assigned by one atomic store step, so a unit
 * never settles two receipts and a receipt ID never settles twice. A receipt that loses a race for
 * its units is planned again from fresh data (a few times), then rejected as `exceeds-funding`.
 */
export async function acceptReceipts(
  store: FundingStore,
  receipts: ReceiptInput[],
  now: number,
): Promise<SettlementPlan> {
  const result: SettlementPlan = { assignments: [], resume: [], alreadySettled: [], rejected: [] };
  let pending = receipts;

  for (let attempt = 0; attempt < MAX_ASSIGN_ATTEMPTS && pending.length > 0; attempt++) {
    const plan = planSettlement({ receipts: pending, view: await loadView(store, pending), now });
    result.resume.push(...plan.resume);
    result.alreadySettled.push(...plan.alreadySettled);
    result.rejected.push(...plan.rejected);

    const lost: ReceiptInput[] = [];
    for (const { receipt, escrows } of plan.assignments) {
      const outcome = await store.assignReceipt({ ...receipt }, escrows);
      if (outcome === "ok") {
        result.assignments.push({
          receipt,
          escrows: escrows.map((e) => ({ ...e, status: "assigned", receiptId: receipt.receiptId })),
        });
      } else {
        lost.push(receipt);
      }
    }
    pending = lost;
  }
  for (const receipt of pending) {
    result.rejected.push({ receiptId: receipt.receiptId, reason: "exceeds-funding" });
  }
  return result;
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
    await store.setReceiptError(receiptId, undefined);
    for (const escrow of escrows) {
      // Another worker may be sending this unit's Finish already: leave it to them.
      if (!(await store.acquireExecution(escrow))) continue;
      try {
        const { txHash } = await ledger.finish(escrow, (h) => store.recordPending(escrow, h));
        await store.closeEscrow(escrow, "finished", txHash);
      } catch (cause) {
        await store.releaseExecution(escrow);
        await store.setReceiptError(receiptId, describe(cause));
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
  // A unit whose EscrowCreate result was never recorded may be locked on the ledger: find out first,
  // otherwise its funds would never be returned.
  for (const escrow of await store.creatingEscrows()) {
    await resolveCreating(store, ledger, escrow).catch(() => undefined);
  }
  for (const escrow of planExpiry(await store.dueEscrows(now), now)) {
    if (!(await store.acquireExecution(escrow))) continue;
    try {
      const { txHash } = await ledger.cancel(escrow, (h) => store.recordPending(escrow, h));
      await store.closeEscrow(escrow, "cancelled", txHash);
      cancelled.push({ ...escrow, status: "cancelled", cancelTxHash: txHash });
    } catch (cause) {
      await store.releaseExecution(escrow);
      failed.push({ escrow, error: describe(cause) });
    }
  }
  return { cancelled, failed };
}
