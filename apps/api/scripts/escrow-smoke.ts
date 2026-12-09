/**
 * Testnet smoke test of the RLUSD funding flow.
 *   prefecture -> Escrow(1 RLUSD) -> shop finishes it   (settlement)
 *   ngo        -> Escrow(1 RLUSD) -> cancelled at expiry (return to donor)
 * Needs RLUSD in XRPL_PREFECTURE_SEED and XRPL_NGO_SEED (https://tryrlusd.com/).
 * Prints public info only. Usage: pnpm --filter @todoke/api escrow:smoke
 */
import { RLUSD_TESTNET } from "@todoke/shared";
import { Client, ECDSA, type SubmittableTransaction, Wallet } from "xrpl";
import {
  buildEscrowCancel,
  buildEscrowCreate,
  buildEscrowFinish,
  type FundingSource,
} from "../src/funding/escrow";

const url = process.env.XRPL_TESTNET_WSS_URL ?? "wss://s.altnet.rippletest.net:51233";
if (!/altnet|testnet/.test(url)) {
  console.error("Refusing to run: not a Testnet endpoint.");
  process.exit(1);
}

function load(name: string): Wallet {
  const seed = process.env[name];
  if (!seed) {
    console.error(`${name} is not set`);
    process.exit(1);
  }
  return Wallet.fromSeed(seed, {
    algorithm: seed.startsWith("sEd") ? ECDSA.ed25519 : ECDSA.secp256k1,
  });
}
const prefecture = load("XRPL_PREFECTURE_SEED");
const ngo = load("XRPL_NGO_SEED");
const shop = load("XRPL_SHOP_SEED");

const client = new Client(url);
await client.connect();

async function send(label: string, tx: SubmittableTransaction, wallet: Wallet) {
  const res = await client.submitAndWait(tx, { wallet });
  const meta = res.result.meta;
  const code = typeof meta === "object" ? meta.TransactionResult : undefined;
  console.log(`${label}: ${code} hash=${res.result.hash}`);
  if (code !== "tesSUCCESS") throw new Error(`${label} failed: ${code}`);
  return res.result;
}

async function rlusd(account: string): Promise<string> {
  const lines = await client.request({
    command: "account_lines",
    account,
    peer: RLUSD_TESTNET.issuer,
  });
  return (
    lines.result.lines.find((l) => l.currency === RLUSD_TESTNET.currency)?.balance ??
    "no trust line"
  );
}

async function createEscrow(source: FundingSource, donor: Wallet, now: number) {
  const prepared = await client.autofill(
    buildEscrowCreate({
      donor: donor.classicAddress,
      shop: shop.classicAddress,
      amount: "1",
      source,
      finishAfterUnix: now + 20,
      cancelAfterUnix: now + 90,
    }),
  );
  await send(`EscrowCreate(${source})`, prepared, donor);
  return prepared.Sequence as number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Wait until the ledger's own close time passes `unix` (escrow times use ledger time, not the wall clock). */
async function waitLedgerTime(unix: number) {
  for (;;) {
    const l = await client.request({ command: "ledger", ledger_index: "validated" });
    if (l.result.ledger.close_time + 946684800 > unix) return;
    await sleep(4000);
  }
}

try {
  console.log("before:", {
    prefecture: await rlusd(prefecture.classicAddress),
    ngo: await rlusd(ngo.classicAddress),
    shop: await rlusd(shop.classicAddress),
  });
  const now = Math.floor(Date.now() / 1000);
  const prefSeq = await createEscrow("prefecture", prefecture, now);
  const ngoSeq = await createEscrow("ngo", ngo, now);

  await waitLedgerTime(now + 20);
  await send(
    "EscrowFinish(prefecture -> shop)",
    await client.autofill(
      buildEscrowFinish({
        submitter: shop.classicAddress,
        owner: prefecture.classicAddress,
        offerSequence: prefSeq,
      }),
    ),
    shop,
  );

  await waitLedgerTime(now + 90);
  await send(
    "EscrowCancel(ngo, expired)",
    await client.autofill(
      buildEscrowCancel({
        submitter: shop.classicAddress,
        owner: ngo.classicAddress,
        offerSequence: ngoSeq,
      }),
    ),
    shop,
  );

  console.log("after:", {
    prefecture: await rlusd(prefecture.classicAddress),
    ngo: await rlusd(ngo.classicAddress),
    shop: await rlusd(shop.classicAddress),
  });
} finally {
  await client.disconnect();
}
