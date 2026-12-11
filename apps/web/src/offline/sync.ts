import { fromMicro } from "./amount";

/**
 * What the sync needs from the register's ledger. `RegisterStore` satisfies it; naming it here
 * keeps this file free of browser types (IndexedDB), so Node tests can use it too.
 */
export type SyncStore = {
  unsettled(): Promise<
    { receiptId: string; ticketId: string; amountMicro: bigint; token: string }[]
  >;
  markSettled(receiptIds: string[], now: number): Promise<void>;
};

export type SettleResponse = {
  accepted: string[];
  resumed: string[];
  alreadySettled: string[];
  rejected: { receiptId: string; reason: string }[];
};

/** The two server calls the sync needs (injected, so the logic is testable without a network). */
export type SettlementApi = {
  settle(
    receipts: { receiptId: string; ticketId: string; amount: string; token: string }[],
  ): Promise<SettleResponse>;
  /** Progress of one receipt on the ledger, or undefined when the server does not know it. */
  status(receiptId: string): Promise<{ units: number; finished: number } | undefined>;
};

export type SyncResult = {
  /** Receipts that were not yet settled when the sync started. */
  pending: number;
  /** Receipts the ledger now shows as fully settled (and that were marked so). */
  settled: number;
  /** Receipts the server refused, with its reason. They stay pending and are retried. */
  rejected: { receiptId: string; reason: string }[];
};

/**
 * Sends every receipt that is not yet settled and marks those the ledger shows as complete.
 *
 * Safe to run again and again (a timer, the browser coming back online): the server settles a
 * receipt ID once, resumes one that stopped half-way, and answers "already settled" otherwise.
 * "Accepted" is not "settled": paying the shop happens in the background and can fail, so a
 * receipt is marked only once the server reports every unit finished. A failed send (no network)
 * throws and changes nothing, so the next run starts from the same place.
 */
export async function syncReceipts(
  store: SyncStore,
  api: SettlementApi,
  now: number,
): Promise<SyncResult> {
  const pending = await store.unsettled();
  if (pending.length === 0) return { pending: 0, settled: 0, rejected: [] };

  const response = await api.settle(
    pending.map((r) => ({
      receiptId: r.receiptId,
      ticketId: r.ticketId,
      amount: fromMicro(r.amountMicro),
      token: r.token,
    })),
  );

  const known = new Set([...response.accepted, ...response.resumed, ...response.alreadySettled]);
  const complete: string[] = [];
  for (const receipt of pending) {
    if (!known.has(receipt.receiptId)) continue;
    const status = await api.status(receipt.receiptId);
    if (status && status.units > 0 && status.finished === status.units) {
      complete.push(receipt.receiptId);
    }
  }
  await store.markSettled(complete, now);
  return { pending: pending.length, settled: complete.length, rejected: response.rejected };
}
