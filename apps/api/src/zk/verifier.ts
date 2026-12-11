import { readFileSync } from "node:fs";
import { Barretenberg, UltraHonkBackend } from "@aztec-foundation/bb.js";
import { ELIGIBILITY_PUBLIC_INPUTS } from "@todoke/shared";

/**
 * Where the compiled circuit is: the repository by default, `ELIGIBILITY_CIRCUIT_PATH` in a bundle.
 * Read when first needed (not at import), so a Lambda can set the variable before any import runs.
 */
function loadCircuit(): { bytecode: string } {
  const path =
    process.env.ELIGIBILITY_CIRCUIT_PATH ??
    new URL("../../../../packages/shared/zk/eligibility.json", import.meta.url);
  return JSON.parse(readFileSync(path, "utf8")) as { bytecode: string };
}

let backend: Promise<UltraHonkBackend> | undefined;
function eligibilityBackend(): Promise<UltraHonkBackend> {
  backend ??= Barretenberg.initSingleton().then(
    (api) => new UltraHonkBackend(loadCircuit().bytecode, api),
  );
  return backend;
}

/**
 * Cryptographic check only: the proof is valid for SOME public inputs. The caller must then
 * compare those inputs with the values it expects (`checkPublicInputs`).
 */
export async function verifyEligibilityProof(
  proof: Uint8Array,
  publicInputs: string[],
): Promise<boolean> {
  if (publicInputs.length !== ELIGIBILITY_PUBLIC_INPUTS.length) return false;
  try {
    return await (await eligibilityBackend()).verifyProof({ proof, publicInputs });
  } catch {
    return false; // a malformed proof is a rejection, not a server error
  }
}

type PublicInputName = (typeof ELIGIBILITY_PUBLIC_INPUTS)[number];

/** What the verifier expects the proof to be about (all but the nullifier, which is an output). */
export type ExpectedInputs = Record<Exclude<PublicInputName, "nullifier">, bigint>;

const asBigint = (hex: string): bigint | undefined => {
  try {
    return BigInt(hex);
  } catch {
    return undefined;
  }
};

/**
 * Compares the proof's public inputs with the verifier's own expectations.
 * Returns the proof's nullifier when every input matches, or the name of the first mismatch.
 */
export function checkPublicInputs(
  publicInputs: string[],
  expected: ExpectedInputs,
): { ok: true; nullifier: bigint } | { ok: false; mismatch: PublicInputName } {
  for (const [i, name] of ELIGIBILITY_PUBLIC_INPUTS.entries()) {
    const value = asBigint(publicInputs[i] ?? "");
    if (value === undefined) return { ok: false, mismatch: name };
    if (name === "nullifier") continue;
    if (value !== expected[name]) return { ok: false, mismatch: name };
  }
  const nullifier = asBigint(publicInputs[ELIGIBILITY_PUBLIC_INPUTS.length - 1] ?? "");
  return nullifier === undefined ? { ok: false, mismatch: "nullifier" } : { ok: true, nullifier };
}
