/**
 * Creates a trust line to the Testnet RLUSD issuer for each given account.
 * Refuses to run unless the issuer on the connected ledger has lsfAllowTrustLineLocking
 * (otherwise Token Escrow of RLUSD would be impossible). Prints public info only.
 *
 * Usage (from repo root):
 *   pnpm --filter @todoke/api trustline:rlusd XRPL_PREFECTURE_SEED XRPL_NGO_SEED XRPL_SHOP_SEED
 */
import { RLUSD_TESTNET } from "@todoke/shared";
import { Client, ECDSA, type TrustSet, Wallet } from "xrpl";

const LSF_ALLOW_TRUST_LINE_LOCKING = 0x40000000;
const LIMIT = "1000000";

const names = process.argv.slice(2);
if (names.length === 0) {
  console.error("Pass one or more seed variable names, e.g. XRPL_SHOP_SEED");
  process.exit(1);
}
const url = process.env.XRPL_TESTNET_WSS_URL ?? "wss://s.altnet.rippletest.net:51233";
if (!/altnet|testnet/.test(url)) {
  console.error("Refusing to run: XRPL_TESTNET_WSS_URL does not look like a Testnet endpoint.");
  process.exit(1);
}

const client = new Client(url);
await client.connect();
let failed = false;
try {
  const issuer = await client.request({
    command: "account_info",
    account: RLUSD_TESTNET.issuer,
    ledger_index: "validated",
  });
  if (!(issuer.result.account_data.Flags & LSF_ALLOW_TRUST_LINE_LOCKING)) {
    console.error("RLUSD issuer does not allow trust line locking on this ledger. Aborting.");
    process.exit(1);
  }

  for (const name of names) {
    const seed = process.env[name];
    if (!seed) {
      console.log(`${name}: NOT SET`);
      failed = true;
      continue;
    }
    const wallet = Wallet.fromSeed(seed, {
      algorithm: seed.startsWith("sEd") ? ECDSA.ed25519 : ECDSA.secp256k1,
    });
    const tx: TrustSet = {
      TransactionType: "TrustSet",
      Account: wallet.classicAddress,
      LimitAmount: { currency: RLUSD_TESTNET.currency, issuer: RLUSD_TESTNET.issuer, value: LIMIT },
    };
    try {
      const res = await client.submitAndWait(tx, { wallet });
      const meta = res.result.meta;
      const code = typeof meta === "object" ? meta.TransactionResult : undefined;
      const ok = res.result.validated && code === "tesSUCCESS";
      if (!ok) failed = true;
      console.log(
        `${name}: address=${wallet.classicAddress} TrustSet ${code} hash=${res.result.hash}`,
      );
    } catch (e) {
      failed = true;
      console.log(
        `${name}: address=${wallet.classicAddress} FAILED (${(e as Error).message.slice(0, 120)})`,
      );
    }
  }
} finally {
  await client.disconnect();
}
if (failed) process.exit(1);
