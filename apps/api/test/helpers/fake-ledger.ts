import type { EscrowLedger } from "../../src/settlement/ledger";

const OWNERS = { prefecture: "rPrefecture", ngo: "rNgo" };

/** In-memory ledger. Records every call; can be told to fail the next operations. */
export class FakeLedger implements EscrowLedger {
  seq = { prefecture: 100, ngo: 500 };
  finished: number[] = [];
  cancelled: number[] = [];
  failFinishTimes = 0;
  failCreateAt: number | undefined;
  created = 0;

  async create(plan: Parameters<EscrowLedger["create"]>[0]) {
    if (this.failCreateAt === this.created) throw new Error("tecUNFUNDED");
    this.created++;
    const sequence = this.seq[plan.source]++;
    return { owner: OWNERS[plan.source], sequence, txHash: `CREATE-${plan.source}-${sequence}` };
  }

  async finish(ref: { sequence: number }, onSubmitted: (h: string) => void) {
    onSubmitted(`FIN-${ref.sequence}`);
    if (this.failFinishTimes > 0) {
      this.failFinishTimes--;
      throw new Error("network down");
    }
    this.finished.push(ref.sequence);
    return { txHash: `FIN-${ref.sequence}` };
  }

  async cancel(ref: { sequence: number }, onSubmitted: (h: string) => void) {
    onSubmitted(`CAN-${ref.sequence}`);
    this.cancelled.push(ref.sequence);
    return { txHash: `CAN-${ref.sequence}` };
  }
}
