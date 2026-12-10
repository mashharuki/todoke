import { describe, expect, it } from "vitest";
import { fromMicro, toMicro } from "../src/offline/amount";

describe("amount", () => {
  it("round-trips decimals exactly (no floating point)", () => {
    expect(toMicro("10")).toBe(10_000_000n);
    expect(toMicro("0.1") + toMicro("0.2")).toBe(toMicro("0.3"));
    expect(fromMicro(toMicro("2.5"))).toBe("2.5");
    expect(fromMicro(10_000_000n)).toBe("10");
    expect(fromMicro(1n)).toBe("0.000001");
  });

  it("rejects malformed amounts and more than 6 decimals", () => {
    for (const bad of ["", "-1", "1e3", "1.", ".5", "1.1234567", "abc", " 1"]) {
      expect(() => toMicro(bad)).toThrow(RangeError);
    }
  });
});
