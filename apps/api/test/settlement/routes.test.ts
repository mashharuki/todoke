import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import { RunStore } from "../../src/runs/store";
import { FundingStore } from "../../src/settlement/store";
import { loadTicketKeys } from "../../src/ticket/keys";
import { confirmedRun } from "../helpers/confirmed-run";
import { FakeLedger } from "../helpers/fake-ledger";

const NOW = 1_800_000_000;
const SHOP = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";

function setup(clock = { now: NOW }) {
  const runs = new RunStore();
  const run = confirmedRun(NOW);
  runs.save(run);
  const ledger = new FakeLedger();
  const app = createApp({
    store: runs,
    ticketKeys: loadTicketKeys(undefined),
    now: () => clock.now,
    settlement: { store: new FundingStore(), ledger, graceSeconds: 600 },
  });
  const post = (path: string, body: unknown) =>
    app.request(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const get = (path: string) => app.request(path);
  const issue = async (zoneId = "NOTO-SUZU") => {
    const res = await post(`/api/demo/runs/${run.runId}/tickets`, {
      zoneId,
      shop: SHOP,
      ttlSeconds: 3600,
    });
    return { res, body: (await res.json()) as { payload: { ticketId: string }; funding: string } };
  };
  /** Waits for a background job to reach a state. */
  const until = async (fn: () => Promise<boolean>) => {
    for (let i = 0; i < 100; i++) {
      if (await fn()) return;
      await new Promise((r) => setTimeout(r, 5));
    }
    throw new Error("timed out waiting for the background job");
  };
  return { app, run, ledger, post, get, issue, until, clock };
}

describe("funding on ticket issuance", () => {
  it("locks one Escrow per unit in the background and reports the progress", async () => {
    const { issue, get, until, ledger } = setup();
    const { res, body } = await issue();
    expect(res.status).toBe(201);
    expect(body.funding).toBe("pending");

    const url = `/api/demo/tickets/${body.payload.ticketId}/funding`;
    await until(
      async () => ((await (await get(url)).json()) as { funding: string }).funding === "funded",
    );
    const status = (await (await get(url)).json()) as { escrows: { source: string }[] };
    expect(status.escrows).toHaveLength(10);
    expect(ledger.created).toBe(10);
    expect(JSON.stringify(status)).not.toMatch(/seed|secret/i);
  });

  it("allows one funded pass per run and zone", async () => {
    const { issue } = setup();
    await issue();
    const again = await issue();
    expect(again.res.status).toBe(409);
    expect(again.body).toMatchObject({
      error: { code: "ticket_already_issued" },
    });
    expect((await issue("NOTO-WAJIMA")).res.status).toBe(201);
  });

  it("issues unfunded passes as before when settlement is not configured", async () => {
    const runs = new RunStore();
    const run = confirmedRun(NOW);
    runs.save(run);
    const app = createApp({ store: runs, now: () => NOW });
    const res = await app.request(`/api/demo/runs/${run.runId}/tickets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ zoneId: "NOTO-SUZU", shop: SHOP }),
    });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { funding: string }).funding).toBe("disabled");
    const off = await app.request("/api/demo/settlements", { method: "POST", body: "{}" });
    expect(off.status).toBe(503);
  });
});

describe("settlement and return", () => {
  async function fundedTicket() {
    const ctx = setup();
    const { body } = await ctx.issue();
    const ticketId = body.payload.ticketId;
    const url = `/api/demo/tickets/${ticketId}/funding`;
    await ctx.until(
      async () => ((await (await ctx.get(url)).json()) as { funding: string }).funding === "funded",
    );
    ctx.clock.now = NOW + 60; // past FinishAfter: the Escrows can be finished
    return { ...ctx, ticketId };
  }

  it("settles receipts once; a replay of the same receipt ID pays nothing more", async () => {
    const { post, get, until, ledger, ticketId } = await fundedTicket();
    const body = { receipts: [{ receiptId: "r1", ticketId, amount: "4" }] };
    const first = await post("/api/demo/settlements", body);
    expect(first.status).toBe(202);
    expect(await first.json()).toMatchObject({ accepted: ["r1"], rejected: [] });
    await until(async () => ledger.finished.length === 4);

    const status = (await (await get("/api/demo/receipts/r1")).json()) as {
      units: number;
      finished: number;
    };
    expect(status).toMatchObject({ units: 4, finished: 4 });

    const replay = await post("/api/demo/settlements", body);
    expect(await replay.json()).toMatchObject({ accepted: [], alreadySettled: ["r1"] });
    await new Promise((r) => setTimeout(r, 20));
    expect(ledger.finished).toHaveLength(4);
  });

  it("rejects what the funding cannot cover and validates input", async () => {
    const { post, ticketId } = await fundedTicket();
    const over = await post("/api/demo/settlements", {
      receipts: [{ receiptId: "r1", ticketId, amount: "11" }],
    });
    expect(await over.json()).toMatchObject({
      rejected: [{ receiptId: "r1", reason: "exceeds-funding" }],
    });
    for (const bad of [{}, { receipts: [] }, { receipts: [{ receiptId: "x" }] }]) {
      expect((await post("/api/demo/settlements", bad)).status).toBe(400);
    }
  });

  it("returns the unused units to the donors after the deadline, and settled ones stay paid", async () => {
    const { post, until, ledger, ticketId, clock, get } = await fundedTicket();
    await post("/api/demo/settlements", {
      receipts: [{ receiptId: "r1", ticketId, amount: "3" }],
    });
    await until(async () => ledger.finished.length === 3);

    const early = await post("/api/demo/settlements/expire", {});
    expect(await early.json()).toEqual({ due: 0 });

    clock.now = NOW + 3600 + 600; // pass expiry + grace
    const late = await post("/api/demo/settlements/expire", {});
    expect(await late.json()).toEqual({ due: 7 });
    await until(async () => ledger.cancelled.length === 7);

    const funding = (await (await get(`/api/demo/tickets/${ticketId}/funding`)).json()) as {
      escrows: { status: string; source: string }[];
    };
    expect(funding.escrows.filter((e) => e.status === "finished")).toHaveLength(3);
    expect(funding.escrows.filter((e) => e.status === "cancelled")).toHaveLength(7);
  });

  it("404s for unknown receipts and tickets", async () => {
    const { get } = setup();
    expect((await get("/api/demo/receipts/nope")).status).toBe(404);
    expect((await get("/api/demo/tickets/nope/funding")).status).toBe(404);
  });
});
