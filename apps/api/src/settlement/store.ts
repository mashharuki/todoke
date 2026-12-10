import type { TicketPayload } from "@todoke/shared";
import type { FundingSource } from "../funding/escrow";

type EscrowStatus = "locked" | "assigned" | "finished" | "cancelled";

/** One settlement unit of a pass, locked as an XRPL Token Escrow with the shop as destination. */
export type UnitEscrow = {
  ticketId: string;
  source: FundingSource;
  /** Donor account that locked the unit (and gets it back on cancel). */
  owner: string;
  shop: string;
  /** Sequence of the EscrowCreate = the escrow's OfferSequence. */
  sequence: number;
  createTxHash: string;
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

type TicketRecord = { payload: TicketPayload; funding: FundingState; error?: string };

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

/** In-memory funding and settlement state. Replaced by Aurora once the AWS backend exists. */
export class FundingStore {
  private readonly tickets = new Map<string, TicketRecord>();
  private readonly escrows = new Map<string, UnitEscrow[]>();
  private readonly receipts = new Map<string, SettledReceipt>();
  private readonly issued = new Set<string>();

  /** Everything needed to rebuild the store after a restart (plain JSON, no secrets). */
  snapshot(): FundingSnapshot {
    return {
      tickets: [...this.tickets.values()],
      escrows: this.allEscrows(),
      receipts: [...this.receipts.values()],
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
    for (const t of snapshot.tickets) {
      const interrupted = t.funding === "pending";
      this.tickets.set(t.payload.ticketId, {
        ...t,
        funding: interrupted ? "failed" : t.funding,
        error: interrupted ? "interrupted by a server restart" : t.error,
      });
      this.escrows.set(t.payload.ticketId, []);
    }
    for (const e of snapshot.escrows) this.escrows.get(e.ticketId)?.push({ ...e });
    for (const r of snapshot.receipts) this.receipts.set(r.receiptId, { ...r });
    for (const key of snapshot.issued) this.issued.add(key);
  }

  /** True when a pass for this run and zone was already registered (one funded pass per zone). */
  hasIssued(runId: string, zoneId: string): boolean {
    return this.issued.has(`${runId}:${zoneId}`);
  }

  registerTicket(payload: TicketPayload): void {
    this.issued.add(`${payload.runId}:${payload.zoneId}`);
    this.tickets.set(payload.ticketId, { payload, funding: "pending" });
    this.escrows.set(payload.ticketId, []);
  }

  allTickets(): TicketRecord[] {
    return [...this.tickets.values()];
  }

  ticket(ticketId: string): TicketRecord | undefined {
    return this.tickets.get(ticketId);
  }

  setFunding(ticketId: string, funding: FundingState, error?: string): void {
    const t = this.tickets.get(ticketId);
    if (t) {
      t.funding = funding;
      t.error = error;
    }
  }

  addEscrow(escrow: UnitEscrow): void {
    this.escrows.get(escrow.ticketId)?.push(escrow);
  }

  escrowsOf(ticketId: string): UnitEscrow[] {
    return this.escrows.get(ticketId) ?? [];
  }

  allEscrows(): UnitEscrow[] {
    return [...this.escrows.values()].flat();
  }

  receipt(receiptId: string): SettledReceipt | undefined {
    return this.receipts.get(receiptId);
  }

  saveReceipt(receipt: SettledReceipt): void {
    this.receipts.set(receipt.receiptId, receipt);
  }

  escrowsOfReceipt(receiptId: string): UnitEscrow[] {
    return this.allEscrows().filter((e) => e.receiptId === receiptId);
  }
}
