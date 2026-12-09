/**
 * Creates a funded XRPL Testnet wallet and appends its seed to the env file.
 * The seed is NEVER printed; only the public address and balance are.
 *
 * Usage (from repo root):
 *   pnpm --filter @todoke/api wallet:new XRPL_ORACLE_SEED
 *
 * Refuses to run if the variable is already set, so an existing key is never overwritten.
 * Env file defaults to ../../.env (override with ENV_FILE).
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { Client } from "xrpl";

const name = process.argv[2];
if (!name || !/^XRPL_[A-Z0-9_]+_SEED$/.test(name)) {
  console.error("Usage: wallet:new XRPL_<ROLE>_SEED   (e.g. XRPL_ORACLE_SEED)");
  process.exit(1);
}
if (process.env[name]) {
  console.error(`${name} is already set. Refusing to overwrite.`);
  process.exit(1);
}

const url = process.env.XRPL_TESTNET_WSS_URL ?? "wss://s.altnet.rippletest.net:51233";
if (!/altnet|testnet/.test(url)) {
  console.error("Refusing to run: XRPL_TESTNET_WSS_URL does not look like a Testnet endpoint.");
  process.exit(1);
}

const envFile = process.env.ENV_FILE ?? "../../.env";
const existing = existsSync(envFile) ? readFileSync(envFile, "utf8") : "";
if (new RegExp(`^${name}=`, "m").test(existing)) {
  console.error(`${name} already exists in the env file (empty value?). Remove that line first.`);
  process.exit(1);
}

const client = new Client(url);
await client.connect();
try {
  const { wallet, balance } = await client.fundWallet();
  if (!wallet.seed) throw new Error("Generated wallet has no seed");
  const prefix = existing === "" || existing.endsWith("\n") ? "" : "\n";
  appendFileSync(envFile, `${prefix}${name}=${wallet.seed}\n`);
  console.log(`${name} written to ${envFile}`);
  console.log(`address=${wallet.classicAddress} balance=${balance} XRP (Testnet)`);
} finally {
  await client.disconnect();
}
