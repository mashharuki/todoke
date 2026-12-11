import { Client, ECDSA, type SubmittableTransaction, Wallet } from "xrpl";
import {
  buildEscrowCancel,
  buildEscrowCreate,
  buildEscrowFinish,
  type EscrowPlan,
  type FundingSource,
} from "../funding/escrow";

/** Called with the signed hash and awaited BEFORE the transaction is sent. */
export type OnSubmitted = (txHash: string) => void | Promise<void>;

export type EscrowRef = { owner: string; sequence: number; pendingTxHash?: string };

/** A signed EscrowCreate that is about to be sent. */
export type CreateAttempt = {
  owner: string;
  sequence: number;
  txHash: string;
  /** After this ledger the transaction can no longer be applied. */
  lastLedgerSequence: number;
};

/** What the ledger says about an earlier EscrowCreate. `pending`: it may still land. */
export type CreateOutcome = "applied" | "failed" | "pending";

/** The ledger operations settlement needs. A fake implements this in tests. */
export interface EscrowLedger {
  /**
   * Locks one unit for `plan.shop`. The donor is chosen by `plan.source`. `onSubmitted` is awaited
   * BEFORE the transaction is sent, so a crash after sending can be resolved with `resolveCreate`.
   */
  create(
    plan: Omit<EscrowPlan, "donor">,
    onSubmitted: (attempt: CreateAttempt) => void | Promise<void>,
  ): Promise<{ owner: string; sequence: number; txHash: string }>;
  /** Looks an earlier EscrowCreate up. `failed` only when it can never land. */
  resolveCreate(attempt: { txHash: string; lastLedgerSequence: number }): Promise<CreateOutcome>;
  /** `onSubmitted` receives the signed hash BEFORE submission, so a lost response can be resolved. */
  finish(ref: EscrowRef, onSubmitted: OnSubmitted): Promise<{ txHash: string }>;
  cancel(ref: EscrowRef, onSubmitted: OnSubmitted): Promise<{ txHash: string }>;
}

const walletFromSeed = (seed: string): Wallet =>
  Wallet.fromSeed(seed, { algorithm: seed.startsWith("sEd") ? ECDSA.ed25519 : ECDSA.secp256k1 });

function resultCode(meta: unknown): string | undefined {
  return typeof meta === "object" && meta !== null
    ? (meta as { TransactionResult?: string }).TransactionResult
    : undefined;
}

/** XRPL **Testnet** only. Donors sign EscrowCreate; the settler pays the fees of Finish/Cancel. */
export class XrplEscrowLedger implements EscrowLedger {
  private readonly donors: Record<FundingSource, Wallet>;
  private readonly settler: Wallet;

  constructor(
    seeds: { prefecture: string; ngo: string; settler: string },
    private readonly url: string,
  ) {
    if (!/altnet|testnet/.test(url))
      throw new Error("XrplEscrowLedger refuses non-Testnet endpoints");
    this.donors = { prefecture: walletFromSeed(seeds.prefecture), ngo: walletFromSeed(seeds.ngo) };
    this.settler = walletFromSeed(seeds.settler);
  }

  private async withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
    const client = new Client(this.url);
    await client.connect();
    try {
      return await fn(client);
    } finally {
      await client.disconnect();
    }
  }

  private async submit(
    client: Client,
    tx: SubmittableTransaction,
    wallet: Wallet,
    label: string,
    onSubmitted?: OnSubmitted,
    onCreate?: (attempt: CreateAttempt) => void | Promise<void>,
  ): Promise<{ txHash: string; sequence: number }> {
    const prepared = await client.autofill(tx);
    const signed = wallet.sign(prepared);
    await onSubmitted?.(signed.hash);
    await onCreate?.({
      owner: wallet.classicAddress,
      sequence: prepared.Sequence as number,
      txHash: signed.hash,
      lastLedgerSequence: prepared.LastLedgerSequence as number,
    });
    const res = await client.submitAndWait(signed.tx_blob);
    const code = resultCode(res.result.meta);
    if (!res.result.validated || code !== "tesSUCCESS") {
      throw new Error(`${label} not successful: validated=${res.result.validated} result=${code}`);
    }
    return { txHash: signed.hash, sequence: prepared.Sequence as number };
  }

  resolveCreate(attempt: { txHash: string; lastLedgerSequence: number }) {
    return this.withClient(async (client): Promise<CreateOutcome> => {
      try {
        const res = await client.request({ command: "tx", transaction: attempt.txHash });
        if (res.result.validated !== true) return "pending";
        return resultCode(res.result.meta) === "tesSUCCESS" ? "applied" : "failed";
      } catch {
        // Not found: it never landed, and it cannot any more once its last ledger is validated.
        const validated = await client.getLedgerIndex();
        return validated > attempt.lastLedgerSequence ? "failed" : "pending";
      }
    });
  }

  /** Resolves a previous attempt whose response was lost. */
  private async alreadyApplied(client: Client, txHash: string | undefined): Promise<boolean> {
    if (!txHash) return false;
    try {
      const res = await client.request({ command: "tx", transaction: txHash });
      return res.result.validated === true && resultCode(res.result.meta) === "tesSUCCESS";
    } catch {
      return false; // not found: the earlier attempt never landed
    }
  }

  create(plan: Omit<EscrowPlan, "donor">, onSubmitted: (a: CreateAttempt) => void | Promise<void>) {
    const donor = this.donors[plan.source];
    return this.withClient(async (client) => {
      const r = await this.submit(
        client,
        buildEscrowCreate({ ...plan, donor: donor.classicAddress }),
        donor,
        `EscrowCreate(${plan.source})`,
        undefined,
        onSubmitted,
      );
      return { owner: donor.classicAddress, sequence: r.sequence, txHash: r.txHash };
    });
  }

  finish(ref: EscrowRef, onSubmitted: OnSubmitted) {
    return this.close("EscrowFinish", buildEscrowFinish, ref, onSubmitted);
  }

  cancel(ref: EscrowRef, onSubmitted: OnSubmitted) {
    return this.close("EscrowCancel", buildEscrowCancel, ref, onSubmitted);
  }

  private close(
    label: string,
    build: (a: {
      submitter: string;
      owner: string;
      offerSequence: number;
    }) => SubmittableTransaction,
    ref: EscrowRef,
    onSubmitted: OnSubmitted,
  ): Promise<{ txHash: string }> {
    return this.withClient(async (client) => {
      if (await this.alreadyApplied(client, ref.pendingTxHash)) {
        return { txHash: ref.pendingTxHash as string };
      }
      const r = await this.submit(
        client,
        build({
          submitter: this.settler.classicAddress,
          owner: ref.owner,
          offerSequence: ref.sequence,
        }),
        this.settler,
        label,
        onSubmitted,
      );
      return { txHash: r.txHash };
    });
  }
}
