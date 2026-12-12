import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { startKeeper } from "./settlement/keeper";
import { MemoryFundingStore } from "./settlement/store";
import { applyState, loadState, startAutosave } from "./state-file";
import { loadTicketKeys } from "./ticket/keys";
import { loadApplePassConfig } from "./wallet/apple-pass";
import { createExtractor, createLedger, createPublisher, parseCorsOrigins } from "./wiring";
import { createEligibilityGate } from "./zk/eligibility";

const port = Number(process.env.PORT ?? 8787);

const publisher = createPublisher(process.env);
if (publisher) console.log(`Oracle publisher enabled: account=${publisher.account}`);
else console.log("XRPL_ORACLE_SEED not set: Oracle publishing disabled");

const extractor = createExtractor(process.env);
console.log(
  extractor
    ? `AI extraction enabled: model=${process.env.BEDROCK_MODEL_ID}`
    : "BEDROCK_MODEL_ID not set: AI extraction disabled",
);

const ledger = createLedger(process.env);
const settlement = ledger && { store: new MemoryFundingStore(), ...ledger };
console.log(
  settlement
    ? "Escrow funding and settlement enabled"
    : "XRPL_PREFECTURE_SEED / XRPL_NGO_SEED / XRPL_SETTLER_SEED not all set: funding and settlement disabled",
);

const corsOrigins = parseCorsOrigins(process.env);

// Secret for every write request. Required in production; unset only for local development.
const adminToken = process.env.ADMIN_API_TOKEN || undefined;
if (!adminToken && process.env.NODE_ENV === "production") {
  throw new Error("ADMIN_API_TOKEN must be set in production");
}
console.log(
  adminToken
    ? "Adding households to the registry requires ADMIN_API_TOKEN"
    : "ADMIN_API_TOKEN not set: anyone can add households to the registry (local development only)",
);
const demoSelfRegistration = Number(process.env.DEMO_SELF_REGISTRATION ?? 0);
if (demoSelfRegistration > 0) {
  console.log(`Demo: up to ${demoSelfRegistration} households may register themselves`);
}

// With REQUIRE_ELIGIBILITY_PROOF=1 a pass needs a zero-knowledge proof of household eligibility.
const eligibility =
  process.env.REQUIRE_ELIGIBILITY_PROOF === "1" ? createEligibilityGate() : undefined;
console.log(
  eligibility
    ? "Eligibility proofs required for every pass"
    : "REQUIRE_ELIGIBILITY_PROOF not set: passes are issued WITHOUT a household proof",
);

const appleWallet = loadApplePassConfig(process.env);
console.log(
  appleWallet
    ? `Apple Wallet passes enabled: passType=${appleWallet.passTypeIdentifier}`
    : "APPLE_PASS_* not set: Apple Wallet passes disabled",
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
    await applyState(saved, persisted);
    console.log(`State restored from ${stateFile}`);
  }
  const autosave = startAutosave({ path: stateFile, parts: persisted, intervalMs: 2000 });
  const saveAndExit = () => {
    void autosave.flush().finally(() => process.exit(0));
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
      demoSelfRegistration,
      eligibility,
      appleWallet,
    }).fetch,
    port,
  },
  (info) => {
    console.log(`todoke-api listening on http://localhost:${info.port}`);
  },
);
