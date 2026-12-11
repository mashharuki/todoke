import type { DemoRun } from "@todoke/shared";
import { describe, expect, it } from "vitest";
import {
  ApiRequestError,
  getDashboard,
  issueTicket,
  runExpiry,
  settleReceipts,
  startRun,
  waitForRun,
} from "../src/api-client";
import { recordingFetch } from "./helpers";

const run = (over: Partial<DemoRun> = {}): DemoRun => ({
  runId: "run-1",
  datasetId: "noto-full-v1",
  createdAt: "2026-12-10T00:00:00Z",
  policyVersion: "demo-policy-v1",
  status: "scored",
  stages: [],
  scores: [],
  ...over,
});

describe("api client", () => {
  it("posts the dataset with an Idempotency-Key", async () => {
    let seen: { url: string; init?: RequestInit } | undefined;
    const fetchFn = (async (url: string, init?: RequestInit) => {
      seen = { url, init };
      return Response.json(run(), { status: 202 });
    }) as typeof fetch;
    const r = await startRun("http://api", "noto-full-v1", fetchFn);
    expect(r.runId).toBe("run-1");
    expect(seen?.url).toBe("http://api/api/demo/runs");
    const headers = (seen?.init?.headers ?? {}) as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBeTruthy();
    expect(JSON.parse(seen?.init?.body as string)).toEqual({ datasetId: "noto-full-v1" });
  });

  it("turns an API error body into ApiRequestError with its code", async () => {
    const fetchFn = (async () =>
      Response.json(
        { error: { code: "oracle_not_confirmed", message: "Ticket refused" } },
        { status: 409 },
      )) as typeof fetch;
    const err = await issueTicket(
      "http://api",
      "r/1",
      { zoneId: "NOTO-SUZU", shop: "rX" },
      fetchFn,
    ).catch((e) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(err).toMatchObject({ code: "oracle_not_confirmed", status: 409 });
  });

  it("falls back to a generic error when the body is not JSON", async () => {
    const fetchFn = (async () => new Response("boom", { status: 500 })) as typeof fetch;
    await expect(startRun("http://api", "noto-full-v1", fetchFn)).rejects.toMatchObject({
      code: "http_error",
      status: 500,
    });
  });
});

describe("waitForRun", () => {
  const noSleep = async () => {};

  it("returns once the Oracle is confirmed", async () => {
    const seq = [run(), run({ status: "oracle-submitted" }), run({ status: "oracle-confirmed" })];
    let i = 0;
    const r = await waitForRun(async () => seq[Math.min(i++, seq.length - 1)] as DemoRun, {
      intervalMs: 10,
      timeoutMs: 1000,
      sleep: noSleep,
    });
    expect(r.outcome).toBe("confirmed");
    expect(i).toBe(3);
  });

  it("stops when a stage failed", async () => {
    const failed = run({ error: { stage: "oracle-submitted", message: "x" } });
    const r = await waitForRun(async () => failed, {
      intervalMs: 10,
      timeoutMs: 1000,
      sleep: noSleep,
    });
    expect(r.outcome).toBe("failed");
  });

  it("times out when the run never advances (no Oracle publisher)", async () => {
    let calls = 0;
    const r = await waitForRun(
      async () => {
        calls++;
        return run();
      },
      {
        intervalMs: 10,
        timeoutMs: 30,
        sleep: noSleep,
      },
    );
    expect(r.outcome).toBe("timeout");
    expect(calls).toBe(4);
  });
});

describe("settlement calls", () => {
  const { seen, fetchFn } = recordingFetch({
    accepted: ["r1"],
    resumed: [],
    alreadySettled: [],
    rejected: [],
    due: 2,
  });

  it("sends receipts to /settlements and triggers the Keeper", async () => {
    const receipts = [{ receiptId: "r1", ticketId: "t-1", amount: "3", token: "signed-pass" }];
    expect((await settleReceipts("http://api", receipts, fetchFn)).accepted).toEqual(["r1"]);
    expect((await runExpiry("http://api", fetchFn)).due).toBe(2);
    expect(seen.map((s) => s.url)).toEqual([
      "http://api/api/demo/settlements",
      "http://api/api/demo/settlements/expire",
    ]);
    expect(seen[0]?.body).toEqual({ receipts });
  });

  it("reads the dashboard", async () => {
    await getDashboard("http://api", fetchFn);
    expect(seen.at(-1)?.url).toBe("http://api/api/demo/dashboard");
  });
});
