import { contextFor, scopeFor, toHexField, type ZoneId, zoneCodeOf } from "@todoke/shared";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import { MemoryRunStore } from "../../src/runs/store";
import { loadTicketKeys } from "../../src/ticket/keys";
import { createEligibilityGate } from "../../src/zk/eligibility";
import { closeBarretenberg, commitmentOf, nullifierOf } from "../../src/zk/registry";
import { confirmedRun } from "../helpers/confirmed-run";
import { jsonPoster } from "../helpers/http";

afterAll(closeBarretenberg);

const NOW = 1_800_000_000;
const SHOP = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
const OTHER_SHOP = "rKF3D7HXmWbthDKkHARAQnzFAHPf15XwBF";
const A = 0x1111n;
const B = 0x2222n;

async function setup(options: { verify?: (p: Uint8Array, i: string[]) => Promise<boolean> } = {}) {
  const store = new MemoryRunStore();
  const run = confirmedRun(NOW);
  await store.save(run);
  const gate = createEligibilityGate({ verify: options.verify ?? (async () => true) });
  const app = createApp({
    store,
    ticketKeys: loadTicketKeys(undefined),
    eligibility: gate,
    now: () => NOW,
  });
  const post = jsonPoster(app);
  const register = async (secret: bigint, zoneId: ZoneId = "NOTO-SUZU") =>
    post("/api/demo/registry", { commitment: toHexField(await commitmentOf(secret)), zoneId });

  /** The public inputs an honest prover's proof for this request would carry. */
  const publicInputsFor = async (
    secret: bigint,
    over: { zoneId?: ZoneId; shop?: string; runId?: string; root?: bigint } = {},
  ) => {
    const zoneId = over.zoneId ?? "NOTO-SUZU";
    const runId = over.runId ?? run.runId;
    return [
      toHexField(over.root ?? (await gate.registry.root())),
      toHexField(zoneCodeOf(zoneId)),
      toHexField(await scopeFor(runId)),
      toHexField(await contextFor({ runId, zoneId, shop: over.shop ?? SHOP })),
      toHexField(await nullifierOf(secret, await scopeFor(runId))),
    ];
  };
  const issue = (
    publicInputs: string[],
    request: { zoneId?: ZoneId; shop?: string; runId?: string } = {},
  ) =>
    post(`/api/demo/runs/${request.runId ?? run.runId}/tickets`, {
      zoneId: request.zoneId ?? "NOTO-SUZU",
      shop: request.shop ?? SHOP,
      eligibility: { proof: Buffer.from("proof-bytes").toString("base64"), publicInputs },
    });
  return { app, store, run, gate, post, register, publicInputsFor, issue };
}

describe("registry routes", () => {
  it("registers households and publishes the leaves and root", async () => {
    const { app, register } = await setup();
    const empty = (await (await app.request("/api/demo/registry")).json()) as {
      leaves: string[];
      root: string;
    };
    expect(empty.leaves).toEqual([]);

    const res = await register(A);
    expect(res.status).toBe(201);
    const added = (await res.json()) as { index: number; leaf: string; root: string };
    expect(added.index).toBe(0);
    expect(added.root).not.toBe(empty.root);

    const listed = (await (await app.request("/api/demo/registry")).json()) as {
      depth: number;
      leaves: string[];
      root: string;
    };
    expect(listed).toMatchObject({ depth: 8, leaves: [added.leaf], root: added.root });
  });

  it("rejects duplicates, malformed commitments and unknown zones", async () => {
    const { post, register } = await setup();
    expect((await register(A)).status).toBe(201);
    expect((await register(A)).status).toBe(409);
    for (const body of [
      { commitment: "0x", zoneId: "NOTO-SUZU" },
      { commitment: "12", zoneId: "NOTO-SUZU" },
      { commitment: `0x${"f".repeat(64)}`, zoneId: "NOTO-SUZU" }, // not below the field modulus
      { commitment: "0x1", zoneId: "NOWHERE" },
      { commitment: "0x1", zoneId: "NOTO-SUZU", extra: 1 },
    ]) {
      expect((await post("/api/demo/registry", body)).status).toBe(400);
    }
  });

  it("is off (503) when eligibility proofs are not enabled", async () => {
    const app = createApp();
    expect((await app.request("/api/demo/registry")).status).toBe(503);
  });
});

