/**
 * Where the registry's leaves are kept between requests (Lambda has no memory to rely on).
 * `append` is the atomic step: of several registrars writing the same slot, exactly one wins, so
 * the leaves always form one sequence and the Merkle root is well defined.
 */
export interface RegistryStore {
  /** Every leaf in slot order. */
  leaves(): Promise<bigint[]>;
  /** Writes `leaf` into `slot`. False when the slot is already taken. */
  append(slot: number, leaf: bigint): Promise<boolean>;
}

export class MemoryRegistryStore implements RegistryStore {
  private readonly slots = new Map<number, bigint>();

  async leaves(): Promise<bigint[]> {
    return [...this.slots.entries()].sort(([a], [b]) => a - b).map(([, leaf]) => leaf);
  }

  async append(slot: number, leaf: bigint): Promise<boolean> {
    if (this.slots.has(slot)) return false;
    this.slots.set(slot, leaf);
    return true;
  }
}
