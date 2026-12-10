import type { DemoRun } from "@todoke/shared";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import type { OutageExtractor } from "../../src/extraction/bedrock-extractor";
import type { ExtractedOutageRow } from "../../src/extraction/verify";

const suzu: ExtractedOutageRow = {
  city: "珠洲市",
  outageHouseholds: 4800,
  page: 2,
  quote: "石川県 珠洲市 約4,800",
};
const wajima: ExtractedOutageRow = {
  city: "輪島市",
  outageHouseholds: 10000,
  page: 2,
  quote: "石川県 輪島市 約10,000",
};

async function start(extractor: OutageExtractor, datasetId: string, headers = {}) {
  const res = await createApp({ extractor }).request("/api/demo/runs", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ datasetId }),
  });
  return { res, run: (await res.json()) as DemoRun };
}

describe("POST /api/demo/runs with an extractor", () => {
  it("scores from verified extraction and records the source", async () => {
    const { run } = await start(async () => [suzu, wajima], "noto-full-v1");
    const byZone = Object.fromEntries(run.scores.map((s) => [s.zoneId, s]));
    expect(byZone["NOTO-SUZU"]?.priority).toBe(97);
    expect(byZone["NOTO-WAJIMA"]?.priority).toBe(100);
    expect(run.extraction?.find((e) => e.zoneId === "NOTO-SUZU")).toEqual({
      zoneId: "NOTO-SUZU",
      status: "verified",
      outageHouseholds: 4800,
      source: { page: 2, quote: "石川県 珠洲市 約4,800" },
    });
  });

  it("holds a zone whose extracted value does not match the source", async () => {
    const wrong = { ...wajima, outageHouseholds: 9000 };
    const { run } = await start(async () => [suzu, wrong], "noto-full-v1");
    const w = run.scores.find((s) => s.zoneId === "NOTO-WAJIMA");
    expect(w?.decision).toEqual({ status: "held", missing: ["outage"] });
    expect(run.extraction?.find((e) => e.zoneId === "NOTO-WAJIMA")).toMatchObject({
      status: "held",
      reason: "value-not-in-quote",
    });
  });

  it("holds a hallucinated row even when the dataset has no Wajima entry", async () => {
    // The model "finds" Wajima in a source that does not contain it.
    const { run } = await start(async () => [suzu, wajima], "noto-missing-v1");
    const w = run.scores.find((s) => s.zoneId === "NOTO-WAJIMA");
    expect(w?.decision).toEqual({ status: "held", missing: ["outage"] });
  });

  it("holds every zone without leaking details when the extractor fails", async () => {
    const failing: OutageExtractor = async () => {
      throw new TypeError("secret detail: arn:aws:...");
    };
    const { res, run } = await start(failing, "noto-full-v1");
    expect(res.status).toBe(202);
    expect(run.scores.every((s) => s.decision.status === "held")).toBe(true);
    expect(JSON.stringify(run)).not.toContain("secret detail");
    expect(run.extraction?.[0]?.reason).toBe("extractor-error:TypeError");
  });

  it("returns one run for concurrent requests with the same Idempotency-Key", async () => {
    const app = createApp({
      extractor: async () => {
        await new Promise((r) => setTimeout(r, 10));
        return [suzu, wajima];
      },
    });
    const req = () =>
      app.request("/api/demo/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": "k" },
        body: JSON.stringify({ datasetId: "noto-full-v1" }),
      });
    const [a, b] = await Promise.all([req(), req()]);
    const [ra, rb] = (await Promise.all([a.json(), b.json()])) as DemoRun[];
    expect(rb?.runId).toBe(ra?.runId);
  });
});
