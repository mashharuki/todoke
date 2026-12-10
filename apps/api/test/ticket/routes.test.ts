import { createPublicKey, generateKeyPairSync } from "node:crypto";
import type { DemoRun } from "@todoke/shared";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import { createRun } from "../../src/runs/create-run";
import { RunStore } from "../../src/runs/store";
import { exportPublicKey, loadTicketKeys } from "../../src/ticket/keys";
import { verifyTicket } from "../../src/ticket/ticket";

const NOW = 1_800_000_000;
const SHOP = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";

function confirmed(): DemoRun {
  const run = createRun("noto-full-v1");
  return {
    ...run,
    status: "oracle-confirmed",
    oracle: {
      account: "rOracle",
      documentId: 1,
      txHash: "ABC",
      lastUpdateTime: NOW,
      ledgerIndex: 7,
      readBack: run.scores.flatMap((s) =>
        s.priority === null ? [] : [{ zoneId: s.zoneId, priority: s.priority }],
      ),
    },
  };
}

function setup(run: DemoRun = confirmed()) {
  const store = new RunStore();
  store.save(run);
  const ticketKeys = loadTicketKeys(undefined);
  const app = createApp({ store, ticketKeys, now: () => NOW });
  const post = (runId: string, body: unknown) =>
    app.request(`/api/demo/runs/${runId}/tickets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  return { app, run, ticketKeys, post };
}

describe("POST /api/demo/runs/{runId}/tickets", () => {
  it("issues a ticket that the shop can verify offline with the published key", async () => {
    const { app, run, post } = setup();
    const res = await post(run.runId, { zoneId: "NOTO-SUZU", shop: SHOP, ttlSeconds: 3600 });
    expect(res.status).toBe(201);
    const { token, payload } = (await res.json()) as {
      token: string;
      payload: { expiresAt: number };
    };
    expect(payload.expiresAt).toBe(NOW + 3600);

    const keyRes = await app.request("/api/demo/ticket-key");
    const { publicKey } = (await keyRes.json()) as { publicKey: string };
    const key = createPublicKey({
      key: Buffer.from(publicKey, "base64"),
      format: "der",
      type: "spki",
    });
    expect(verifyTicket(token, key, { shop: SHOP, now: NOW }).ok).toBe(true);
  });

  it("404s for an unknown run", async () => {
    const { post } = setup();
    expect((await post("nope", { zoneId: "NOTO-SUZU", shop: SHOP })).status).toBe(404);
  });

  it("409s while the Oracle is not confirmed", async () => {
    const { post, run } = setup({ ...confirmed(), status: "scored" });
    const res = await post(run.runId, { zoneId: "NOTO-SUZU", shop: SHOP });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "oracle_not_confirmed" } });
  });

  it("rejects invalid input (bad address, unknown zone, extra key, short ttl)", async () => {
    const { post, run } = setup();
    for (const body of [
      { zoneId: "NOTO-SUZU", shop: "not-an-address" },
      { zoneId: "NOWHERE", shop: SHOP },
      { zoneId: "NOTO-SUZU", shop: SHOP, amount: "999" },
      { zoneId: "NOTO-SUZU", shop: SHOP, ttlSeconds: 5 },
    ]) {
      expect((await post(run.runId, body)).status).toBe(400);
    }
  });

  it("rejects a non-JSON body", async () => {
    const { app, run } = setup();
    const res = await app.request(`/api/demo/runs/${run.runId}/tickets`, {
      method: "POST",
      body: "x",
    });
    expect(res.status).toBe(400);
  });
});

describe("loadTicketKeys", () => {
  it("generates an ephemeral key when unset", () => {
    expect(loadTicketKeys(undefined).persistent).toBe(false);
  });

  it("loads a persistent key from base64 PKCS8 and derives the same public key", () => {
    const { privateKey } = generateKeyPairSync("ed25519");
    const encoded = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
    const keys = loadTicketKeys(encoded);
    expect(keys.persistent).toBe(true);
    expect(exportPublicKey(keys.publicKey)).toBe(exportPublicKey(createPublicKey(privateKey)));
  });

  it("rejects a key that is not Ed25519", () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const encoded = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
    expect(() => loadTicketKeys(encoded)).toThrow("Ed25519");
  });
});
