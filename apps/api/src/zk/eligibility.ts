import { contextFor, scopeFor, toHexField, type ZoneId, zoneCodeOf } from "@todoke/shared";
import { MemoryNullifierStore, type NullifierStore } from "./nullifier-store";
import { Registry } from "./registry";
import type { RegistryStore } from "./registry-store";
import { checkPublicInputs, verifyEligibilityProof } from "./verifier";

/** Registry, proof verifier and the nullifiers already used (one per household per run). */
export type EligibilityGate = {
  registry: Registry;
  verify: (proof: Uint8Array, publicInputs: string[]) => Promise<boolean>;
  nullifiers: NullifierStore;
  /** Keeps the leaves between requests. Without it the registry lives in this process only. */
  registryStore?: RegistryStore;
};

export function createEligibilityGate(
  overrides: Partial<
    Pick<EligibilityGate, "registry" | "verify" | "nullifiers" | "registryStore">
  > = {},
): EligibilityGate {
  return {
    registry: overrides.registry ?? new Registry(),
    verify: overrides.verify ?? verifyEligibilityProof,
    nullifiers: overrides.nullifiers ?? new MemoryNullifierStore(),
    registryStore: overrides.registryStore,
  };
}

/** Loads the stored leaves into the registry (a request may run in a fresh process). */
export async function syncRegistry(gate: EligibilityGate): Promise<void> {
  if (gate.registryStore) gate.registry.restore(await gate.registryStore.leaves());
}

/** Each lost race means another registrar took the slot, so this bounds the registrars at once. */
const MAX_REGISTER_ATTEMPTS = 32;

/**
 * Registers a household. Undefined when it is already in for this zone or the tree is full.
 * With a store, the slot is written atomically; if another registrar took it first, this reloads
 * and tries the next slot.
 */
export async function registerHousehold(
  gate: EligibilityGate,
  commitment: bigint,
  zoneCode: bigint,
): Promise<{ index: number; leaf: bigint } | undefined> {
  for (let attempt = 0; attempt < MAX_REGISTER_ATTEMPTS; attempt++) {
    await syncRegistry(gate);
    const added = await gate.registry.add(commitment, zoneCode);
    if (!added || !gate.registryStore) return added;
    if (await gate.registryStore.append(added.index, added.leaf)) return added;
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 30));
  }
  throw new Error("registry is busy: try again");
}

export type EligibilityRefusal =
  | "invalid_proof"
  | "proof_inputs_mismatch"
  | "household_already_claimed";

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Decides whether a proof entitles the requester to a pass for this run, zone and shop.
 * On success the household's nullifier is RESERVED atomically (two concurrent requests cannot
 * both pass). The caller then `confirmClaim`s it once the pass exists, or `releaseClaim`s it if
 * issuing the pass fails. An abandoned reservation expires by itself.
 */
export async function claimEligibility(
  gate: EligibilityGate,
  request: {
    runId: string;
    zoneId: ZoneId;
    shop: string;
    proof: { proof: string; publicInputs: string[] };
  },
): Promise<
  { ok: true; nullifier: string; claimId: string } | { ok: false; reason: EligibilityRefusal }
> {
  if (!BASE64.test(request.proof.proof)) return { ok: false, reason: "invalid_proof" };
  const proofBytes = new Uint8Array(Buffer.from(request.proof.proof, "base64"));

  await syncRegistry(gate);
  if (!(await gate.verify(proofBytes, request.proof.publicInputs))) {
    return { ok: false, reason: "invalid_proof" };
  }
  // A valid proof only says "true for SOME public inputs": compare them with what we expect.
  const checked = checkPublicInputs(request.proof.publicInputs, {
    registry_root: await gate.registry.root(),
    zone_code: zoneCodeOf(request.zoneId),
    scope: await scopeFor(request.runId),
    context: await contextFor(request),
  });
  if (!checked.ok) return { ok: false, reason: "proof_inputs_mismatch" };

  const nullifier = toHexField(checked.nullifier);
  const reservation = await gate.nullifiers.reserve(nullifier);
  if (!reservation.ok) return { ok: false, reason: "household_already_claimed" };
  return { ok: true, nullifier, claimId: reservation.claimId };
}

export const confirmClaim = (gate: EligibilityGate, nullifier: string, claimId: string) =>
  gate.nullifiers.confirm(nullifier, claimId);

export const releaseClaim = (gate: EligibilityGate, nullifier: string, claimId: string) =>
  gate.nullifiers.release(nullifier, claimId);
