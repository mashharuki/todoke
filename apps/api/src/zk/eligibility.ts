import { contextFor, scopeFor, toHexField, type ZoneId, zoneCodeOf } from "@todoke/shared";
import { Registry } from "./registry";
import { checkPublicInputs, verifyEligibilityProof } from "./verifier";

/** Registry, proof verifier and the nullifiers already used. */
export type EligibilityGate = {
  registry: Registry;
  verify: (proof: Uint8Array, publicInputs: string[]) => Promise<boolean>;
  /** Hex nullifiers: one per household per run. */
  claimed: Set<string>;
};

export function createEligibilityGate(
  overrides: Partial<Pick<EligibilityGate, "registry" | "verify">> = {},
): EligibilityGate {
  return {
    registry: overrides.registry ?? new Registry(),
    verify: overrides.verify ?? verifyEligibilityProof,
    claimed: new Set(),
  };
}

export type EligibilityRefusal =
  | "invalid_proof"
  | "proof_inputs_mismatch"
  | "household_already_claimed";

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Decides whether a proof entitles the requester to a pass for this run, zone and shop.
 * On success the household's nullifier is RESERVED (synchronously, so two concurrent requests
 * cannot both pass); the caller must `releaseClaim` it if issuing the pass then fails.
 */
export async function claimEligibility(
  gate: EligibilityGate,
  request: {
    runId: string;
    zoneId: ZoneId;
    shop: string;
    proof: { proof: string; publicInputs: string[] };
  },
): Promise<{ ok: true; nullifier: string } | { ok: false; reason: EligibilityRefusal }> {
  if (!BASE64.test(request.proof.proof)) return { ok: false, reason: "invalid_proof" };
  const proofBytes = new Uint8Array(Buffer.from(request.proof.proof, "base64"));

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
  // No await between this check and the reservation.
  if (gate.claimed.has(nullifier)) return { ok: false, reason: "household_already_claimed" };
  gate.claimed.add(nullifier);
  return { ok: true, nullifier };
}

export function releaseClaim(gate: EligibilityGate, nullifier: string): void {
  gate.claimed.delete(nullifier);
}
