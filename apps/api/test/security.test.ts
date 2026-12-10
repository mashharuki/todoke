import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const SECRET = "test-only-secret-value";

const startRun = (app: ReturnType<typeof createApp>, headers: Record<string, string> = {}) =>
  app.request("/api/demo/runs", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ datasetId: "noto-full-v1" }),
  });

describe("write authentication", () => {
  const app = () => createApp({ adminToken: SECRET });

  it("rejects writes without or with a wrong credential", async () => {
    expect((await startRun(app())).status).toBe(401);
    expect((await startRun(app(), { Authorization: "Bearer wrong" })).status).toBe(401);
    // A different scheme is a malformed credential: Hono answers 400, still a rejection.
    expect([400, 401]).toContain(
      (await startRun(app(), { Authorization: `Basic ${SECRET}` })).status,
    );
  });

  it("accepts writes with the right credential", async () => {
    const res = await startRun(app(), { Authorization: `Bearer ${SECRET}` });
    expect(res.status).toBe(202);
  });

  it("protects every write endpoint, not only run creation", async () => {
    const a = app();
    for (const path of [
      "/api/demo/runs/x/tickets",
      "/api/demo/settlements",
      "/api/demo/settlements/expire",
    ]) {
      const res = await a.request(path, { method: "POST", body: "{}" });
      expect(res.status, path).toBe(401);
    }
  });

  it("keeps reads public (health, public key, run lookup)", async () => {
    const a = app();
    expect((await a.request("/health")).status).toBe(200);
    expect((await a.request("/api/demo/ticket-key")).status).toBe(200);
    expect((await a.request("/api/demo/runs/none")).status).toBe(404); // not 401
  });

  it("lets a CORS preflight through without the credential, and allows the header", async () => {
    const res = await app().request("/api/demo/runs", {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:5173",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type",
      },
    });
    expect(res.status).toBeLessThan(300);
    expect(res.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
  });

  it("leaves writes open when no secret is configured (local development)", async () => {
    expect((await startRun(createApp())).status).toBe(202);
  });
});

describe("write rate limit", () => {
  it("answers 429 with Retry-After once the window is used up, and resets after it", async () => {
    const clock = { t: 1_000_000 };
    const app = createApp({ rateLimit: { max: 3, windowMs: 60_000, now: () => clock.t } });
    for (let i = 0; i < 3; i++) expect((await startRun(app)).status).toBe(202);

    const limited = await startRun(app);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("60");
    expect(await limited.json()).toMatchObject({ error: { code: "rate_limited" } });

    clock.t += 60_000;
    expect((await startRun(app)).status).toBe(202);
  });

  it("does not count reads", async () => {
    const app = createApp({ rateLimit: { max: 1, windowMs: 60_000 } });
    for (let i = 0; i < 5; i++) expect((await app.request("/health")).status).toBe(200);
    expect((await startRun(app)).status).toBe(202);
  });

  it("rejects before authenticating, so guessing the secret is limited too", async () => {
    const app = createApp({ adminToken: SECRET, rateLimit: { max: 2, windowMs: 60_000 } });
    expect((await startRun(app, { Authorization: "Bearer a" })).status).toBe(401);
    expect((await startRun(app, { Authorization: "Bearer b" })).status).toBe(401);
    expect((await startRun(app, { Authorization: "Bearer c" })).status).toBe(429);
    // Even the right secret is refused while the client is limited.
    expect((await startRun(app, { Authorization: `Bearer ${SECRET}` })).status).toBe(429);
  });
});
