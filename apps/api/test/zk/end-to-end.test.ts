import { toHexField } from "@todoke/shared";
import { afterAll, describe, expect, it } from "vitest";
// The household-side prover (the code the browser runs), used here against the real API.
import {
  closeProver,
  commitmentFor,
  NotRegisteredError,
  proveEligibility,
} from "../../../web/src/zk/prover";
import { createApp } from "../../src/app";
import { MemoryRunStore } from "../../src/runs/store";
import { loadTicketKeys } from "../../src/ticket/keys";
import { createEligibilityGate } from "../../src/zk/eligibility";
import { closeBarretenberg } from "../../src/zk/registry";
import { confirmedRun } from "../helpers/confirmed-run";
import { jsonPoster } from "../helpers/http";

afterAll(async () => {
  await closeProver();
  await closeBarretenberg();
});

const NOW = 1_800_000_000;
const SHOP = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
const OTHER_SHOP = "rKF3D7HXmWbthDKkHARAQnzFAHPf15XwBF";
const HOUSEHOLD = 0xabc123n;
const NEIGHBOUR = 0xdef456n;
const STRANGER = 0x999999n;

/** Real circuit, real proofs, real verification. Proving takes a moment: generous timeouts. */
const T = 120_000;

async function setup() {
  const store = new MemoryRunStore();
  const run = confirmedRun(NOW);
  await store.save(run);
  const app = createApp({
    store,
    ticketKeys: loadTicketKeys(undefined),
    eligibility: createEligibilityGate(), // the real verifier
    now: () => NOW,
  });
  const post = jsonPoster(app);

  // Registration (peacetime): each household registers only its public commitment.
  for (const [secret, zoneId] of [
    [HOUSEHOLD, "NOTO-SUZU"],
    [NEIGHBOUR, "NOTO-SUZU"],
    [0x777777n, "NOTO-WAJIMA"],
  ] as const) {
    const res = await post("/api/demo/registry", {
      commitment: toHexField(await commitmentFor(secret)),
      zoneId,
    });
    expect(res.status).toBe(201);
  }
  // The household downloads the whole registry and builds its path locally.
  const listed = (await (await app.request("/api/demo/registry")).json()) as { leaves: string[] };
  const leaves = listed.leaves.map((l) => BigInt(l));

  const prove = (
    secret: bigint,
    over: { zoneId?: "NOTO-SUZU" | "NOTO-WAJIMA"; shop?: string } = {},
  ) =>
    proveEligibility({
      secret,
      zoneId: over.zoneId ?? "NOTO-SUZU",
      runId: run.runId,
      shop: over.shop ?? SHOP,
      leaves,
    });
  const issue = (
    proof: { proof: Uint8Array; publicInputs: string[] },
    request: { zoneId?: string; shop?: string } = {},
  ) =>
    post(`/api/demo/runs/${run.runId}/tickets`, {
      zoneId: request.zoneId ?? "NOTO-SUZU",
      shop: request.shop ?? SHOP,
      eligibility: {
        proof: Buffer.from(proof.proof).toString("base64"),
        publicInputs: proof.publicInputs,
      },
    });
  return { prove, issue };
}

describe("household proof, end to end (web prover -> real API verifier)", () => {
  it(
    "a registered household proves eligibility and receives a pass; it cannot claim twice",
    async () => {
      const { prove, issue } = await setup();
      const proof = await prove(HOUSEHOLD);

      const first = await issue(proof);
      expect(first.status).toBe(201);
      expect(await first.json()).toMatchObject({ payload: { zoneId: "NOTO-SUZU", shop: SHOP } });

      // The same proof again, and a fresh proof of the same household: both hit the nullifier.
      expect((await issue(proof)).status).toBe(409);
      expect((await issue(await prove(HOUSEHOLD))).status).toBe(409);

      // Another household of the same zone is a different person and gets its own pass.
      expect((await issue(await prove(NEIGHBOUR))).status).toBe(201);
    },
    T,
  );

  it(
    "a proof made for one shop does not work for another",
    async () => {
      const { prove, issue } = await setup();
      const forOtherShop = await prove(HOUSEHOLD, { shop: OTHER_SHOP });
      const res = await issue(forOtherShop, { shop: SHOP });
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ error: { code: "proof_inputs_mismatch" } });
    },
    T,
  );

  it(
    "a tampered proof is rejected",
    async () => {
      const { prove, issue } = await setup();
      const proof = await prove(HOUSEHOLD);
      const bytes = Uint8Array.from(proof.proof);
      bytes[200] = (bytes[200] ?? 0) ^ 1;
      const res = await issue({ ...proof, proof: bytes });
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ error: { code: "invalid_proof" } });
    },
    T,
  );

  it(
    "an unregistered household, or the wrong zone, cannot even build a proof",
    async () => {
      const { prove } = await setup();
      await expect(prove(STRANGER)).rejects.toBeInstanceOf(NotRegisteredError);
      // HOUSEHOLD is registered for Suzu only.
      await expect(prove(HOUSEHOLD, { zoneId: "NOTO-WAJIMA" })).rejects.toBeInstanceOf(
        NotRegisteredError,
      );
    },
    T,
  );
});
