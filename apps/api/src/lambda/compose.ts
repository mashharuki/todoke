import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import type { AppDeps } from "../app";
import { DynamoFundingStore } from "../dynamo/funding-store";
import { DynamoJobQueue } from "../dynamo/job-queue";
import { DynamoNullifierStore } from "../dynamo/nullifier-store";
import { DynamoRegistryStore } from "../dynamo/registry-store";
import { DynamoRunStore } from "../dynamo/run-store";
import { makeTable, type Table } from "../dynamo/table";
import type { JobContext } from "../jobs";
import { loadTicketKeysFromSecret } from "../ticket/keys";
import { loadApplePassConfig } from "../wallet/apple-pass";
import { createExtractor, createLedger, createPublisher, parseCorsOrigins } from "../wiring";
import { createEligibilityGate } from "../zk/eligibility";

type Env = Record<string, string | undefined>;

function required(env: Env, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} must be set`);
  return value;
}

/** The client and the table, from `TABLE_NAME`. */
export function tableFromEnv(env: Env): Table {
  const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
    marshallOptions: { removeUndefinedValues: true },
  });
  return makeTable({ doc, name: required(env, "TABLE_NAME") });
}

/** What the worker needs to run a job: the same stores and ledgers the API uses. */
export function jobContext(env: Env, table: Table): JobContext {
  const ledger = createLedger(env);
  return {
    runs: new DynamoRunStore(table),
    publisher: createPublisher(env),
    settlement: ledger && { store: new DynamoFundingStore(table), ...ledger },
  };
}

/**
 * The API as a Lambda: state in DynamoDB, follow-up work queued as jobs for the worker.
 * Refuses to start without the settings a deployed system cannot do without.
 */
export function apiDeps(env: Env, table: Table): AppDeps {
  // Passes are issued on a proof of eligibility. Without it anyone could claim a pass.
  if (env.REQUIRE_ELIGIBILITY_PROOF !== "1") throw new Error("REQUIRE_ELIGIBILITY_PROOF must be 1");
  const ctx = jobContext(env, table);
  return {
    store: ctx.runs,
    publisher: ctx.publisher,
    extractor: createExtractor(env),
    settlement: ctx.settlement,
    // A key that changed on every cold start would make every pass fail to verify.
    ticketKeys: loadTicketKeysFromSecret(required(env, "TICKET_SIGNING_SECRET")),
    corsOrigins: parseCorsOrigins(env),
    adminToken: required(env, "ADMIN_API_TOKEN"),
    demoSelfRegistration: Number(env.DEMO_SELF_REGISTRATION ?? 0),
    eligibility: createEligibilityGate({
      nullifiers: new DynamoNullifierStore(table),
      registryStore: new DynamoRegistryStore(table),
    }),
    // Per-client limits need the caller's address; API Gateway throttling does that better here.
    rateLimit: { max: Number(env.RATE_LIMIT_MAX ?? 600), windowMs: 60_000 },
    appleWallet: loadApplePassConfig(env),
    jobs: new DynamoJobQueue(table),
  };
}
