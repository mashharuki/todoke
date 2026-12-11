import { describe, expect, it } from "vitest";
import { createEligibilityGate, registerHousehold } from "../../src/zk/eligibility";
import { Registry } from "../../src/zk/registry";
import type { RegistryStore } from "../../src/zk/registry-store";

/** A cheap stand-in for the Pedersen hash: these tests are about slots, not cryptography. */
const hash = async (inputs: bigint[]) => inputs.reduce((a, b) => (a * 31n + b) % 1_000_003n, 7n);
const ZONE = 17205n;

/** Runs against every RegistryStore implementation (memory now, DynamoDB too). */
export function registryStoreContract(name: string, make: () => RegistryStore) {
  describe(`RegistryStore contract: ${name}`, () => {
    it("gives a slot to exactly one of 20 concurrent writers", async () => {
      const store = make();
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, i) => store.append(0, BigInt(i + 1))),
      );
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await store.leaves()).toHaveLength(1);
    });

    it("returns the leaves in slot order", async () => {
      const store = make();
      for (const slot of [2, 0, 1]) await store.append(slot, BigInt(100 + slot));
      expect(await store.leaves()).toEqual([100n, 101n, 102n]);
    });

    it("lets two processes register at once without losing a household", async () => {
      const store = make();
      // Two gates = two Lambda instances that only share the store.
      const gate = () =>
        createEligibilityGate({ registry: new Registry(hash), registryStore: store });
      const [a, b] = [gate(), gate()];
      const results = await Promise.all(
        Array.from({ length: 12 }, (_, i) => registerHousehold(i % 2 ? a : b, BigInt(i + 1), ZONE)),
      );
      expect(results.every((r) => r !== undefined)).toBe(true);
      const leaves = await store.leaves();
      expect(leaves).toHaveLength(12);
      expect(new Set(leaves).size).toBe(12);
      expect(new Set(results.map((r) => r?.index)).size).toBe(12); // each got its own slot
    });

    it("refuses the same household twice, whichever process asks", async () => {
      const store = make();
      const gate = () =>
        createEligibilityGate({ registry: new Registry(hash), registryStore: store });
      expect(await registerHousehold(gate(), 5n, ZONE)).toBeDefined();
      expect(await registerHousehold(gate(), 5n, ZONE)).toBeUndefined();
      expect(await store.leaves()).toHaveLength(1);
    });
  });
}
