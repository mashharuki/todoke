import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TicketPayload } from "@todoke/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import { loadTicketKeys } from "../../src/ticket/keys";
import { type ApplePassConfig, loadApplePassConfig } from "../../src/wallet/apple-pass";
import { signPass } from "../helpers/sign-pass";

const NOW = 1_800_000_000;

const payload: TicketPayload = {
  v: 1,
  ticketId: "11111111-2222-3333-4444-555555555555",
  runId: "run-1",
  oracleSnapshotId: "ABC@7",
  policyVersion: "v1",
  zoneId: "NOTO-SUZU",
  tier: "basic",
  asset: { currency: "RLUSD", issuer: "rIssuer" },
  amount: "10",
  shop: "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY",
  issuedAt: NOW,
  expiresAt: NOW + 3600,
};

/** Throwaway self-signed certificates: enough to sign a pass, not to open it on an iPhone. */
function selfSigned(dir: string, name: string): { cert: string; key: string } {
  const key = join(dir, `${name}.key`);
  const cert = join(dir, `${name}.pem`);
  execFileSync(
    "openssl",
    [
      ...["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2"],
      ...["-subj", `/CN=${name}`, "-keyout", key, "-out", cert],
    ],
    { stdio: "ignore" },
  );
  return { cert: readFileSync(cert, "utf8"), key: readFileSync(key, "utf8") };
}

const hasOpenssl = (() => {
  try {
    execFileSync("openssl", ["version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!hasOpenssl)("Apple Wallet pass", () => {
  let dir: string;
  let config: ApplePassConfig;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "todoke-wallet-"));
    const signer = selfSigned(dir, "signer");
    const wwdr = selfSigned(dir, "wwdr");
    config = {
      passTypeIdentifier: "pass.example.todoke",
      teamIdentifier: "TEAM123456",
      organizationName: "Todoke",
      certificates: { wwdr: wwdr.cert, signerCert: signer.cert, signerKey: signer.key },
    };
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const setup = (apple: ApplePassConfig | undefined) => {
    const ticketKeys = loadTicketKeys(undefined);
    const app = createApp({ ticketKeys, now: () => NOW, appleWallet: apple });
    const token = signPass(payload, ticketKeys.privateKey);
    const post = (body: string, contentType: string) =>
      app.request("/api/demo/passes/apple", {
        method: "POST",
        headers: { "Content-Type": contentType },
        body,
      });
    return { app, ticketKeys, token, post };
  };

  it("turns a genuine pass into a signed .pkpass carrying the same token as a QR", async () => {
    const { token, post } = setup(config);
    const res = await post(JSON.stringify({ token }), "application/json");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/vnd.apple.pkpass");

    const zip = Buffer.from(await res.arrayBuffer());
    // A pkpass is a zip (pass.json, images, manifest.json, signature); the entries are stored
    // uncompressed, so the content can be read straight out of the bytes.
    expect(zip.subarray(0, 2).toString()).toBe("PK");
    const text = zip.toString("latin1");
    expect(text).toContain("manifest.json");
    expect(text).toContain("signature");
    expect(text).toContain("PKBarcodeFormatQR");
    expect(text).toContain(token);
    expect(text).toContain("pass.example.todoke");
    expect(text).toContain(payload.ticketId);
  });

  it("accepts a plain HTML form post (what makes iOS offer Add to Wallet)", async () => {
    const { token, post } = setup(config);
    const res = await post(
      new URLSearchParams({ token }).toString(),
      "application/x-www-form-urlencoded",
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/vnd.apple.pkpass");
  });

  it("refuses a forged token, an expired pass and a missing token", async () => {
    const { token, post } = setup(config);
    const forged = `${token.split(".")[0]}.AAAA`;
    expect((await post(JSON.stringify({ token: forged }), "application/json")).status).toBe(400);
    expect((await post(JSON.stringify({}), "application/json")).status).toBe(400);

    const { ticketKeys } = setup(config);
    const app = createApp({ ticketKeys, now: () => NOW + 7200, appleWallet: config });
    const res = await app.request("/api/demo/passes/apple", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: signPass(payload, ticketKeys.privateKey) }),
    });
    expect(res.status).toBe(409);
  });

  it("answers 501 and reports apple:false when no signing setup is configured", async () => {
    const { app, token, post } = setup(undefined);
    expect((await post(JSON.stringify({ token }), "application/json")).status).toBe(501);
    const status = await app.request("/api/demo/wallet");
    expect(await status.json()).toEqual({ apple: false });
  });

  it("reports apple:true when configured", async () => {
    const { app } = setup(config);
    expect(await (await app.request("/api/demo/wallet")).json()).toEqual({ apple: true });
  });
});

describe("loadApplePassConfig", () => {
  const base = {
    APPLE_PASS_TYPE_ID: "pass.example.todoke",
    APPLE_TEAM_ID: "TEAM123456",
    APPLE_WWDR_CERT: "-----BEGIN CERTIFICATE-----\nx\n-----END CERTIFICATE-----",
    APPLE_PASS_CERT: Buffer.from(
      "-----BEGIN CERTIFICATE-----\ny\n-----END CERTIFICATE-----",
    ).toString("base64"),
    APPLE_PASS_KEY: "-----BEGIN PRIVATE KEY-----\nz\n-----END PRIVATE KEY-----",
  };

  it("is undefined unless every part is set", () => {
    expect(loadApplePassConfig({})).toBeUndefined();
    expect(loadApplePassConfig({ ...base, APPLE_PASS_KEY: undefined })).toBeUndefined();
  });

  it("takes PEM text as is and decodes base64 PEM", () => {
    const config = loadApplePassConfig(base);
    expect(config?.certificates.wwdr).toContain("BEGIN CERTIFICATE");
    expect(config?.certificates.signerCert).toContain("BEGIN CERTIFICATE");
    expect(config?.organizationName).toBe("Todoke");
  });
});
