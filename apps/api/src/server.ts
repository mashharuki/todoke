import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { createBedrockExtractor } from "./extraction/bedrock-extractor";
import { XrplOraclePublisher } from "./oracle/xrpl-publisher";
import { loadTicketKeys } from "./ticket/keys";

const port = Number(process.env.PORT ?? 8787);
const wssUrl = process.env.XRPL_TESTNET_WSS_URL ?? "wss://s.altnet.rippletest.net:51233";
const seed = process.env.XRPL_ORACLE_SEED;

// Without a seed the API still runs; runs stop after scoring (Oracle stages stay pending).
const publisher = seed ? new XrplOraclePublisher(seed, wssUrl) : undefined;
if (publisher) console.log(`Oracle publisher enabled: account=${publisher.account}`);
else console.log("XRPL_ORACLE_SEED not set: Oracle publishing disabled");

// Without a model ID the API uses the fixed outage values instead of AI extraction.
const modelId = process.env.BEDROCK_MODEL_ID;
const extractor = modelId
  ? createBedrockExtractor({
      client: new BedrockRuntimeClient({ region: process.env.AWS_REGION ?? "ap-northeast-1" }),
      modelId,
    })
  : undefined;
console.log(
  extractor
    ? `AI extraction enabled: model=${modelId}`
    : "BEDROCK_MODEL_ID not set: AI extraction disabled",
);

const ticketKeys = loadTicketKeys(process.env.TICKET_SIGNING_KEY);
console.log(
  ticketKeys.persistent
    ? "Ticket signing key loaded from TICKET_SIGNING_KEY"
    : "TICKET_SIGNING_KEY not set: using an ephemeral key (tickets stop verifying after restart)",
);

serve({ fetch: createApp({ publisher, extractor, ticketKeys }).fetch, port }, (info) => {
  console.log(`todoke-api listening on http://localhost:${info.port}`);
});
