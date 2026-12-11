import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { createBedrockExtractor, type OutageExtractor } from "./extraction/bedrock-extractor";
import { XrplOraclePublisher } from "./oracle/xrpl-publisher";
import { XrplEscrowLedger } from "./settlement/ledger";

/** The pieces built from environment variables, shared by the local server and the Lambdas. */
type Env = Record<string, string | undefined>;

const wssUrl = (env: Env) => env.XRPL_TESTNET_WSS_URL ?? "wss://s.altnet.rippletest.net:51233";

/** Without a seed the API still runs; runs stop after scoring (Oracle stages stay pending). */
export function createPublisher(env: Env): XrplOraclePublisher | undefined {
  const seed = env.XRPL_ORACLE_SEED;
  return seed ? new XrplOraclePublisher(seed, wssUrl(env)) : undefined;
}

/** Without a model ID the API uses the fixed outage values instead of AI extraction. */
export function createExtractor(env: Env): OutageExtractor | undefined {
  const modelId = env.BEDROCK_MODEL_ID;
  return modelId
    ? createBedrockExtractor({
        client: new BedrockRuntimeClient({ region: env.AWS_REGION ?? "ap-northeast-1" }),
        modelId,
      })
    : undefined;
}

/**
 * Escrow funding and settlement need three Testnet wallets: the two donors and a settler that
 * pays the fees of Finish/Cancel (falls back to XRPL_SHOP_SEED, which the smoke test also uses).
 */
export function createLedger(
  env: Env,
): { ledger: XrplEscrowLedger; graceSeconds?: number } | undefined {
  const prefecture = env.XRPL_PREFECTURE_SEED;
  const ngo = env.XRPL_NGO_SEED;
  const settler = env.XRPL_SETTLER_SEED || env.XRPL_SHOP_SEED;
  if (!prefecture || !ngo || !settler) return undefined;
  return {
    ledger: new XrplEscrowLedger({ prefecture, ngo, settler }, wssUrl(env)),
    graceSeconds: env.SETTLEMENT_GRACE_SECONDS ? Number(env.SETTLEMENT_GRACE_SECONDS) : undefined,
  };
}

/** Comma-separated browser origins, e.g. the deployed web app. Undefined = the local default. */
export const parseCorsOrigins = (env: Env): string[] | undefined =>
  env.CORS_ORIGINS?.split(",")
    .map((o) => o.trim())
    .filter(Boolean);
