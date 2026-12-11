import type { TicketPayload } from "@todoke/shared";
import type { FundingSource } from "../funding/escrow";

/** `creating`: the EscrowCreate was signed and may have been sent, but its result is not known. */
type EscrowStatus = "creating" | "locked" | "assigned" | "finished" | "cancelled";

/** One settlement unit of a pass, locked as an XRPL Token Escrow with the shop as destination. */
export type UnitEscrow = {
  ticketId: string;
  /** Position of the unit within its pass: (ticketId, index) identifies the unit. */
  index: number;
  source: FundingSource;
  /** Donor account that locked the unit (and gets it back on cancel). */
  owner: string;
  shop: string;
  /** Sequence of the EscrowCreate = the escrow's OfferSequence. */
  sequence: number;
  createTxHash: string;
  /** While `creating`: the last ledger the EscrowCreate can still land in (it cannot after that). */
  lastLedgerSequence?: number;
  /** The shop may finish at or after this time (unix seconds). */
  finishAfterUnix: number;
  cancelAfterUnix: number;
  status: EscrowStatus;
  /** Receipt this unit was assigned to for settlement. */
  receiptId?: string;
  /** Hash of the Finish/Cancel being submitted: lets a retry resolve a lost response by lookup. */
  pendingTxHash?: string;
  finishTxHash?: string;
  cancelTxHash?: string;
};

export type FundingState = "pending" | "funded" | "failed";

export type TicketRecord = {
  payload: TicketPayload;
  funding: FundingState;
  error?: string;
  /** How many times a failed funding was started again (the first run is not counted). */
  fundingAttempts?: number;
};

export type SettledReceipt = {
  receiptId: string;
  ticketId: string;
  amount: string;
  /** Set when the last settlement attempt failed (a retry with the same receipt resumes it). */
  error?: string;
};

export type FundingSnapshot = {
  tickets: TicketRecord[];
  escrows: UnitEscrow[];
  receipts: SettledReceipt[];
  issued: string[];
};

export type AssignResult = "ok" | "receipt-exists" | "conflict";

/** Seconds one worker holds the right to send the Finish/Cancel of a unit. */
export const EXECUTION_LEASE_SECONDS = 60;

/**
 * Funding and settlement state. Every method that decides something is ONE atomic step, so
 * concurrent callers (several Lambda invocations) cannot both win: the memory version runs it
 * without an `await` inside, DynamoDB uses conditional writes and transactions.
 * Everything it returns is a copy: changes go back only through the methods below.
 */
export interface FundingStore {
  /**
   * Records a new pass. With `oncePerZone` it fails (false) when a funded pass already exists for
   * the same run and zone: without household proofs the zone is all we know about the requester.
   */
  registerTicket(payload: TicketPayload, options?: { oncePerZone?: boolean }): Promise<boolean>;
  ticket(ticketId: string): Promise<TicketRecord | undefined>;
  allTickets(): Promise<TicketRecord[]>;
  setFunding(ticketId: string, funding: FundingState, error?: string): Promise<void>;
  /**
   * `failed` → `pending`, counting one more attempt, ONE atomic step: of several workers only one
   * wins and runs the funding again. False when the pass is not `failed` or already had
   * `maxAttempts` retries.
   */
  reopenFunding(ticketId: string, maxAttempts: number): Promise<boolean>;

  /**
   * Records a unit, once per ticket and index. True when THIS call recorded it, false when it was
   * already there: of several workers creating the same unit, only the first may send its
   * EscrowCreate. A `creating` unit is written BEFORE sending.
   */
  addEscrow(escrow: UnitEscrow): Promise<boolean>;
  /** `creating` → `locked`. False when the unit is not `creating`. */
  markLocked(escrow: { ticketId: string; index: number }): Promise<boolean>;
  /** Removes a `creating` unit whose EscrowCreate is proven never to land. False if not `creating`. */
  discardCreating(escrow: { ticketId: string; index: number }): Promise<boolean>;
  /** Units still `creating`: someone must resolve them against the ledger. */
  creatingEscrows(): Promise<UnitEscrow[]>;
  escrowsOf(ticketId: string): Promise<UnitEscrow[]>;
  allEscrows(): Promise<UnitEscrow[]>;
  /** Open (locked or assigned) units whose CancelAfter has passed: they go back to the donors. */
  dueEscrows(now: number): Promise<UnitEscrow[]>;

