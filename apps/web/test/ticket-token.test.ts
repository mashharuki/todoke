import { describe, expect, it } from "vitest";
import { verifyTicketToken } from "../src/offline/ticket-token";
import { NOW, newKeys, payload, SHOP, signToken } from "./helpers";

describe("verifyTicketToken (offline, WebCrypto)", () => {
  it("accepts a valid pass at the right shop before expiry", async () => {
    const { signer, publicKeySpki } = await newKeys();
    const token = await signToken(payload(), signer);
    const r = await verifyTicketToken(token, publicKeySpki, { shop: SHOP, now: NOW + 10 });
    expect(r).toMatchObject({ ok: true, payload: { ticketId: "t-1", amount: "10" } });
  });

  it("rejects another shop and an expired pass", async () => {
    const { signer, publicKeySpki } = await newKeys();
    const token = await signToken(payload(), signer);
    expect(await verifyTicketToken(token, publicKeySpki, { shop: "rOther", now: NOW })).toEqual({
      ok: false,
      reason: "wrong-shop",
    });
    expect(await verifyTicketToken(token, publicKeySpki, { shop: SHOP, now: NOW + 3600 })).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("rejects a signature from another key and a tampered amount", async () => {
    const a = await newKeys();
    const b = await newKeys();
    const token = await signToken(payload(), a.signer);
    expect(await verifyTicketToken(token, b.publicKeySpki, { shop: SHOP, now: NOW })).toEqual({
      ok: false,
      reason: "bad-signature",
    });
    const [, sig] = token.split(".") as [string, string];
    const forgedBody = btoa(JSON.stringify(payload({ amount: "9999" })))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "");
    expect(
      await verifyTicketToken(`${forgedBody}.${sig}`, a.publicKeySpki, { shop: SHOP, now: NOW }),
    ).toEqual({ ok: false, reason: "bad-signature" });
  });

  it("rejects malformed tokens and a validly signed but invalid payload", async () => {
    const { signer, publicKeySpki } = await newKeys();
    for (const bad of ["", "abc", "a.b.c", "x.y"]) {
      const r = await verifyTicketToken(bad, publicKeySpki, { shop: SHOP, now: NOW });
      expect(r.ok).toBe(false);
    }
    const token = await signToken({ ...payload(), amount: "-5" }, signer);
    expect(await verifyTicketToken(token, publicKeySpki, { shop: SHOP, now: NOW })).toEqual({
      ok: false,
      reason: "malformed",
    });
  });
});
