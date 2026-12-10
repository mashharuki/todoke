import { BN254_FR } from "@todoke/shared";
import { describe, expect, it } from "vitest";
import { getRegistry, registerHousehold, toBase64 } from "../src/api-client";
import { getHouseholdSecret } from "../src/zk/household-secret";
import { memoryStorage, recordingFetch } from "./helpers";

describe("household secret", () => {
  it("is created once, below the field modulus, and then stays the same", () => {
    const storage = memoryStorage();
    const first = getHouseholdSecret(storage);
    expect(first > 0n && first < BN254_FR).toBe(true);
    expect(getHouseholdSecret(storage)).toBe(first);
  });

  it("differs between devices", () => {
    expect(getHouseholdSecret(memoryStorage())).not.toBe(getHouseholdSecret(memoryStorage()));
  });

  it("replaces a corrupted saved value instead of using it", () => {
    const storage = memoryStorage();
    storage.setItem("todoke.householdSecret", "not hex!");
    const secret = getHouseholdSecret(storage);
    expect(secret > 0n).toBe(true);
    expect(getHouseholdSecret(storage)).toBe(secret);
  });
});

describe("toBase64", () => {
  it("round-trips bytes, including a proof-sized buffer (15 KB)", () => {
    const bytes = Uint8Array.from({ length: 14_656 }, (_, i) => (i * 31) % 256);
    const decoded = Uint8Array.from(atob(toBase64(bytes)), (c) => c.charCodeAt(0));
    expect(decoded).toEqual(bytes);
  });
});

describe("registry calls", () => {
  it("reads the registry and registers a commitment", async () => {
    const { seen, fetchFn } = recordingFetch({
      depth: 8,
      root: "0x1",
      leaves: [],
      index: 0,
      leaf: "0x2",
    });
    await getRegistry("http://api", fetchFn);
    await registerHousehold("http://api", { commitment: "0x1", zoneId: "NOTO-SUZU" }, fetchFn);
    expect(seen.map((s) => s.url)).toEqual([
      "http://api/api/demo/registry",
      "http://api/api/demo/registry",
    ]);
    expect(seen[1]?.body).toEqual({ commitment: "0x1", zoneId: "NOTO-SUZU" });
  });

  it("surfaces 503 (proofs off) as an error the screen can recognise", async () => {
    const fetchFn = (async () =>
      Response.json(
        { error: { code: "eligibility_disabled", message: "off" } },
        { status: 503 },
      )) as typeof fetch;
    await expect(getRegistry("http://api", fetchFn)).rejects.toMatchObject({ status: 503 });
  });
});
