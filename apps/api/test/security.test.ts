import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { MemoryFundingStore } from "../src/settlement/store";
import { createEligibilityGate } from "../src/zk/eligibility";
import { Registry } from "../src/zk/registry";
import { FakeLedger } from "./helpers/fake-ledger";

const OPERATOR = "operator-value-for-tests-only";

/** A cheap stand-in for the Pedersen hash: these tests are about who may call, not about proofs. */
const hash = async (inputs: bigint[]) => inputs.reduce((a, b) => (a * 31n + b) % 1_000_003n, 7n);

type Options = Parameters<typeof createApp>[0];
const appWith = (options: Options = {}) =>
  createApp({
    adminToken: OPERATOR,
    eligibility: createEligibilityGate({ registry: new Registry(hash) }),
    settlement: { store: new MemoryFundingStore(), ledger: new FakeLedger() },
    ...options,
  });

const post = (
  app: ReturnType<typeof createApp>,
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
) =>
  app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

const operator = { Authorization: `Bearer ${OPERATOR}` };
const startRun = (app: ReturnType<typeof createApp>, headers = {}) =>
  post(app, "/api/demo/runs", { datasetId: "noto-full-v1" }, headers);
const register = (app: ReturnType<typeof createApp>, n: number, headers = {}) =>
  post(
    app,
    "/api/demo/registry",
    { commitment: `0x${(n + 1).toString(16)}`, zoneId: "NOTO-SUZU" },
    headers,
  );

describe("who may call what", () => {
  it("lets anyone start a run and ask for the Keeper: they do nothing a visitor could abuse", async () => {
    const app = appWith();
    expect((await startRun(app)).status).toBe(202);
    expect((await post(app, "/api/demo/settlements/expire", {})).status).toBe(202);
  });

  it("asks a household for its proof and a shop for the pass, not for the operator's credential", async () => {
    const app = appWith();
    const ticket = await post(app, "/api/demo/runs/x/tickets", {});
    expect(ticket.status).not.toBe(401); // refused for its own reasons (no such run), not for credentials
    const settle = await post(app, "/api/demo/settlements", { receipts: [] });
    expect(settle.status).toBe(400); // refused as invalid input, not as unauthenticated
  });

  it("lets only the operator add a household to the registry", async () => {
    const app = appWith();
    const anonymous = await register(app, 1);
    expect(anonymous.status).toBe(401);
    expect(await anonymous.json()).toMatchObject({ error: { code: "operator_required" } });
    expect((await register(app, 1, { Authorization: "Bearer wrong" })).status).toBe(401);
    // A different scheme is no credential at all.
    expect((await register(app, 1, { Authorization: `Basic ${OPERATOR}` })).status).toBe(401);
    expect((await register(app, 1, operator)).status).toBe(201);
  });

  it("keeps reads public (health, public key, run lookup, registry)", async () => {
    const app = appWith();
    expect((await app.request("/health")).status).toBe(200);
    expect((await app.request("/api/demo/ticket-key")).status).toBe(200);
    expect((await app.request("/api/demo/runs/none")).status).toBe(404); // not 401
    expect((await app.request("/api/demo/registry")).status).toBe(200);
  });

  it("treats every request as the operator's when no secret is configured (local development)", async () => {
    const app = appWith({ adminToken: undefined });
    expect((await register(app, 1)).status).toBe(201);
  });

  it("lets a CORS preflight through and allows the credential header", async () => {
    const res = await appWith().request("/api/demo/registry", {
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
});

describe("demo self-registration", () => {
  it("is off by default", async () => {
    expect((await register(appWith(), 1)).status).toBe(401);
  });

  it("lets a limited number of households register themselves, and the operator beyond that", async () => {
    const app = appWith({ demoSelfRegistration: 2 });
    expect((await register(app, 1)).status).toBe(201);
    expect((await register(app, 2)).status).toBe(201);
    expect((await register(app, 3)).status).toBe(401); // the demo places are used up
    expect((await register(app, 3, operator)).status).toBe(201); // the registrar is never limited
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

  it("limits guesses at the operator's credential too, and refuses even the right one meanwhile", async () => {
    const app = appWith({ rateLimit: { max: 2, windowMs: 60_000 } });
    expect((await register(app, 1, { Authorization: "Bearer a" })).status).toBe(401);
    expect((await register(app, 1, { Authorization: "Bearer b" })).status).toBe(401);
    expect((await register(app, 1, { Authorization: "Bearer c" })).status).toBe(429);
    expect((await register(app, 1, operator)).status).toBe(429);
  });
});
