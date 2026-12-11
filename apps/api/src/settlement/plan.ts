import type { FundingStore, SettledReceipt, TicketRecord, UnitEscrow } from "./store";
import { toUnits } from "./units";

/** Margin around FinishAfter/CancelAfter: the ledger's close time differs from our clock. */
const FINISH_MARGIN_SECONDS = 30;

export type ReceiptInput = { receiptId: string; ticketId: string; amount: string };

type Rejection = {
  receiptId: string;
  reason:
    | "unknown-ticket"
    | "not-funded"
    | "not-whole-unit"
    | "exceeds-funding"
    | "receipt-conflict";
};

/** What planning reads: loaded beforehand, so the planning itself stays pure and synchronous. */
export type FundingView = {
  receipt(receiptId: string): SettledReceipt | undefined;
  ticket(ticketId: string): TicketRecord | undefined;
  escrowsOf(ticketId: string): UnitEscrow[];
  escrowsOfReceipt(receiptId: string): UnitEscrow[];
};

/** Loads what planning `receipts` needs. The decision made on it is only a proposal: the store's
 * `assignReceipt` is the atomic step that confirms or refuses it. */
export async function loadView(
  store: FundingStore,
  receipts: ReceiptInput[],
): Promise<FundingView> {
  const known = new Map<string, SettledReceipt | undefined>();
  const tickets = new Map<string, TicketRecord | undefined>();
  const escrows = new Map<string, UnitEscrow[]>();
  const byReceipt = new Map<string, UnitEscrow[]>();
  for (const r of receipts) {
    if (known.has(r.receiptId)) continue;
    const saved = await store.receipt(r.receiptId);
    known.set(r.receiptId, saved);
    if (saved) byReceipt.set(r.receiptId, await store.escrowsOfReceipt(r.receiptId));
    if (!tickets.has(r.ticketId)) {
      tickets.set(r.ticketId, await store.ticket(r.ticketId));
      escrows.set(r.ticketId, await store.escrowsOf(r.ticketId));
    }
  }
  return {
    receipt: (id) => known.get(id),
    ticket: (id) => tickets.get(id),
    escrowsOf: (id) => escrows.get(id) ?? [],
    escrowsOfReceipt: (id) => byReceipt.get(id) ?? [],
  };
}

export type SettlementPlan = {
  /** New receipts and the Escrows chosen to settle them. */
  assignments: { receipt: ReceiptInput; escrows: UnitEscrow[] }[];
  /** Receipts accepted earlier whose Escrows are not all finished yet (a retry). */
  resume: { receiptId: string; escrows: UnitEscrow[] }[];
  /** Receipts whose Escrows are all finished: sending them again changes nothing. */
  alreadySettled: string[];
  rejected: Rejection[];
};

const bySequence = (a: UnitEscrow, b: UnitEscrow) =>
  a.source === b.source ? a.sequence - b.sequence : a.source === "prefecture" ? -1 : 1;

/**
 * Decides which Escrows settle which receipts. Pure: it reads the loaded view and never writes.
 * - A receipt ID settles at most once: a repeat is `alreadySettled`, or `resume` when unfinished.
 * - A receipt takes as many whole units as its amount, all or nothing, prefecture units first.
 * - Escrows not yet past FinishAfter, or near/past CancelAfter, are not used: the ledger would
 *   refuse the Finish. Such a receipt is rejected as `exceeds-funding`; sending it again later works.
 */
export function planSettlement(args: {
  receipts: ReceiptInput[];
  view: FundingView;
  now: number;
}): SettlementPlan {
  const plan: SettlementPlan = { assignments: [], resume: [], alreadySettled: [], rejected: [] };
  const taken = new Set<string>();
  const seen = new Set<string>();

  for (const receipt of args.receipts) {
    if (seen.has(receipt.receiptId)) continue; // duplicate inside one request
    seen.add(receipt.receiptId);
    const reject = (reason: Rejection["reason"]) =>
      plan.rejected.push({ receiptId: receipt.receiptId, reason });

    const known = args.view.receipt(receipt.receiptId);
    if (known) {
      if (known.ticketId !== receipt.ticketId || known.amount !== receipt.amount) {
        reject("receipt-conflict");
        continue;
      }
      const escrows = args.view.escrowsOfReceipt(receipt.receiptId);
      const open = escrows.filter((e) => e.status !== "finished");
      if (open.length === 0) plan.alreadySettled.push(receipt.receiptId);
      else plan.resume.push({ receiptId: receipt.receiptId, escrows: open });
      continue;
    }

    const ticket = args.view.ticket(receipt.ticketId);
    if (!ticket) {
      reject("unknown-ticket");
      continue;
    }
    if (ticket.funding !== "funded") {
      reject("not-funded");
      continue;
    }
    const units = toUnits(receipt.amount);
    if (units === undefined) {
      reject("not-whole-unit");
      continue;
    }
    const available = args.view
      .escrowsOf(receipt.ticketId)
      .filter(
        (e) =>
          e.status === "locked" &&
          !taken.has(unitKey(e)) &&
          e.finishAfterUnix + FINISH_MARGIN_SECONDS <= args.now &&
          e.cancelAfterUnix > args.now + FINISH_MARGIN_SECONDS,
      )
      .sort(bySequence);
    if (available.length < units) {
      reject("exceeds-funding");
      continue;
    }
    const chosen = available.slice(0, units);
    for (const e of chosen) taken.add(unitKey(e));
    plan.assignments.push({ receipt, escrows: chosen });
  }
  return plan;
}

/** Escrows whose CancelAfter has passed and that are still open: they go back to the donors. */
export function planExpiry(escrows: UnitEscrow[], now: number): UnitEscrow[] {
  return escrows.filter(
    (e) => (e.status === "locked" || e.status === "assigned") && e.cancelAfterUnix <= now,
  );
}

const unitKey = (e: UnitEscrow) => `${e.ticketId}#${e.index}`;
