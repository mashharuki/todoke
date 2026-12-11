import { randomUUID } from "node:crypto";

/** How long a reservation holds a household while its pass is being issued. */
export const RESERVATION_LEASE_SECONDS = 120;

export type Reservation = { ok: true; claimId: string } | { ok: false };

/**
 * The nullifiers already used: one per household per run.
 *
 * `reserve` is the atomic step (the memory version needs no `await` inside it; DynamoDB uses a
 * conditional write). A reservation is held for a short lease, so a request that dies before it
 * confirms or releases cannot lock the household out for good. A confirmed claim is permanent.
 */
export interface NullifierStore {
  reserve(nullifier: string): Promise<Reservation>;
  /** Makes the reservation permanent. Ignored unless `claimId` still owns the reservation. */
  confirm(nullifier: string, claimId: string): Promise<void>;
  /** Gives a reservation back. Ignored unless `claimId` owns it and it is not confirmed. */
  release(nullifier: string, claimId: string): Promise<void>;
}

/** What the state file saves: only the memory store can be dumped and reloaded. */
export interface SnapshotableNullifiers extends NullifierStore {
  /** Confirmed nullifiers. */
  confirmedList(): Promise<string[]>;
  /** Replaces the content with confirmed nullifiers (after a restart). */
  restore(confirmed: string[]): Promise<void>;
}

type Entry = { claimId: string; confirmed: boolean; leaseUntil: number };

export class MemoryNullifierStore implements SnapshotableNullifiers {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly now: () => number = () => Math.floor(Date.now() / 1000)) {}

  async reserve(nullifier: string): Promise<Reservation> {
    const current = this.entries.get(nullifier);
    if (current && (current.confirmed || current.leaseUntil >= this.now())) return { ok: false };
    const claimId = randomUUID();
    this.entries.set(nullifier, {
      claimId,
      confirmed: false,
      leaseUntil: this.now() + RESERVATION_LEASE_SECONDS,
    });
    return { ok: true, claimId };
  }

  async confirm(nullifier: string, claimId: string): Promise<void> {
    const current = this.entries.get(nullifier);
    if (current?.claimId === claimId) current.confirmed = true;
  }

  async release(nullifier: string, claimId: string): Promise<void> {
    const current = this.entries.get(nullifier);
    if (current?.claimId === claimId && !current.confirmed) this.entries.delete(nullifier);
  }

  async confirmedList(): Promise<string[]> {
    return [...this.entries].filter(([, e]) => e.confirmed).map(([n]) => n);
  }

  async restore(confirmed: string[]): Promise<void> {
    this.entries.clear();
    for (const n of confirmed) {
      this.entries.set(n, { claimId: "restored", confirmed: true, leaseUntil: 0 });
    }
  }
}
