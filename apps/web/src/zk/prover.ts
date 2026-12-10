import { Barretenberg, UltraHonkBackend } from "@aztec-foundation/bb.js";
import { Noir } from "@noir-lang/noir_js";
import {
  commitmentOf,
  contextFor,
  fieldFromBytes,
  fieldToBytes,
  type Hash,
  leafOf,
  merklePath,
  merkleRoot,
  scopeFor,
  toHexField,
  type ZoneId,
  zoneCodeOf,
} from "@todoke/shared";
import circuit from "../../../../packages/shared/zk/eligibility.json";

/**
 * Household-side proving. Everything the household's secret touches stays in this module and on
 * the household's device: the secret is a circuit input, never sent anywhere. This file has no
 * DOM dependency, so the same code runs in the browser and in Node tests.
 */

let apiPromise: Promise<Barretenberg> | undefined;
const barretenberg = () => {
  apiPromise ??= Barretenberg.new();
  return apiPromise;
};

/** Releases Barretenberg (worker threads). Call when the page is done proving, and in tests. */
export async function closeProver(): Promise<void> {
  if (!apiPromise) return;
  const api = await apiPromise;
  apiPromise = undefined;
  await api.destroy();
}

/** Pedersen hash with separator 0 = Noir's `std::hash::pedersen_hash`. */
const pedersen: Hash = async (inputs) => {
  const api = await barretenberg();
  const { hash } = await api.pedersenHash({ inputs: inputs.map(fieldToBytes), hashIndex: 0 });
  return fieldFromBytes(hash);
};

/** The household's public commitment, to be registered. Reveals nothing about the secret. */
export const commitmentFor = (secret: bigint): Promise<bigint> => commitmentOf(secret, pedersen);

export type EligibilityProof = { proof: Uint8Array; publicInputs: string[] };

export class NotRegisteredError extends Error {
  constructor() {
    super("This household is not in the registry for that zone");
    this.name = "NotRegisteredError";
  }
}

/**
 * Proves "I am a household registered for `zoneId`" for one issuance request.
 * `leaves` is the registry's leaf list (public, downloaded from the server), so the Merkle path
 * is built here and the server never learns which leaf is the household's.
 */
export async function proveEligibility(args: {
  secret: bigint;
  zoneId: ZoneId;
  runId: string;
  shop: string;
  leaves: readonly bigint[];
}): Promise<EligibilityProof> {
  const zoneCode = zoneCodeOf(args.zoneId);
  const leaf = await leafOf(await commitmentFor(args.secret), zoneCode, pedersen);
  const index = args.leaves.indexOf(leaf);
  if (index < 0) throw new NotRegisteredError();

  const { indices, siblings } = await merklePath(args.leaves, index, pedersen);
  const inputs = {
    secret: toHexField(args.secret),
    indices,
    siblings: siblings.map(toHexField),
    registry_root: toHexField(await merkleRoot(args.leaves, pedersen)),
    zone_code: toHexField(zoneCode),
    scope: toHexField(await scopeFor(args.runId)),
    _context: toHexField(await contextFor(args)),
  };

  const noir = new Noir(circuit as ConstructorParameters<typeof Noir>[0]);
  const { witness } = await noir.execute(inputs);
  const backend = new UltraHonkBackend(circuit.bytecode, await barretenberg());
  const { proof, publicInputs } = await backend.generateProof(witness);
  return { proof, publicInputs };
}
