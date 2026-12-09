/**
 * Verifies the XRPL Testnet accounts configured in the environment.
 * Prints only PUBLIC information (address, balance, trust lines). Secrets are never printed.
 *
 * Usage (from repo root):
 *   pnpm --filter @todoke/api verify:testnet                 # auto-discovers XRPL_*_SEED / XRPL_*_SECRET
 *   pnpm --filter @todoke/api verify:testnet MY_SEED_VAR ... # explicit variable names
 */
import { RLUSD_TESTNET } from "@todoke/shared";
import { Client, dropsToXrp, ECDSA, Wallet } from "xrpl";

const url = process.env.XRPL_TESTNET_WSS_URL ?? "wss://s.altnet.rippletest.net:51233";
if (!/altnet|testnet/.test(url)) {
  console.error("Refusing to run: XRPL_TESTNET_WSS_URL does not look like a Testnet endpoint.");
  process.exit(1);
}

const argNames = process.argv.slice(2);
const names =
  argNames.length > 0
    ? argNames
    : Object.keys(process.env).filter((k) => /^XRPL_.*(SEED|SECRET)/.test(k));

if (names.length === 0) {
  console.error("No seed variables found. Pass variable names as arguments or use XRPL_*_SEED.");
  process.exit(1);
}

const client = new Client(url);
await client.connect();
try {
  const info = await client.request({ command: "server_info" });
  console.log(`connected: network_id=${info.result.info.network_id ?? "n/a"}`);

  for (const name of names) {
    const seed = process.env[name];
    if (!seed) {
      console.log(`${name}: NOT SET`);
      continue;
    }
    let wallet: Wallet;
    try {
      // xrpl.js no longer infers the algorithm from the seed: "sEd..." is ed25519, otherwise secp256k1.
      wallet = Wallet.fromSeed(seed, {
        algorithm: seed.startsWith("sEd") ? ECDSA.ed25519 : ECDSA.secp256k1,
      });
    } catch {
      console.log(`${name}: INVALID SEED FORMAT`);
      continue;
    }
    const address = wallet.classicAddress;
    try {
      const acct = await client.request({
        command: "account_info",
        account: address,
        ledger_index: "validated",
      });
      const xrp = dropsToXrp(acct.result.account_data.Balance);
      const lines = await client.request({
        command: "account_lines",
        account: address,
        ledger_index: "validated",
      });
      console.log(`${name}: address=${address} funded balance=${xrp} XRP`);
      const trust = lines.result.lines;
      if (trust.length === 0) console.log("  trust lines: none");
      for (const l of trust) {
        console.log(
          `  trust line: ${l.currency === RLUSD_TESTNET.currency && l.account === RLUSD_TESTNET.issuer ? "RLUSD(Testnet)" : l.currency} issuer=${l.account} balance=${l.balance} limit=${l.limit}`,
        );
      }
    } catch (e) {
      const code = (e as { data?: { error?: string } }).data?.error;
      console.log(
        `${name}: address=${address} ${code === "actNotFound" ? "NOT ACTIVATED (fund it with the Testnet faucet)" : `lookup failed (${code ?? "unknown"})`}`,
      );
    }
  }
} finally {
  await client.disconnect();
}
