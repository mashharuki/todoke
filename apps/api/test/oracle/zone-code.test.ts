import { describe, expect, it } from "vitest";
import { currencyCodeToZone, zoneToCurrencyCode } from "../../src/oracle/zone-code";

describe("zone currency code", () => {
  it("encodes ASCII into a 20-byte (40 hex) code, zero padded", () => {
    // "NOTO-SUZU" = 4E 4F 54 4F 2D 53 55 5A 55
    expect(zoneToCurrencyCode("NOTO-SUZU")).toBe("4E4F544F2D53555A550000000000000000000000");
    expect(zoneToCurrencyCode("NOTO-SUZU")).toHaveLength(40);
  });

  it("never starts with 0x00 (that prefix is reserved for standard currency codes)", () => {
    for (const z of ["NOTO-SUZU", "NOTO-WAJIMA", "ISH-KANAZAWA"] as const) {
      expect(zoneToCurrencyCode(z).startsWith("00")).toBe(false);
    }
  });

  it("round-trips known zones, case-insensitively", () => {
    expect(currencyCodeToZone(zoneToCurrencyCode("NOTO-WAJIMA").toLowerCase())).toBe("NOTO-WAJIMA");
  });

  it("returns undefined for unknown codes", () => {
    expect(currencyCodeToZone("SCR")).toBeUndefined();
  });
});
