import { Barretenberg } from "@aztec-foundation/bb.js";
import {
  commitmentOf as commitment,
  fieldFromBytes,
  fieldToBytes,
  type Hash,
  leafOf as leaf,
  type MerklePath,
  merklePath,
  merkleRoot,
  nullifierOf as nullifier,
  REGISTRY_DEPTH,
} from "@todoke/shared";

/** Pedersen hash with separator 0 = Noir's `std::hash::pedersen_hash`. */
const pedersenHash: Hash = async (inputs) => {
  const api = await Barretenberg.initSingleton();
  const { hash } = await api.pedersenHash({ inputs: inputs.map(fieldToBytes), hashIndex: 0 });
  return fieldFromBytes(hash);
};

/** Releases the Barretenberg instance (tests and shutdown). */
export const closeBarretenberg = (): Promise<void> => Barretenberg.destroySingleton();

export const commitmentOf = (secret: bigint, hash: Hash = pedersenHash) => commitment(secret, hash);
export const leafOf = (c: bigint, zoneCode: bigint, hash: Hash = pedersenHash) =>
  leaf(c, zoneCode, hash);
export const nullifierOf = (secret: bigint, scope: bigint, hash: Hash = pedersenHash) =>
  nullifier(secret, scope, hash);

/** The household registry held by the registrar (the API operator in the hackathon build). */
export class Registry {
  private readonly leaves: bigint[] = [];
  private cachedRoot: bigint | undefined;

  constructor(private readonly hash: Hash = pedersenHash) {}

  get size(): number {
    return this.leaves.length;
  }

  /** The registered leaves in slot order (public: a household downloads them to build its path). */
  get leafList(): readonly bigint[] {
    return this.leaves;
  }

  /** Adds a household. Returns its slot, or undefined when the tree is full or it is already in. */
  async add(
    householdCommitment: bigint,
    zoneCode: bigint,
  ): Promise<{ index: number; leaf: bigint } | undefined> {
    if (this.leaves.length >= 2 ** REGISTRY_DEPTH) return undefined;
    const newLeaf = await leaf(householdCommitment, zoneCode, this.hash);
    if (this.leaves.includes(newLeaf)) return undefined;
    this.leaves.push(newLeaf);
    this.cachedRoot = undefined;
    return { index: this.leaves.length - 1, leaf: newLeaf };
  }

  /** Rebuilds the registry from saved leaves (after a restart). */
  restore(leaves: readonly bigint[]): void {
    this.leaves.length = 0;
    this.leaves.push(...leaves);
    this.cachedRoot = undefined;
  }

  async root(): Promise<bigint> {
    this.cachedRoot ??= await merkleRoot(this.leaves, this.hash);
    return this.cachedRoot;
  }

  /** Merkle path of a slot. Only for tests and tools: a household builds its own from `leafList`. */
  path(index: number): Promise<MerklePath> {
    return merklePath(this.leaves, index, this.hash);
  }
}
