import type { TicketPayload } from "@todoke/shared";
import { SETTLEMENT_UNIT } from "@todoke/shared";
import { toMicro } from "./amount";

const UNIT_MICRO = toMicro(String(SETTLEMENT_UNIT));

const TICKETS = "tickets";
const RECEIPTS = "receipts";

/** Remaining balance of one pass at this register. Created on the pass's first acceptance. */
type TicketBalance = { ticketId: string; remainingMicro: bigint; payload: TicketPayload };

/** One accepted purchase. `receiptId` is chosen by the register, so a retry reuses it. */
export type Receipt = {
  receiptId: string;
  ticketId: string;
  amountMicro: bigint;
  balanceAfterMicro: bigint;
  /** Unix seconds. */
  acceptedAt: number;
  /** The signed pass this purchase was made with: the settlement site needs it as proof. */
  token: string;
  /** Unix seconds when the settlement site reported this receipt fully settled on the ledger. */
  settledAt?: number;
};

export type AcceptResult =
  | { ok: true; receipt: Receipt; duplicate: boolean }
  | {
      ok: false;
      reason: "insufficient-balance" | "receipt-conflict" | "invalid-amount" | "not-whole-unit";
    };

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
  });
}

/**
 * Offline ledger of the shop's register (one shop, one register).
 * Accepting a purchase subtracts the balance and stores the receipt in ONE IndexedDB
 * transaction, so a crash or a reload can never leave one without the other.
 * The pass's signature, shop and expiry must be verified before calling `accept`.
 */
export class RegisterStore {
  private constructor(private readonly db: IDBDatabase) {}

  static open(name = "todoke-register", factory: IDBFactory = indexedDB): Promise<RegisterStore> {
    return new Promise((resolve, reject) => {
      const req = factory.open(name, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(TICKETS, { keyPath: "ticketId" });
        const receipts = req.result.createObjectStore(RECEIPTS, { keyPath: "receiptId" });
        receipts.createIndex("byTicket", "ticketId");
      };
      req.onsuccess = () => resolve(new RegisterStore(req.result));
      req.onerror = () => reject(req.error);
    });
  }

  close(): void {
    this.db.close();
  }

  /**
   * Accepts a purchase of `amount` (decimal string) against a verified pass.
   * - Insufficient balance: rejected, nothing is written.
   * - Same `receiptId` again (a retry): returns the stored receipt, balance unchanged.
   * - Same `receiptId` with a different pass or amount: rejected as a conflict.
   */
  async accept(
    payload: TicketPayload,
    args: { receiptId: string; amount: string; now: number; token: string },
  ): Promise<AcceptResult> {
    let amountMicro: bigint;
    try {
      amountMicro = toMicro(args.amount);
    } catch {
      return { ok: false, reason: "invalid-amount" };
    }
    if (amountMicro <= 0n) return { ok: false, reason: "invalid-amount" };
    // Each unit is backed by one Escrow that settles as a whole, so no fractions of a unit.
    if (amountMicro % UNIT_MICRO !== 0n) return { ok: false, reason: "not-whole-unit" };

    // Only IndexedDB requests are awaited inside the transaction, so it stays active.
    const tx = this.db.transaction([TICKETS, RECEIPTS], "readwrite");
    const tickets = tx.objectStore(TICKETS);
    const receipts = tx.objectStore(RECEIPTS);
    const committed = done(tx);
    try {
      const existing = (await request(receipts.get(args.receiptId))) as Receipt | undefined;
      if (existing) {
        const same = existing.ticketId === payload.ticketId && existing.amountMicro === amountMicro;
        await committed;
        return same
          ? { ok: true, receipt: existing, duplicate: true }
          : { ok: false, reason: "receipt-conflict" };
      }

      const stored = (await request(tickets.get(payload.ticketId))) as TicketBalance | undefined;
      const remaining = stored?.remainingMicro ?? toMicro(payload.amount);
      if (remaining < amountMicro) {
        await committed;
        return { ok: false, reason: "insufficient-balance" };
      }

      const balanceAfterMicro = remaining - amountMicro;
      const receipt: Receipt = {
        receiptId: args.receiptId,
        ticketId: payload.ticketId,
        amountMicro,
        balanceAfterMicro,
        acceptedAt: args.now,
        token: args.token,
      };
      tickets.put({
        ticketId: payload.ticketId,
        remainingMicro: balanceAfterMicro,
        payload,
      } satisfies TicketBalance);
      receipts.add(receipt);
      await committed;
      return { ok: true, receipt, duplicate: false };
    } catch (e) {
      try {
        tx.abort();
      } catch {
        // already finished
      }
      await committed.catch(() => undefined);
      throw e;
    }
  }

  /** Remaining balance in micro units, or the pass's face value if it was never used. */
  async remaining(payload: TicketPayload): Promise<bigint> {
    const tx = this.db.transaction(TICKETS, "readonly");
    const stored = (await request(tx.objectStore(TICKETS).get(payload.ticketId))) as
      | TicketBalance
      | undefined;
    return stored?.remainingMicro ?? toMicro(payload.amount);
  }

  /** Receipts the settlement site has not yet confirmed as settled, oldest first. */
  async unsettled(): Promise<Receipt[]> {
    return (await this.receipts()).filter((r) => r.settledAt === undefined);
  }

  /** Marks receipts as settled, all in one transaction. Unknown IDs are ignored. */
  async markSettled(receiptIds: string[], now: number): Promise<void> {
    if (receiptIds.length === 0) return;
    const tx = this.db.transaction(RECEIPTS, "readwrite");
    const store = tx.objectStore(RECEIPTS);
    const committed = done(tx);
    for (const id of receiptIds) {
      const receipt = (await request(store.get(id))) as Receipt | undefined;
      if (receipt && receipt.settledAt === undefined) store.put({ ...receipt, settledAt: now });
    }
    await committed;
  }

  /** All accepted purchases, oldest first (for the settlement step). */
  async receipts(): Promise<Receipt[]> {
    const tx = this.db.transaction(RECEIPTS, "readonly");
    const all = (await request(tx.objectStore(RECEIPTS).getAll())) as Receipt[];
    return all.sort((a, b) => a.acceptedAt - b.acceptedAt);
  }
}