describe("a pass needs a valid eligibility proof", () => {
  it("issues a pass to a registered household and binds the household to one pass per run", async () => {
    const { register, publicInputsFor, issue } = await setup();
    await register(A);
    const inputs = await publicInputsFor(A);

    const first = await issue(inputs);
    expect(first.status).toBe(201);

    // The same household asking again, even for another shop, is refused.
    const again = await issue(await publicInputsFor(A, { shop: OTHER_SHOP }), { shop: OTHER_SHOP });
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ error: { code: "household_already_claimed" } });
  });

  it("lets several households in the same zone each get a pass", async () => {
    const { register, publicInputsFor, issue } = await setup();
    await register(A);
    await register(B);
    expect((await issue(await publicInputsFor(A))).status).toBe(201);
    expect((await issue(await publicInputsFor(B))).status).toBe(201);
  });

  it("requires a proof", async () => {
    const { post, run } = await setup();
    const res = await post(`/api/demo/runs/${run.runId}/tickets`, {
      zoneId: "NOTO-SUZU",
      shop: SHOP,
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "proof_required" } });
  });

  it("refuses a proof that does not verify", async () => {
    const { register, publicInputsFor, issue } = await setup({ verify: async () => false });
    await register(A);
    const res = await issue(await publicInputsFor(A));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: "invalid_proof" } });
  });

  it("refuses a valid proof whose public inputs are not about THIS request", async () => {
    const { register, publicInputsFor, issue, run, gate } = await setup();
    await register(A);

    const mismatches: [string, Promise<string[]>, Parameters<typeof issue>[1]?][] = [
      // proof for Wajima, request for Suzu: the zone is bound
      ["zone", publicInputsFor(A, { zoneId: "NOTO-WAJIMA" }), { zoneId: "NOTO-SUZU" }],
      // proof made for another shop (context) is useless for this one: no front-running
      ["shop", publicInputsFor(A, { shop: OTHER_SHOP }), { shop: SHOP }],
      // proof for another run (scope)
      ["run", publicInputsFor(A, { runId: `${run.runId}-other` }), {}],
      // an old registry version
      ["root", publicInputsFor(A, { root: (await gate.registry.root()) + 1n }), {}],
    ];
    for (const [name, inputs, request] of mismatches) {
      const res = await issue(await inputs, request);
      expect(res.status, name).toBe(403);
      expect(await res.json(), name).toMatchObject({ error: { code: "proof_inputs_mismatch" } });
    }
    // None of the refused attempts used up the household's claim.
    expect((await issue(await publicInputsFor(A))).status).toBe(201);
  });

  it("gives the claim back when the pass could not be issued, so the household can retry", async () => {
    const { register, publicInputsFor, issue, store, run } = await setup();
    await register(A);
    await store.save({ ...run, status: "scored" }); // the Oracle is not confirmed yet

    const inputs = await publicInputsFor(A);
    const refused = await issue(inputs);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: { code: "oracle_not_confirmed" } });

    await store.save(run);
    expect((await issue(inputs)).status).toBe(201);
  });

  it("lets only one of several simultaneous requests from the same household through", async () => {
    const { register, publicInputsFor, issue } = await setup({
      // Verification is asynchronous: both requests are in flight before either one finishes.
      verify: async () => {
        await new Promise((r) => setTimeout(r, 20));
        return true;
      },
    });
    await register(A);
    const inputs = await publicInputsFor(A);
    const statuses = (await Promise.all([issue(inputs), issue(inputs), issue(inputs)])).map(
      (r) => r.status,
    );
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(2);
  });

  it("rejects a malformed proof payload without calling the verifier", async () => {
    let called = false;
    const { register, publicInputsFor, post, run } = await setup({
      verify: async () => {
        called = true;
        return true;
      },
    });
    await register(A);
    const inputs = await publicInputsFor(A);
    const bad = await post(`/api/demo/runs/${run.runId}/tickets`, {
      zoneId: "NOTO-SUZU",
      shop: SHOP,
      eligibility: { proof: "not base64!!", publicInputs: inputs },
    });
    expect(bad.status).toBe(403);
    const short = await post(`/api/demo/runs/${run.runId}/tickets`, {
      zoneId: "NOTO-SUZU",
      shop: SHOP,
      eligibility: { proof: "AAAA", publicInputs: inputs.slice(0, 3) },
    });
    expect(short.status).toBe(400);
    expect(called).toBe(false);
  });
});
