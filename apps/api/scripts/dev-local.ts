/**
 * Local API for trying the household → register flow in a real browser, with no XRPL, AWS or
 * secrets: the run is already confirmed (built in memory), eligibility proofs are required, and
 * up to 5 households may register themselves. Passes are signed but not backed by Escrows.
 *
 *   pnpm --filter @todoke/api dev:local
 *   open http://localhost:5173/#/household?run=local-demo
 */
import { serve } from "@hono/node-server";
import { createApp } from "../src/app";
import { createRun } from "../src/runs/create-run";
import { MemoryRunStore } from "../src/runs/store";
import { loadTicketKeys } from "../src/ticket/keys";
import { loadApplePassConfig } from "../src/wallet/apple-pass";
import { createEligibilityGate } from "../src/zk/eligibility";

const RUN_ID = "local-demo";
const port = Number(process.env.PORT ?? 8787);

const run = createRun("noto-full-v1");
const store = new MemoryRunStore();
await store.create({
  ...run,
  runId: RUN_ID,
  status: "oracle-confirmed",
  oracle: {
    account: "rLocalDemoOracle",
    documentId: 1,
    txHash: "LOCALDEMO",
    lastUpdateTime: Math.floor(Date.now() / 1000),
    ledgerIndex: 1,
    readBack: run.scores.flatMap((s) =>
      s.priority === null ? [] : [{ zoneId: s.zoneId, priority: s.priority }],
    ),
  },
});

serve(
  {
    fetch: createApp({
      store,
      ticketKeys: loadTicketKeys(undefined),
      corsOrigins: ["http://localhost:5173", "http://localhost:4173"],
      demoSelfRegistration: 5,
      eligibility: createEligibilityGate(),
      appleWallet: loadApplePassConfig(process.env),
    }).fetch,
    port,
  },
  (info) => {
    console.log(`todoke-api (local, no XRPL) on http://localhost:${info.port}`);
    console.log(`household screen: http://localhost:5173/#/household?run=${RUN_ID}`);
  },
);