  receipt(receiptId: string): Promise<SettledReceipt | undefined>;
  escrowsOfReceipt(receiptId: string): Promise<UnitEscrow[]>;
  setReceiptError(receiptId: string, error: string | undefined): Promise<void>;

  /**
   * Saves the receipt and assigns all `escrows` to it, or does nothing:
   * - "receipt-exists": the receipt ID was already saved (a repeat or a concurrent request);
   * - "conflict": one of the units is no longer `locked` (another receipt took it).
   */
  assignReceipt(receipt: SettledReceipt, escrows: UnitEscrow[]): Promise<AssignResult>;

  /**
   * Takes the right to send this unit's Finish/Cancel for `EXECUTION_LEASE_SECONDS`. False when
   * the unit is closed or another worker holds a live lease. The ledger stays the final judge.
   */
  acquireExecution(escrow: UnitEscrow): Promise<boolean>;
  /** Gives the right back after a failed attempt, so a retry need not wait for the lease to run out. */
  releaseExecution(escrow: UnitEscrow): Promise<void>;
  /** Records the signed hash BEFORE submission, so a lost response can be resolved by lookup. */
  recordPending(escrow: UnitEscrow, txHash: string): Promise<void>;
  /** Closes a unit (finished or cancelled). False when it was already closed. */
  closeEscrow(
    escrow: UnitEscrow,
    status: "finished" | "cancelled",
    txHash: string,
  ): Promise<boolean>;
}

/** What the state file saves: only the memory store can be dumped and reloaded. */
export type SnapshotableStore = {
  snapshot(): FundingSnapshot;
  restore(snapshot: FundingSnapshot): void;
};

const copy = <T>(value: T): T => structuredClone(value);

/** In-memory store: local development, tests, and the single-process demo server. */
export class MemoryFundingStore implements FundingStore, SnapshotableStore {
  private readonly tickets = new Map<string, TicketRecord>();
  private readonly escrows = new Map<string, UnitEscrow[]>();
  private readonly receipts = new Map<string, SettledReceipt>();
  private readonly issued = new Set<string>();
  private readonly leases = new Map<string, number>();

  constructor(private readonly now: () => number = () => Math.floor(Date.now() / 1000)) {}

  /** Everything needed to rebuild the store after a restart (plain JSON, no secrets). */
  snapshot(): FundingSnapshot {
    return {
      tickets: copy([...this.tickets.values()]),
      escrows: copy([...this.escrows.values()].flat()),
      receipts: copy([...this.receipts.values()]),
      issued: [...this.issued],
    };
  }

  /**
   * Replaces the content with a snapshot. A pass whose funding was still running when the server
   * stopped is marked failed: its Escrows that were created stay recorded, so they come back to
   * the donors after the deadline like any unused unit.
   */
  restore(snapshot: FundingSnapshot): void {
    this.tickets.clear();
    this.escrows.clear();
    this.receipts.clear();
    this.issued.clear();
    this.leases.clear();
    for (const t of snapshot.tickets) {
      const interrupted = t.funding === "pending";
      this.tickets.set(t.payload.ticketId, {
        ...copy(t),
        funding: interrupted ? "failed" : t.funding,
        error: interrupted ? "interrupted by a server restart" : t.error,
      });
      this.escrows.set(t.payload.ticketId, []);
    }
    for (const e of snapshot.escrows) this.escrows.get(e.ticketId)?.push(copy(e));
    for (const r of snapshot.receipts) this.receipts.set(r.receiptId, copy(r));
    for (const key of snapshot.issued) this.issued.add(key);
  }

  async registerTicket(
    payload: TicketPayload,
    options: { oncePerZone?: boolean } = {},
  ): Promise<boolean> {
    const key = `${payload.runId}:${payload.zoneId}`;
    if (options.oncePerZone && this.issued.has(key)) return false;
    this.issued.add(key);
    this.tickets.set(payload.ticketId, { payload: copy(payload), funding: "pending" });
    this.escrows.set(payload.ticketId, []);
    return true;
  }

  async ticket(ticketId: string): Promise<TicketRecord | undefined> {
    const t = this.tickets.get(ticketId);
    return t && copy(t);
  }

  async allTickets(): Promise<TicketRecord[]> {
    return copy([...this.tickets.values()]);
  }

  async setFunding(ticketId: string, funding: FundingState, error?: string): Promise<void> {
    const t = this.tickets.get(ticketId);
    if (t) {
      t.funding = funding;
      t.error = error;
    }
  }

