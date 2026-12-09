import type { DemoRun } from "@todoke/shared";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

async function post(
  app: ReturnType<typeof createApp>,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return app.request("/api/demo/runs", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/demo/runs", () => {
  it("accepts a fixed dataset and returns a scored run", async () => {
    const app = createApp();
    const res = await post(app, { datasetId: "noto-full-v1" });
    expect(res.status).toBe(202);
    const run = (await res.json()) as DemoRun;
    expect(run.runId).toMatch(/^[0-9a-f-]{36}$/);
    expect(run.status).toBe("scored");
    expect(run.stages.map((s) => `${s.stage}:${s.status}`)).toEqual([
      "received:done",
      "scored:done",
      "oracle-submitted:pending",
      "oracle-confirmed:pending",
    ]);
    const byZone = Object.fromEntries(run.scores.map((s) => [s.zoneId, s]));
    expect(byZone["NOTO-SUZU"]?.priority).toBe(97);
    expect(byZone["NOTO-SUZU"]?.decision).toEqual({ status: "granted", tier: "basic" });
    expect(byZone["NOTO-WAJIMA"]?.priority).toBe(100);
    expect(byZone["NOTO-WAJIMA"]?.decision).toEqual({ status: "granted", tier: "upper" });
  });

  it("holds the zone with a missing observation", async () => {
    const res = await post(createApp(), { datasetId: "noto-missing-v1" });
    const run = (await res.json()) as DemoRun;
    const wajima = run.scores.find((s) => s.zoneId === "NOTO-WAJIMA");
    expect(wajima?.decision).toEqual({ status: "held", missing: ["outage"] });
  });

  it("returns the same run for a replayed Idempotency-Key", async () => {
    const app = createApp();
    const first = await post(app, { datasetId: "noto-full-v1" }, { "Idempotency-Key": "k1" });
    const replay = await post(app, { datasetId: "noto-full-v1" }, { "Idempotency-Key": "k1" });
    const other = await post(app, { datasetId: "noto-full-v1" }, { "Idempotency-Key": "k2" });
    expect(first.status).toBe(202);
    expect(replay.status).toBe(200);
    const [a, b, c] = (await Promise.all([first.json(), replay.json(), other.json()])) as DemoRun[];
    expect(b?.runId).toBe(a?.runId);
    expect(c?.runId).not.toBe(a?.runId);
  });

  it("creates a new run per request without an Idempotency-Key", async () => {
    const app = createApp();
    const [a, b] = (await Promise.all([
      post(app, { datasetId: "noto-full-v1" }).then((r) => r.json()),
      post(app, { datasetId: "noto-full-v1" }).then((r) => r.json()),
    ])) as DemoRun[];
    expect(a?.runId).not.toBe(b?.runId);
  });

  it("rejects reuse of a key with a different dataset", async () => {
    const app = createApp();
    await post(app, { datasetId: "noto-full-v1" }, { "Idempotency-Key": "k" });
    const res = await post(app, { datasetId: "noto-missing-v1" }, { "Idempotency-Key": "k" });
    expect(res.status).toBe(409);
  });

  it.each([
    ["unknown dataset", { datasetId: "nope" }],
    ["missing datasetId", {}],
    ["unknown extra key", { datasetId: "noto-full-v1", extra: 1 }],
    ["non-string datasetId", { datasetId: 1 }],
    ["null body", "null"],
    ["non-JSON body", "not json"],
  ])("rejects %s with 400", async (_name, body) => {
    const res = await post(createApp(), body);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: expect.any(String) } });
  });

  it("rejects an over-long Idempotency-Key", async () => {
    const res = await post(
      createApp(),
      { datasetId: "noto-full-v1" },
      { "Idempotency-Key": "x".repeat(129) },
    );
    expect(res.status).toBe(400);
  });
});

describe("GET /api/demo/runs/{runId}", () => {
  it("returns a created run", async () => {
    const app = createApp();
    const created = (await (await post(app, { datasetId: "noto-full-v1" })).json()) as DemoRun;
    const res = await app.request(`/api/demo/runs/${created.runId}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(created);
  });

  it("returns 404 for an unknown run", async () => {
    const res = await createApp().request("/api/demo/runs/does-not-exist");
    expect(res.status).toBe(404);
  });
});
