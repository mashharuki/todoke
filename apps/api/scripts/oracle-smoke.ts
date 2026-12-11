/**
 * End-to-end smoke test on XRPL Testnet: score a fixed dataset, publish OracleSet,
 * wait for validation and read the values back from the validated ledger.
 * Prints only public information (address, tx hash, ledger index, scores).
 *
 * Usage (from repo root):
 *   pnpm --filter @todoke/api oracle:smoke [noto-full-v1|noto-missing-v1] [SEED_VAR_NAME]
 */
import { DATASET_IDS, type DatasetId } from "@todoke/shared";
import { XrplOraclePublisher } from "../src/oracle/xrpl-publisher";
import { createRun } from "../src/runs/create-run";
import { publishRun } from "../src/runs/publish-run";
import { MemoryRunStore } from "../src/runs/store";

const datasetId = (process.argv[2] ?? "noto-full-v1") as DatasetId;
const seedVar = process.argv[3] ?? "XRPL_ORACLE_SEED";
if (!DATASET_IDS.includes(datasetId)) {
  console.error(`datasetId must be one of: ${DATASET_IDS.join(", ")}`);
  process.exit(1);
}
const seed = process.env[seedVar];
if (!seed) {
  console.error(
    `${seedVar} is not set. Create it with: pnpm --filter @todoke/api wallet:new ${seedVar}`,
  );
  process.exit(1);
}

const url = process.env.XRPL_TESTNET_WSS_URL ?? "wss://s.altnet.rippletest.net:51233";
const publisher = new XrplOraclePublisher(seed, url);
const store = new MemoryRunStore();
const run = createRun(datasetId);
await store.save(run);

console.log(`account=${publisher.account} dataset=${datasetId}`);
const started = Date.now();
await publishRun(store, publisher, run.runId);
const done = await store.get(run.runId);
if (!done) throw new Error("run disappeared");

console.log(`status=${done.status} elapsed=${((Date.now() - started) / 1000).toFixed(1)}s`);
console.log("stages:", done.stages.map((s) => `${s.stage}:${s.status}`).join(" "));
if (done.oracle) {
  console.log(`documentId=${done.oracle.documentId} txHash=${done.oracle.txHash}`);
  console.log(
    `ledgerIndex=${done.oracle.ledgerIndex} lastUpdateTime=${done.oracle.lastUpdateTime}`,
  );
  console.log("readBack:", JSON.stringify(done.oracle.readBack));
}
if (done.error) {
  console.error(`ERROR at ${done.error.stage}: ${done.error.message}`);
  process.exit(1);
}