  async reopenFunding(ticketId: string, maxAttempts: number): Promise<boolean> {
    const t = this.tickets.get(ticketId);
    if (t?.funding !== "failed" || (t.fundingAttempts ?? 0) >= maxAttempts) return false;
    t.funding = "pending";
    t.error = undefined;
    t.fundingAttempts = (t.fundingAttempts ?? 0) + 1;
    return true;
  }

  async addEscrow(escrow: UnitEscrow): Promise<boolean> {
    const list = this.escrows.get(escrow.ticketId);
    if (!list || list.some((e) => e.index === escrow.index)) return false;
    list.push(copy(escrow));
    return true;
  }

  async markLocked(escrow: { ticketId: string; index: number }): Promise<boolean> {
    const unit = this.find(escrow);
    if (unit?.status !== "creating") return false;
    unit.status = "locked";
    unit.lastLedgerSequence = undefined;
    return true;
  }

  async discardCreating(escrow: { ticketId: string; index: number }): Promise<boolean> {
    const list = this.escrows.get(escrow.ticketId);
    const at = list?.findIndex((u) => u.index === escrow.index && u.status === "creating") ?? -1;
    if (!list || at < 0) return false;
    list.splice(at, 1);
    return true;
  }

  async creatingEscrows(): Promise<UnitEscrow[]> {
    return copy([...this.escrows.values()].flat().filter((e) => e.status === "creating"));
  }

  async escrowsOf(ticketId: string): Promise<UnitEscrow[]> {
    return copy(this.escrows.get(ticketId) ?? []);
  }

  async allEscrows(): Promise<UnitEscrow[]> {
    return copy([...this.escrows.values()].flat());
  }

  async dueEscrows(now: number): Promise<UnitEscrow[]> {
    return copy(
      [...this.escrows.values()]
        .flat()
        .filter(
          (e) => (e.status === "locked" || e.status === "assigned") && e.cancelAfterUnix <= now,
        ),
    );
  }

  async receipt(receiptId: string): Promise<SettledReceipt | undefined> {
    const r = this.receipts.get(receiptId);
    return r && copy(r);
  }

  async escrowsOfReceipt(receiptId: string): Promise<UnitEscrow[]> {
    return copy([...this.escrows.values()].flat().filter((e) => e.receiptId === receiptId));
  }

  async setReceiptError(receiptId: string, error: string | undefined): Promise<void> {
    const r = this.receipts.get(receiptId);
    if (r) r.error = error;
  }

  async assignReceipt(receipt: SettledReceipt, escrows: UnitEscrow[]): Promise<AssignResult> {
    if (this.receipts.has(receipt.receiptId)) return "receipt-exists";
    const units = escrows.map((e) => this.find(e));
    if (units.some((u) => u?.status !== "locked")) return "conflict";
    this.receipts.set(receipt.receiptId, copy(receipt));
    for (const u of units) {
      if (u) {
        u.status = "assigned";
        u.receiptId = receipt.receiptId;
      }
    }
    return "ok";
  }

  async acquireExecution(escrow: UnitEscrow): Promise<boolean> {
    const unit = this.find(escrow);
    if (!unit || (unit.status !== "locked" && unit.status !== "assigned")) return false;
    const key = leaseKey(escrow);
    if ((this.leases.get(key) ?? 0) >= this.now()) return false;
    this.leases.set(key, this.now() + EXECUTION_LEASE_SECONDS);
    return true;
  }

  async releaseExecution(escrow: UnitEscrow): Promise<void> {
    this.leases.delete(leaseKey(escrow));
  }

  async recordPending(escrow: UnitEscrow, txHash: string): Promise<void> {
    const unit = this.find(escrow);
    if (unit) unit.pendingTxHash = txHash;
  }

  async closeEscrow(
    escrow: UnitEscrow,
    status: "finished" | "cancelled",
    txHash: string,
  ): Promise<boolean> {
    const unit = this.find(escrow);
    if (!unit || (unit.status !== "locked" && unit.status !== "assigned")) return false;
    unit.status = status;
    if (status === "finished") unit.finishTxHash = txHash;
    else unit.cancelTxHash = txHash;
    unit.pendingTxHash = undefined;
    this.leases.delete(leaseKey(escrow));
    return true;
  }

  private find(e: { ticketId: string; index: number }): UnitEscrow | undefined {
    return this.escrows.get(e.ticketId)?.find((u) => u.index === e.index);
  }
}

const leaseKey = (e: { ticketId: string; index: number }) => `${e.ticketId}#${e.index}`;
