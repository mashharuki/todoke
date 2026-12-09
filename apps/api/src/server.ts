import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { XrplOraclePublisher } from "./oracle/xrpl-publisher";

const port = Number(process.env.PORT ?? 8787);
const wssUrl = process.env.XRPL_TESTNET_WSS_URL ?? "wss://s.altnet.rippletest.net:51233";
const seed = process.env.XRPL_ORACLE_SEED;

// Without a seed the API still runs; runs stop after scoring (Oracle stages stay pending).
const publisher = seed ? new XrplOraclePublisher(seed, wssUrl) : undefined;
if (publisher) console.log(`Oracle publisher enabled: account=${publisher.account}`);
else console.log("XRPL_ORACLE_SEED not set: Oracle publishing disabled");

serve({ fetch: createApp({ publisher }).fetch, port }, (info) => {
  console.log(`todoke-api listening on http://localhost:${info.port}`);
});
