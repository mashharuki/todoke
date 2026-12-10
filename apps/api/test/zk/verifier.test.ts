import { readFileSync } from "node:fs";
import { toHexField } from "@todoke/shared";
import { afterAll, describe, expect, it } from "vitest";
import { closeBarretenberg } from "../../src/zk/registry";
import {
  checkPublicInputs,
  type ExpectedInputs,
  verifyEligibilityProof,
} from "../../src/zk/verifier";

afterAll(closeBarretenberg);

/**
 * A real proof made by the `bb` 6.0.0 CLI from circuits/eligibility (`nargo execute`, `bb prove`),
 * so this checks that bb.js 6.0.0 accepts what the CLI produces and rejects tampering.
 * Regenerate with `pnpm zk:fixture` after changing the circuit.
 */
const proof = new Uint8Array(readFileSync(new URL("./fixtures/proof.bin", import.meta.url)));
const raw = readFileSync(new URL("./fixtures/public_inputs.bin", import.meta.url));
const publicInputs = Array.from(
  { length: raw.length / 32 },
  (_, i) => `0x${raw.subarray(i * 32, (i + 1) * 32).toString("hex")}`,
);

const expected: ExpectedInputs = {
  registry_root: 0x2b7f5ac35c4ba33618f51620fb1ddf48da4c2c25d5ce16dfb446f59812d7bc46n,
  zone_code: 17205n,
  scope: 0xaaaan,
  context: 0xc0den,
};

describe("verifyEligibilityProof", () => {
  it("accepts the CLI-made proof", async () => {
    expect(publicInputs).toHaveLength(5);
    expect(await verifyEligibilityProof(proof, publicInputs)).toBe(true);
  });

  it("rejects different public inputs for the same proof", async () => {
    for (let i = 0; i < 5; i++) {
      const altered = [...publicInputs];
      altered[i] = toHexField(BigInt(altered[i] as string) + 1n);
      expect(await verifyEligibilityProof(proof, altered), `input ${i}`).toBe(false);
    }
  });

  it("rejects a tampered proof, a truncated proof, and a wrong input count", async () => {
    const flipped = Uint8Array.from(proof);
    flipped[100] = (flipped[100] ?? 0) ^ 1;
    expect(await verifyEligibilityProof(flipped, publicInputs)).toBe(false);
    expect(await verifyEligibilityProof(proof.slice(0, 500), publicInputs)).toBe(false);
    expect(await verifyEligibilityProof(proof, publicInputs.slice(0, 4))).toBe(false);
  });
});

describe("checkPublicInputs", () => {
  it("returns the nullifier when everything is as expected", () => {
    const r = checkPublicInputs(publicInputs, expected);
    expect(r).toEqual({
      ok: true,
      nullifier: 0x1ac2598414158a030f1633916a32335ba0cb89125dc34f648b868c1392c79806n,
    });
  });

  it("names the first input that differs from what the verifier expects", () => {
    expect(checkPublicInputs(publicInputs, { ...expected, registry_root: 1n })).toEqual({
      ok: false,
      mismatch: "registry_root",
    });
    expect(checkPublicInputs(publicInputs, { ...expected, zone_code: 17204n })).toEqual({
      ok: false,
      mismatch: "zone_code",
    });
    expect(checkPublicInputs(publicInputs, { ...expected, scope: 2n })).toEqual({
      ok: false,
      mismatch: "scope",
    });
    expect(checkPublicInputs(publicInputs, { ...expected, context: 3n })).toEqual({
      ok: false,
      mismatch: "context",
    });
  });

  it("rejects malformed values", () => {
    const bad = [...publicInputs];
    bad[4] = "not-hex";
    expect(checkPublicInputs(bad, expected)).toEqual({ ok: false, mismatch: "nullifier" });
    expect(checkPublicInputs(publicInputs.slice(0, 2), expected).ok).toBe(false);
  });
});
