/**
 * Testnet smoke test of funding -> settlement -> return, using the production service code.
 *   prefecture pass: fund (1 unit) -> settle for the shop -> replay (no new payment)
 *   NGO pass, never used: wait for the deadline -> return to the NGO.
 * Needs 1 RLUSD in XRPL_PREFECTURE_SEED and in XRPL_NGO_SEED, and a trust line on XRPL_SHOP_SEED. The shop wallet also pays the Finish/Cancel fees.
 * Prints public information only. Usage: pnpm --filter @todoke/api settle:smoke
 */
import { RLUSD_TESTNET, type TicketPayload } from "@todoke/shared";
import { Client, ECDSA, Wallet } from "xrpl";
import { XrplEscrowLedger } from "../src/settlement/ledger";
import {
  acceptReceipts,
  executeSettlement,
  expireEscrows,
  fundTicket,
} from "../src/settlement/service";
import { MemoryFundingStore } from "../src/settlement/store";

const url = process.env.XRPL_TESTNET_WSS_URL ?? "wss://s.altnet.rippletest.net:51233";
if (!/altnet|testnet/.test(url)) {
  console.error("Refusing to run: not a Testnet endpoint.");
  process.exit(1);
}

function seedOf(name: string): string {
  const seed = process.env[name];
  if (!seed) {
    console.error(`${name} is not set`);
    process.exit(1);
  }
  return seed;
}
const wallet = (seed: string) =>
  Wallet.fromSeed(seed, { algorithm: seed.startsWith("sEd") ? ECDSA.ed25519 : ECDSA.secp256k1 });

const seeds = {
  prefecture: seedOf("XRPL_PREFECTURE_SEED"),
  ngo: seedOf("XRPL_NGO_SEED"),
  settler: seedOf("XRPL_SHOP_SEED"),
};
const shop = wallet(seeds.settler).classicAddress;
const ledger = new XrplEscrowLedger(seeds, url);
const store = new MemoryFundingStore();

const now = Math.floor(Date.now() / 1000);
const GRACE = 30;
const payload = (ticketId: string): TicketPayload => ({
  v: 1,
  ticketId,
  runId: "smoke",
  oracleSnapshotId: "smoke@0",
  policyVersion: "demo-policy-v1",
  zoneId: "NOTO-SUZU",
  tier: "basic",
  asset: { currency: RLUSD_TESTNET.currency, issuer: RLUSD_TESTNET.issuer },
  amount: "1",
  shop,
  issuedAt: now,
  // Funding takes a few seconds per unit: leave room before the Escrows can be cancelled.
  expiresAt: now + 120,
});
const paid = payload(crypto.randomUUID()); // funded by the prefecture through the production path
const unused = payload(crypto.randomUUID()); // funded by the NGO and never used: it must come back
const cancelAfter = paid.expiresAt + GRACE;

const reader = new Client(url);
await reader.connect();

async function balances() {
  const out: Record<string, string> = {};
  for (const [name, address] of Object.entries({
    prefecture: wallet(seeds.prefecture).classicAddress,
    ngo: wallet(seeds.ngo).classicAddress,
    shop,
  })) {
    const lines = await reader.request({
      command: "account_lines",
      account: address,
      peer: RLUSD_TESTNET.issuer,
    });
    out[name] =
      lines.result.lines.find((l) => l.currency === RLUSD_TESTNET.currency)?.balance ??
      "no trust line";
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Escrow times use the ledger's close time, not the wall clock. */
async function waitLedgerTime(unix: number) {
  for (;;) {
    const l = await reader.request({ command: "ledger", ledger_index: "validated" });
    if (l.result.ledger.close_time + 946684800 > unix) return;
    await sleep(4000);
  }
}

try {
  console.log("before:", await balances());

  await store.registerTicket(paid);
  await fundTicket(store, ledger, paid, GRACE);
  const funding = await store.ticket(paid.ticketId);
  console.log(`funding: ${funding?.funding}${funding?.error ? ` (${funding.error})` : ""}`);
  for (const e of await store.escrowsOf(paid.ticketId)) {
    console.log(`  locked ${e.source} seq=${e.sequence} tx=${e.createTxHash}`);
  }
  if (funding?.funding !== "funded") throw new Error("funding failed; see above");

  // A second pass funded by the NGO (the production split only uses the NGO above 10 units).
  await store.registerTicket(unused);
  const ngoUnit = await ledger.create(
    {
      source: "ngo",
      amount: "1",
      shop,
      finishAfterUnix: now + 20,
      cancelAfterUnix: cancelAfter,
    },
    () => undefined, // a one-off smoke script: nothing to resume
  );
  await store.addEscrow({
    ticketId: unused.ticketId,
    index: 0,
    source: "ngo",
    owner: ngoUnit.owner,
    shop,
    sequence: ngoUnit.sequence,
    createTxHash: ngoUnit.txHash,
    finishAfterUnix: now + 20,
    cancelAfterUnix: cancelAfter,
    status: "locked",
  });
  await store.setFunding(unused.ticketId, "funded");
  console.log(`  locked ngo seq=${ngoUnit.sequence} tx=${ngoUnit.txHash} (pass never used)`);

  // The planner only uses Escrows 30 s past FinishAfter (the ledger refuses an earlier Finish).
  await waitLedgerTime(paid.issuedAt + 20 + 35);
  const receipts = [{ receiptId: `smoke-${paid.ticketId}`, ticketId: paid.ticketId, amount: "1" }];
  const settle = await acceptReceipts(store, receipts, Math.floor(Date.now() / 1000));
  if (settle.assignments.length !== 1) {
    throw new Error(`settlement was not planned: ${JSON.stringify(settle.rejected)}`);
  }
  await executeSettlement(store, ledger, settle);
  for (const e of await store.escrowsOfReceipt(receipts[0]?.receiptId ?? "")) {
    console.log(`  settled ${e.source} seq=${e.sequence} status=${e.status} tx=${e.finishTxHash}`);
  }

  const replay = await acceptReceipts(store, receipts, Math.floor(Date.now() / 1000));
  console.log(
    `replay: alreadySettled=${replay.alreadySettled.length} newAssignments=${replay.assignments.length}`,
  );
  await executeSettlement(store, ledger, replay);

  console.log("after settlement:", await balances());
  console.log(`waiting for the deadline (ledger time > ${cancelAfter}) ...`);
  await waitLedgerTime(cancelAfter);
  const expired = await expireEscrows(store, ledger, cancelAfter + 1);
  for (const e of expired.cancelled) {
    console.log(`  returned ${e.source} seq=${e.sequence} tx=${e.cancelTxHash}`);
  }
  if (expired.failed.length > 0)
    console.log(
      "cancel failures:",
      expired.failed.map((f) => f.error),
    );

  console.log("after return:", await balances());
  const states = [
    ...(await store.escrowsOf(paid.ticketId)),
    ...(await store.escrowsOf(unused.ticketId)),
  ].map((e) => `${e.source}:${e.status}`);
  console.log("final states:", states.join(","));
} finally {
  await reader.disconnect();
}
