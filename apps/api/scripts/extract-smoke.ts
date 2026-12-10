import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import type { DemoRun } from "@todoke/shared";
import { createApp } from "../src/app";
import { createBedrockExtractor } from "../src/extraction/bedrock-extractor";

/**
 * Calls real Bedrock through `POST /api/demo/runs` (in-process, no server, no XRPL publisher)
 * for both fixed datasets. Uses the AWS credential chain (`aws login`).
 * Usage: BEDROCK_MODEL_ID=jp.amazon.nova-2-lite-v1:0 pnpm --filter @todoke/api extract:smoke
 */
const modelId = process.env.BEDROCK_MODEL_ID;
if (!modelId) throw new Error("BEDROCK_MODEL_ID is required (e.g. jp.amazon.nova-2-lite-v1:0)");
const region = process.env.AWS_REGION ?? "ap-northeast-1";

const app = createApp({
  extractor: createBedrockExtractor({ client: new BedrockRuntimeClient({ region }), modelId }),
});

for (const datasetId of ["noto-full-v1", "noto-missing-v1"]) {
  const started = Date.now();
  const res = await app.request("/api/demo/runs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ datasetId }),
  });
  const run = (await res.json()) as DemoRun;
  console.log(`== ${datasetId} model=${modelId} region=${region} ${Date.now() - started}ms`);
  for (const e of run.extraction ?? []) console.log(" extraction:", JSON.stringify(e));
  for (const s of run.scores) {
    console.log(" score:", s.zoneId, s.priority, JSON.stringify(s.decision));
  }
}
