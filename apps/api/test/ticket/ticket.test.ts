import { generateKeyPairSync } from "node:crypto";
import type { DemoRun } from "@todoke/shared";
import { describe, expect, it } from "vitest";
import { createRun } from "../../src/runs/create-run";
import { DEMO_TICKET_AMOUNTS, issueTicket, verifyTicket } from "../../src/ticket/ticket";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const other = generateKeyPairSync("ed25519");
const SHOP = "rShopShopShopShopShopShopShopShop1";
const NOW = 1_800_000_000;

/** A scored run that the Oracle has confirmed (the read-back equals the scores). */
function confirmedRun(): DemoRun {
  const run = createRun("noto-full-v1");
  return {
    ...run,
    status: "oracle-confirmed",
    oracle: {
      account: "rOracle",
      documentId: 1,
      txHash: "ABC123",
      lastUpdateTime: NOW,
      ledgerIndex: 42,
      readBack: run.scores.flatMap((s) =>
        s.priority === null ? [] : [{ zoneId: s.zoneId, priority: s.priority }],
      ),
    },
  };
}

const args = { zoneId: "NOTO-SUZU", shop: SHOP, expiresAt: NOW + 3600, now: NOW } as const;

describe("issueTicket", () => {
  it("binds the ticket to the Oracle entry, policy, asset, amount, shop, and expiry", () => {
    const r = issueTicket(confirmedRun(), args, privateKey);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload).toMatchObject({
      oracleSnapshotId: "ABC123@42",
      policyVersion: "demo-policy-v1",
      zoneId: "NOTO-SUZU",
      tier: "basic",
      amount: DEMO_TICKET_AMOUNTS.basic,
      shop: SHOP,
      expiresAt: NOW + 3600,
    });
    expect(r.payload.asset.currency).toBe("524C555344000000000000000000000000000000");
  });

  it("uses the upper face value for the upper tier", () => {
    const r = issueTicket(confirmedRun(), { ...args, zoneId: "NOTO-WAJIMA" }, privateKey);
    expect(r.ok && r.payload.amount).toBe(DEMO_TICKET_AMOUNTS.upper);
  });

  it("refuses before the Oracle is confirmed", () => {
    const run = { ...confirmedRun(), status: "scored" as const };
    expect(issueTicket(run, args, privateKey)).toEqual({
      ok: false,
      reason: "oracle-not-confirmed",
    });
  });

  it("refuses a held zone", () => {
    const run = confirmedRun();
    const held: DemoRun = {
      ...run,
      scores: run.scores.map((s) =>
        s.zoneId === "NOTO-SUZU"
          ? { ...s, priority: null, decision: { status: "held", missing: ["outage"] } }
          : s,
      ),
    };
    expect(issueTicket(held, args, privateKey)).toEqual({ ok: false, reason: "zone-not-granted" });
  });

  it("refuses when the ledger read-back differs from the score", () => {
    const run = confirmedRun();
    const bad: DemoRun = {
      ...run,
      oracle: run.oracle && {
        ...run.oracle,
        readBack: [{ zoneId: "NOTO-SUZU", priority: 1 }],
      },
    };
    expect(issueTicket(bad, args, privateKey)).toEqual({ ok: false, reason: "oracle-mismatch" });
  });

  it("refuses an unknown zone and a past expiry", () => {
    expect(issueTicket(confirmedRun(), { ...args, zoneId: "ISH-KANAZAWA" }, privateKey)).toEqual({
      ok: false,
      reason: "zone-not-in-run",
    });
    expect(issueTicket(confirmedRun(), { ...args, expiresAt: NOW }, privateKey)).toEqual({
      ok: false,
      reason: "invalid-expiry",
    });
  });
});

describe("verifyTicket (offline)", () => {
  const issued = issueTicket(confirmedRun(), args, privateKey);
  const token = issued.ok ? issued.token : "";

  it("accepts a valid ticket at the right shop before expiry", () => {
    expect(verifyTicket(token, publicKey, { shop: SHOP, now: NOW + 10 }).ok).toBe(true);
  });

  it("rejects another shop", () => {
    expect(verifyTicket(token, publicKey, { shop: "rOther", now: NOW })).toEqual({
      ok: false,
      reason: "wrong-shop",
    });
  });

  it("rejects an expired ticket", () => {
    expect(verifyTicket(token, publicKey, { shop: SHOP, now: NOW + 3600 })).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("rejects a signature from a different key", () => {
    expect(verifyTicket(token, other.publicKey, { shop: SHOP, now: NOW })).toEqual({
      ok: false,
      reason: "bad-signature",
    });
  });

  it("rejects a tampered payload (amount raised)", () => {
    const [body, sig] = token.split(".") as [string, string];
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    const forged = Buffer.from(JSON.stringify({ ...payload, amount: "9999" })).toString(
      "base64url",
    );
    expect(verifyTicket(`${forged}.${sig}`, publicKey, { shop: SHOP, now: NOW })).toEqual({
      ok: false,
      reason: "bad-signature",
    });
  });

  it("rejects malformed tokens", () => {
    for (const bad of ["", "abc", "a.b.c", "x.y"]) {
      const r = verifyTicket(bad, publicKey, { shop: SHOP, now: NOW });
      expect(r.ok).toBe(false);
    }
  });
});
