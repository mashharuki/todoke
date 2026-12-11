import type { CreateAttempt, CreateOutcome, EscrowLedger } from "../../src/settlement/ledger";

const OWNERS = { prefecture: "rPrefecture", ngo: "rNgo" };

/** In-memory ledger. Records every call; can be told to fail the next operations. */
export class FakeLedger implements EscrowLedger {
  seq = { prefecture: 100, ngo: 500 };
  finished: number[] = [];
  cancelled: number[] = [];
  failFinishTimes = 0;
  failCreateAt: number | undefined;
  created = 0;

  /** Every EscrowCreate that was sent, whether or not the caller saw the result. */
  sent: string[] = [];
  /** What `resolveCreate` answers for a hash (default: applied if it was sent, else failed). */
  outcomes = new Map<string, CreateOutcome>();
  /** Lose the response of the Nth send (0-based), as a crashed worker would. */
  loseResponseAt: number | undefined;

  async create(
    plan: Parameters<EscrowLedger["create"]>[0],
    onSubmitted: (attempt: CreateAttempt) => void | Promise<void>,
  ) {
    if (this.failCreateAt === this.created) throw new Error("tecUNFUNDED");
    const sequence = this.seq[plan.source]++;
    const txHash = `CREATE-${plan.source}-${sequence}`;
    await onSubmitted({
      owner: OWNERS[plan.source],
      sequence,
      txHash,
      lastLedgerSequence: 1_000 + sequence,
    });
    if (this.loseResponseAt === this.sent.length) {
      this.loseResponseAt = undefined;
      if (this.outcomes.get(txHash) !== "failed") this.sent.push(txHash);
      throw new Error("worker died before it saw the result");
    }
    this.sent.push(txHash);
    this.created++;
    return { owner: OWNERS[plan.source], sequence, txHash };
  }

  async resolveCreate(attempt: { txHash: string }): Promise<CreateOutcome> {
    return (
      this.outcomes.get(attempt.txHash) ??
      (this.sent.includes(attempt.txHash) ? "applied" : "failed")
    );
  }

  async finish(ref: { sequence: number }, onSubmitted: (h: string) => void | Promise<void>) {
    await onSubmitted(`FIN-${ref.sequence}`);
    await new Promise((resolve) => setImmediate(resolve)); // let other requests interleave
    if (this.failFinishTimes > 0) {
      this.failFinishTimes--;
      throw new Error("network down");
    }
    this.finished.push(ref.sequence);
    return { txHash: `FIN-${ref.sequence}` };
  }

  async cancel(ref: { sequence: number }, onSubmitted: (h: string) => void | Promise<void>) {
    await onSubmitted(`CAN-${ref.sequence}`);
    await new Promise((resolve) => setImmediate(resolve));
    this.cancelled.push(ref.sequence);
    return { txHash: `CAN-${ref.sequence}` };
  }
}
