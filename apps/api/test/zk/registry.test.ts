import { afterAll, describe, expect, it } from "vitest";
import {
  closeBarretenberg,
  commitmentOf,
  leafOf,
  nullifierOf,
  Registry,
} from "../../src/zk/registry";

afterAll(closeBarretenberg);

const ZONE_SUZU = 17205n;
const ZONE_WAJIMA = 17204n;
const SECRETS = { a: 0x1111n, b: 0x2222n, c: 0x3333n };

/**
 * Values printed by the circuit's own test (`nargo test --show-output print_sample_prover_toml`):
 * the registry has A and B in Suzu and C in Wajima, and these are the root and the path of slot 0.
 * If the TypeScript hash or tree differed from the Noir circuit, these would not match.
 */
const NOIR_ROOT = 0x2b7f5ac35c4ba33618f51620fb1ddf48da4c2c25d5ce16dfb446f59812d7bc46n;
const NOIR_SLOT0_SIBLINGS = [
  0x2c40abb185296e15eb3fd41aa2f56c7a9f629a85c6221866dcbc159bfc5c3ffcn,
  0x1b7587c371bc75133ad0bd323faa4fd658f5290cdd04bbde8258ad3c4e307de9n,
  0x108ea7ee38fedb11426e9ff138a7e4809b7406730bf09cc639c80d44e714b4cdn,
  0x18dfd55dcfa922d57e4cfefc2e9b620dc2ac31e52ba49776808db5bf8a9a4408n,
  0x10685b2f52ba90b5b49e366e26ac15b3ff726e70ce5142f81f3ff80630feb8d3n,
  0x219f9e77677c17ca803230b840f43deb88e124d08ad5d03cefb360c39571eff5n,
  0x1e4359e6c4a804d5105e35fe44fb222838eca17a3bb407dd97f899453752a69en,
  0x234c94459c1a0d3ce9e9d35be479cb2f25d002c33da7ec56fa24d5350e4c2c10n,
];
const NOIR_NULLIFIER_A_RUN1 = 0x1ac2598414158a030f1633916a32335ba0cb89125dc34f648b868c1392c79806n;

async function sampleRegistry() {
  const registry = new Registry();
  await registry.add(await commitmentOf(SECRETS.a), ZONE_SUZU);
  await registry.add(await commitmentOf(SECRETS.b), ZONE_SUZU);
  await registry.add(await commitmentOf(SECRETS.c), ZONE_WAJIMA);
  return registry;
}

describe("Registry matches the Noir circuit", () => {
  it("has the same root and Merkle path as nargo computed", async () => {
    const registry = await sampleRegistry();
    expect(await registry.root()).toBe(NOIR_ROOT);
    const path = await registry.path(0);
    expect(path.siblings).toEqual(NOIR_SLOT0_SIBLINGS);
    expect(path.indices).toEqual(Array(8).fill(false));
  });

  it("computes the same nullifier as the circuit's output", async () => {
    expect(await nullifierOf(SECRETS.a, 0xaaaan)).toBe(NOIR_NULLIFIER_A_RUN1);
  });

  it("derives the leaf from the commitment and the zone", async () => {
    const commitment = await commitmentOf(SECRETS.a);
    expect(await leafOf(commitment, ZONE_SUZU)).not.toBe(await leafOf(commitment, ZONE_WAJIMA));
  });
});

describe("Registry", () => {
  it("rejects the same household registered twice for the same zone", async () => {
    const registry = new Registry();
    const commitment = await commitmentOf(SECRETS.a);
    expect(await registry.add(commitment, ZONE_SUZU)).toMatchObject({ index: 0 });
    expect(await registry.add(commitment, ZONE_SUZU)).toBeUndefined();
    expect(registry.size).toBe(1);
  });

  it("changes the root when a household is added", async () => {
    const registry = new Registry();
    const empty = await registry.root();
    await registry.add(await commitmentOf(SECRETS.a), ZONE_SUZU);
    expect(await registry.root()).not.toBe(empty);
  });

  it("gives a path for every slot that leads to the root", async () => {
    const registry = await sampleRegistry();
    for (let i = 0; i < registry.size; i++) {
      const { indices, siblings } = await registry.path(i);
      expect(indices).toHaveLength(8);
      expect(siblings).toHaveLength(8);
    }
    await expect(registry.path(3)).rejects.toThrow(RangeError);
  });
});
