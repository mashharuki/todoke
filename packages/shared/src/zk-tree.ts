import { REGISTRY_DEPTH } from "./zk";

/**
 * The household registry, as the circuit sees it (`circuits/eligibility/src/main.nr`).
 * The hash is injected: the API and the browser both pass Barretenberg's Pedersen hash
 * (separator 0), which is what Noir's `std::hash::pedersen_hash` computes. Tests check the
 * results against the values `nargo` prints.
 */
export type Hash = (inputs: bigint[]) => Promise<bigint>;

// Domain tags: the same values as the circuit. Each use of the hash has its own.
const DOM_COMMIT = 1n;
const DOM_LEAF = 2n;
const DOM_NODE = 3n;
const DOM_NULLIFIER = 4n;

export const commitmentOf = (secret: bigint, hash: Hash): Promise<bigint> =>
  hash([DOM_COMMIT, secret]);

export const leafOf = (commitment: bigint, zoneCode: bigint, hash: Hash): Promise<bigint> =>
  hash([DOM_LEAF, commitment, zoneCode]);

export const nullifierOf = (secret: bigint, scope: bigint, hash: Hash): Promise<bigint> =>
  hash([DOM_NULLIFIER, secret, scope]);

/** zeros[h] = root of an empty subtree of height h (an empty slot is 0). */
async function zeros(hash: Hash): Promise<bigint[]> {
  const z: bigint[] = [0n];
  for (let h = 1; h < REGISTRY_DEPTH; h++) {
    z.push(await hash([DOM_NODE, z[h - 1] as bigint, z[h - 1] as bigint]));
  }
  return z;
}

/** Every level of the tree: levels[0] are the leaves, levels[REGISTRY_DEPTH] holds the root. */
async function levels(leaves: readonly bigint[], hash: Hash): Promise<bigint[][]> {
  const z = await zeros(hash);
  const out: bigint[][] = [[...leaves]];
  for (let h = 0; h < REGISTRY_DEPTH; h++) {
    const current = out[h] as bigint[];
    const next: bigint[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const right = i + 1 < current.length ? (current[i + 1] as bigint) : (z[h] as bigint);
      next.push(await hash([DOM_NODE, current[i] as bigint, right]));
    }
    // No leaves at all: the node above two empty slots.
    if (next.length === 0) next.push(await hash([DOM_NODE, z[h] as bigint, z[h] as bigint]));
    out.push(next);
  }
  return out;
}

export async function merkleRoot(leaves: readonly bigint[], hash: Hash): Promise<bigint> {
  return ((await levels(leaves, hash))[REGISTRY_DEPTH] as bigint[])[0] as bigint;
}

export type MerklePath = { indices: boolean[]; siblings: bigint[] };

/** `indices[h]` is true when the running node is the RIGHT child at level h. */
export async function merklePath(
  leaves: readonly bigint[],
  index: number,
  hash: Hash,
): Promise<MerklePath> {
  if (!Number.isInteger(index) || index < 0 || index >= leaves.length) {
    throw new RangeError(`no such slot: ${index}`);
  }
  const z = await zeros(hash);
  const all = await levels(leaves, hash);
  const indices: boolean[] = [];
  const siblings: bigint[] = [];
  let position = index;
  for (let h = 0; h < REGISTRY_DEPTH; h++) {
    indices.push((position & 1) === 1);
    siblings.push(((all[h] as bigint[])[position ^ 1] ?? z[h]) as bigint);
    position >>= 1;
  }
  return { indices, siblings };
}
