import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { createBedrockExtractor } from "./extraction/bedrock-extractor";
import { XrplOraclePublisher } from "./oracle/xrpl-publisher";
import { startKeeper } from "./settlement/keeper";
import { XrplEscrowLedger } from "./settlement/ledger";
import { FundingStore } from "./settlement/store";
import { applyState, loadState, startAutosave } from "./state-file";
import { loadTicketKeys } from "./ticket/keys";
import { createEligibilityGate } from "./zk/eligibility";

const port = Number(process.env.PORT ?? 8787);
const wssUrl = process.env.XRPL_TESTNET_WSS_URL ?? "wss://s.altnet.rippletest.net:51233";
const seed = process.env.XRPL_ORACLE_SEED;

// Without a seed the API still runs; runs stop after scoring (Oracle stages stay pending).
const publisher = seed ? new XrplOraclePublisher(seed, wssUrl) : undefined;
if (publisher) console.log(`Oracle publisher enabled: account=${publisher.account}`);
else console.log("XRPL_ORACLE_SEED not set: Oracle publishing disabled");

// Without a model ID the API uses the fixed outage values instead of AI extraction.
const modelId = process.env.BEDROCK_MODEL_ID;
const extractor = modelId
  ? createBedrockExtractor({
      client: new BedrockRuntimeClient({ region: process.env.AWS_REGION ?? "ap-northeast-1" }),
      modelId,
    })
  : undefined;
console.log(
  extractor
    ? `AI extraction enabled: model=${modelId}`
    : "BEDROCK_MODEL_ID not set: AI extraction disabled",
);

// Escrow funding and settlement need three Testnet wallets: the two donors and a settler that
// pays the fees of Finish/Cancel (falls back to XRPL_SHOP_SEED, which the smoke test also uses).
const prefectureSeed = process.env.XRPL_PREFECTURE_SEED;
const ngoSeed = process.env.XRPL_NGO_SEED;
const settlerSeed = process.env.XRPL_SETTLER_SEED ?? process.env.XRPL_SHOP_SEED;
const settlement =
  prefectureSeed && ngoSeed && settlerSeed
    ? {
        store: new FundingStore(),
        ledger: new XrplEscrowLedger(
          { prefecture: prefectureSeed, ngo: ngoSeed, settler: settlerSeed },
          wssUrl,
        ),
        graceSeconds: process.env.SETTLEMENT_GRACE_SECONDS
          ? Number(process.env.SETTLEMENT_GRACE_SECONDS)
          : undefined,
      }
    : undefined;
console.log(
  settlement
    ? "Escrow funding and settlement enabled"
    : "XRPL_PREFECTURE_SEED / XRPL_NGO_SEED / XRPL_SETTLER_SEED not all set: funding and settlement disabled",
);

// Comma-separated browser origins, e.g. the deployed web app. Defaults to the local Vite server.
const corsOrigins = process.env.CORS_ORIGINS?.split(",")
  .map((o) => o.trim())
  .filter(Boolean);

// Secret for every write request. Required in production; unset only for local development.
const adminToken = process.env.ADMIN_API_TOKEN || undefined;
if (!adminToken && process.env.NODE_ENV === "production") {
  throw new Error("ADMIN_API_TOKEN must be set in production");
}
console.log(
  adminToken
    ? "Write requests require ADMIN_API_TOKEN"
    : "ADMIN_API_TOKEN not set: write requests are NOT authenticated (local development only)",
);

// With REQUIRE_ELIGIBILITY_PROOF=1 a pass needs a zero-knowledge proof of household eligibility.
const eligibility =
  process.env.REQUIRE_ELIGIBILITY_PROOF === "1" ? createEligibilityGate() : undefined;
console.log(
  eligibility
    ? "Eligibility proofs required for every pass"
    : "REQUIRE_ELIGIBILITY_PROOF not set: passes are issued WITHOUT a household proof",
);

const ticketKeys = loadTicketKeys(process.env.TICKET_SIGNING_KEY);
console.log(
  ticketKeys.persistent
    ? "Ticket signing key loaded from TICKET_SIGNING_KEY"
    : "TICKET_SIGNING_KEY not set: using an ephemeral key (tickets stop verifying after restart)",
);

// STATE_FILE keeps the Escrow records, settled receipts, registry and used nullifiers across
// restarts. Without it everything is in memory and a restart loses the Escrow references.
const stateFile = process.env.STATE_FILE || undefined;
const persisted = { funding: settlement?.store, eligibility };
if (stateFile) {
  const saved = loadState(stateFile);
  if (saved) {
    applyState(saved, persisted);
    console.log(`State restored from ${stateFile}`);
  }
  const autosave = startAutosave({ path: stateFile, parts: persisted, intervalMs: 2000 });
  const saveAndExit = () => {
    autosave.flush();
    process.exit(0);
  };
  process.on("SIGINT", saveAndExit);
  process.on("SIGTERM", saveAndExit);
  console.log(`State is saved to ${stateFile}`);
} else {
  console.log("STATE_FILE not set: state is kept in memory only (a restart loses it)");
}

// The Keeper returns expired, unused Escrows to the donors on its own.
if (settlement) {
  const seconds = Number(process.env.KEEPER_INTERVAL_SECONDS ?? 30);
  if (Number.isFinite(seconds) && seconds > 0) {
    startKeeper({
      store: settlement.store,
      ledger: settlement.ledger,
      intervalMs: seconds * 1000,
      onResult: (r) => console.log(`Keeper: returned ${r.cancelled}, failed ${r.failed}`),
    });
    console.log(`Keeper runs every ${seconds}s`);
  }
}

serve(
  {
    fetch: createApp({
      publisher,
      extractor,
      ticketKeys,
      corsOrigins,
      settlement,
      adminToken,
      eligibility,
    }).fetch,
    port,
  },
  (info) => {
    console.log(`todoke-api listening on http://localhost:${info.port}`);
  },
);
