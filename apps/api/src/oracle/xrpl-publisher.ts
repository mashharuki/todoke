import type { ZoneId } from "@todoke/shared";
import { Client, ECDSA, type OracleSet, Wallet } from "xrpl";
import type { OraclePublisher, PublishInput, PublishResult } from "./publisher";
import { currencyCodeToZone, zoneToCurrencyCode } from "./zone-code";

const PROVIDER = "todoke-demo";
const ASSET_CLASS = "zone-score";
/** Score quote asset used for every pair (see docs: spike 06 convention). */
const QUOTE_ASSET = "SCR";

/** Fixed decimal places of the published score: value = AssetPrice × 10^(-SCALE). */
const SCALE = 1;

/**
 * One pair per zone. `Scale` must be >= 1: xrpl.js requires `Scale` whenever `AssetPrice` is present,
 * while rippled rejects an explicit default (`Scale: 0`). The priority is therefore published as
 * `priority × 10` with `Scale: 1`. `AssetPrice` is a UInt64, written as a hex string.
 */
export function buildPriceDataSeries(
  priorities: { zoneId: ZoneId; priority: number }[],
): OracleSet["PriceDataSeries"] {
  return priorities.map((p) => ({
    PriceData: {
      BaseAsset: zoneToCurrencyCode(p.zoneId),
      QuoteAsset: QUOTE_ASSET,
      AssetPrice: (p.priority * 10 ** SCALE).toString(16),
      Scale: SCALE,
    },
  }));
}

/** Inverse of the encoding above, for values read back from the ledger. */
export function decodeScore(assetPriceHex: string, scale: number | undefined): number {
  return Number.parseInt(assetPriceHex, 16) / 10 ** (scale ?? 0);
}

const toHex = (s: string) => Buffer.from(s, "utf8").toString("hex").toUpperCase();

/** Publishes `OracleSet` to XRPL **Testnet** only. */
export class XrplOraclePublisher implements OraclePublisher {
  private readonly wallet: Wallet;

  constructor(
    seed: string,
    private readonly url: string,
  ) {
    if (!/altnet|testnet/.test(url)) {
      throw new Error("XrplOraclePublisher refuses non-Testnet endpoints");
    }
    // xrpl.js does not infer the algorithm: "sEd..." is ed25519, otherwise secp256k1.
    this.wallet = Wallet.fromSeed(seed, {
      algorithm: seed.startsWith("sEd") ? ECDSA.ed25519 : ECDSA.secp256k1,
    });
  }

  get account(): string {
    return this.wallet.classicAddress;
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    if (input.priorities.length === 0) throw new Error("nothing to publish");

    const client = new Client(this.url);
    await client.connect();
    try {
      const lastUpdateTime = Math.floor(Date.now() / 1000);
      const tx: OracleSet = {
        TransactionType: "OracleSet",
        Account: this.wallet.classicAddress,
        OracleDocumentID: input.documentId,
        Provider: toHex(PROVIDER),
        AssetClass: toHex(ASSET_CLASS),
        LastUpdateTime: lastUpdateTime,
        PriceDataSeries: buildPriceDataSeries(input.priorities),
      };

      // autofill sets Fee, Sequence and LastLedgerSequence (bounded validity window).
      const prepared = await client.autofill(tx);
      const signed = this.wallet.sign(prepared);
      // Persist the hash BEFORE submitting so a lost response can be resolved by querying it.
      await input.onSubmitted({
        account: this.wallet.classicAddress,
        documentId: input.documentId,
        txHash: signed.hash,
        lastUpdateTime,
      });

      const result = await client.submitAndWait(signed.tx_blob);
      const meta = result.result.meta;
      const code = typeof meta === "object" ? meta.TransactionResult : undefined;
      if (!result.result.validated || code !== "tesSUCCESS") {
        throw new Error(
          `OracleSet not successful: validated=${result.result.validated} result=${code}`,
        );
      }
      const ledgerIndex = result.result.ledger_index;
      if (ledgerIndex === undefined) throw new Error("validated transaction has no ledger_index");

      // Read back from the SAME validated ledger that contains the transaction.
      const entry = await client.request({
        command: "ledger_entry",
        oracle: { account: this.wallet.classicAddress, oracle_document_id: input.documentId },
        ledger_index: ledgerIndex,
      });
      const series =
        (
          entry.result.node as
            | { PriceDataSeries?: { PriceData: Record<string, string | number> }[] }
            | undefined
        )?.PriceDataSeries ?? [];
      const readBack = series.flatMap(({ PriceData }) => {
        const zoneId: ZoneId | undefined = currencyCodeToZone(String(PriceData.BaseAsset));
        if (!zoneId || PriceData.AssetPrice === undefined) return [];
        return [
          {
            zoneId,
            priority: decodeScore(
              String(PriceData.AssetPrice),
              PriceData.Scale === undefined ? undefined : Number(PriceData.Scale),
            ),
          },
        ];
      });

      // Never trust the write blindly: the ledger must hold exactly what we sent.
      for (const p of input.priorities) {
        if (readBack.find((r) => r.zoneId === p.zoneId)?.priority !== p.priority) {
          throw new Error(`read-back mismatch for ${p.zoneId}`);
        }
      }
      return { ledgerIndex, readBack };
    } finally {
      await client.disconnect();
    }
  }
}
