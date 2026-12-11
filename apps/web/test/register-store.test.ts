import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import { toMicro } from "../src/offline/amount";
import { RegisterStore } from "../src/offline/register-store";
import { NOW, payload } from "./helpers";

let n = 0;
const open = () => RegisterStore.open(`test-${n++}`);
const args = (receiptId: string, amount: string, now = NOW) => ({
  receiptId,
  amount,
  now,
  token: "signed-pass",
});

describe("RegisterStore.accept", () => {
  it("subtracts the balance and stores the receipt", async () => {
    const store = await open();
    const r = await store.accept(payload(), args("r1", "3"));
    expect(r).toMatchObject({
      ok: true,
      duplicate: false,
      receipt: { receiptId: "r1", amountMicro: toMicro("3"), balanceAfterMicro: toMicro("7") },
    });
    expect(await store.remaining(payload())).toBe(toMicro("7"));
    expect((await store.receipts()).map((x) => x.receiptId)).toEqual(["r1"]);
  });

  it("starts from the face value and keeps subtracting across purchases", async () => {
    const store = await open();
    expect(await store.remaining(payload())).toBe(toMicro("10"));
    await store.accept(payload(), args("r1", "4"));
    const r = await store.accept(payload(), args("r2", "6"));
    expect(r).toMatchObject({ ok: true, receipt: { balanceAfterMicro: 0n } });
  });

  it("rejects an amount above the balance and writes nothing", async () => {
    const store = await open();
    await store.accept(payload(), args("r1", "8"));
    const r = await store.accept(payload(), args("r2", "3"));
    expect(r).toEqual({ ok: false, reason: "insufficient-balance" });
    expect(await store.remaining(payload())).toBe(toMicro("2"));
    expect(await store.receipts()).toHaveLength(1);
  });

  it("rejects more than the face value of an unused pass, without creating state", async () => {
    const store = await open();
    expect(await store.accept(payload(), args("r1", "11"))).toEqual({
      ok: false,
      reason: "insufficient-balance",
    });
    expect(await store.receipts()).toHaveLength(0);
  });

  it("rejects zero, negative and malformed amounts", async () => {
    const store = await open();
    for (const amount of ["0", "-1", "abc", "1.1234567"]) {
      expect(await store.accept(payload(), args("r1", amount))).toEqual({
        ok: false,
        reason: "invalid-amount",
      });
    }
    expect(await store.receipts()).toHaveLength(0);
  });

  it("rejects fractions of the settlement unit and writes nothing", async () => {
    const store = await open();
    for (const amount of ["3.5", "0.000001", "2.999999"]) {
      expect(await store.accept(payload(), args("r1", amount))).toEqual({
        ok: false,
        reason: "not-whole-unit",
      });
    }
    expect(await store.receipts()).toHaveLength(0);
    expect(await store.remaining(payload())).toBe(toMicro("10"));
  });

  it("returns the stored receipt for a retried receiptId without subtracting twice", async () => {
    const store = await open();
    const first = await store.accept(payload(), args("r1", "3"));
    const retry = await store.accept(payload(), args("r1", "3", NOW + 99));
    expect(retry).toMatchObject({ ok: true, duplicate: true });
    expect(retry.ok && retry.receipt).toEqual(first.ok && first.receipt);
    expect(await store.remaining(payload())).toBe(toMicro("7"));
    expect(await store.receipts()).toHaveLength(1);
  });

  it("rejects a receiptId reused for a different amount or pass", async () => {
    const store = await open();
    await store.accept(payload(), args("r1", "3"));
    expect(await store.accept(payload(), args("r1", "4"))).toEqual({
      ok: false,
      reason: "receipt-conflict",
    });
    expect(await store.accept(payload({ ticketId: "t-2" }), args("r1", "3"))).toEqual({
      ok: false,
      reason: "receipt-conflict",
    });
    expect(await store.remaining(payload())).toBe(toMicro("7"));
  });

  it("serializes concurrent purchases: only what the balance allows is accepted", async () => {
    const store = await open();
    const results = await Promise.all([
      store.accept(payload(), args("a", "6")),
      store.accept(payload(), args("b", "6")),
      store.accept(payload(), args("c", "4")),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(2);
    const total = (await store.receipts()).reduce((sum, r) => sum + r.amountMicro, 0n);
    expect(total).toBeLessThanOrEqual(toMicro("10"));
    expect(total + (await store.remaining(payload()))).toBe(toMicro("10"));
  });

  it("keeps balances separate per pass and survives reopening the database", async () => {
    const name = `persist-${n++}`;
    const a = await RegisterStore.open(name);
    await a.accept(payload(), args("r1", "3"));
    await a.accept(payload({ ticketId: "t-2" }), args("r2", "1"));
    a.close();
    const b = await RegisterStore.open(name);
    expect(await b.remaining(payload())).toBe(toMicro("7"));
    expect(await b.remaining(payload({ ticketId: "t-2" }))).toBe(toMicro("9"));
    expect(await b.receipts()).toHaveLength(2);
  });
});

describe("RegisterStore atomicity", () => {
  it("rolls back the balance when storing the receipt fails", async () => {
    const store = await open();
    await store.accept(payload(), args("r1", "3"));

    // The receipt write fails after the balance was already updated in the same transaction.
    const spy = vi.spyOn(IDBObjectStore.prototype, "add").mockImplementation(() => {
      throw new Error("disk full");
    });
    await expect(store.accept(payload(), args("r2", "2"))).rejects.toThrow("disk full");
    spy.mockRestore();

    expect(await store.remaining(payload())).toBe(toMicro("7"));
    expect((await store.receipts()).map((r) => r.receiptId)).toEqual(["r1"]);
    // The register keeps working after the failure.
    expect(await store.accept(payload(), args("r2", "2"))).toMatchObject({ ok: true });
  });
});
