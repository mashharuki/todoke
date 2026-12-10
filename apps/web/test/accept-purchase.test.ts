import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { acceptPurchase } from "../src/offline/accept-purchase";
import { loadPublicKey } from "../src/offline/key-cache";
import { RegisterStore } from "../src/offline/register-store";
import { memoryStorage, NOW, newKeys, payload, SHOP, signToken } from "./helpers";

let n = 0;
const open = () => RegisterStore.open(`flow-${n++}`);

describe("acceptPurchase", () => {
  it("verifies the pass, then subtracts and records the purchase", async () => {
    const { signer, publicKeySpki } = await newKeys();
    const token = await signToken(payload(), signer);
    const store = await open();
    const r = await acceptPurchase(store, ` ${token}\n`, publicKeySpki, {
      shop: SHOP,
      amount: "4",
      receiptId: "r1",
      now: NOW,
    });
    expect(r).toMatchObject({ ok: true, duplicate: false, remainingMicro: 6_000_000n });
  });

  it("does not touch the ledger when verification fails", async () => {
    const a = await newKeys();
    const b = await newKeys();
    const token = await signToken(payload(), a.signer);
    const store = await open();
    const base = { shop: SHOP, amount: "4", receiptId: "r1", now: NOW };
    expect(await acceptPurchase(store, token, b.publicKeySpki, base)).toEqual({
      ok: false,
      reason: "bad-signature",
    });
    expect(
      await acceptPurchase(store, token, a.publicKeySpki, { ...base, shop: "rOther" }),
    ).toEqual({ ok: false, reason: "wrong-shop" });
    expect(
      await acceptPurchase(store, token, a.publicKeySpki, { ...base, now: NOW + 3600 }),
    ).toEqual({ ok: false, reason: "expired" });
    expect(await store.receipts()).toHaveLength(0);
  });

  it("a retry with the same receiptId does not charge twice", async () => {
    const { signer, publicKeySpki } = await newKeys();
    const token = await signToken(payload(), signer);
    const store = await open();
    const args = { shop: SHOP, amount: "4", receiptId: "r1", now: NOW };
    await acceptPurchase(store, token, publicKeySpki, args);
    const retry = await acceptPurchase(store, token, publicKeySpki, args);
    expect(retry).toMatchObject({ ok: true, duplicate: true, remainingMicro: 6_000_000n });
    expect(await store.receipts()).toHaveLength(1);
  });

  it("passes through ledger refusals such as insufficient balance", async () => {
    const { signer, publicKeySpki } = await newKeys();
    const token = await signToken(payload(), signer);
    const store = await open();
    const r = await acceptPurchase(store, token, publicKeySpki, {
      shop: SHOP,
      amount: "11",
      receiptId: "r1",
      now: NOW,
    });
    expect(r).toEqual({ ok: false, reason: "insufficient-balance" });
  });
});

describe("loadPublicKey", () => {
  const memory = memoryStorage;
  const ok = (publicKey: string) =>
    (async () => Response.json({ algorithm: "ed25519", publicKey })) as typeof fetch;
  const down = (async () => {
    throw new TypeError("network down");
  }) as typeof fetch;

  it("fetches and saves the key online, then uses the saved key offline", async () => {
    const storage = memory();
    expect(await loadPublicKey("http://api", storage, ok("KEY1"))).toEqual({
      publicKey: "KEY1",
      source: "network",
    });
    expect(await loadPublicKey("http://api", storage, down)).toEqual({
      publicKey: "KEY1",
      source: "cache",
    });
  });

  it("returns undefined when offline and never fetched", async () => {
    expect(await loadPublicKey("http://api", memory(), down)).toBeUndefined();
  });

  it("ignores an unexpected response and keeps the saved key", async () => {
    const storage = memory();
    await loadPublicKey("http://api", storage, ok("KEY1"));
    const bad = (async () => Response.json({ algorithm: "rsa", publicKey: "X" })) as typeof fetch;
    expect(await loadPublicKey("http://api", storage, bad)).toEqual({
      publicKey: "KEY1",
      source: "cache",
    });
  });
});
