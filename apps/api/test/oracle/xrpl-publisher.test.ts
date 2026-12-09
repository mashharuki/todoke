import { describe, expect, it } from "vitest";
import { buildPriceDataSeries, decodeScore } from "../../src/oracle/xrpl-publisher";

describe("buildPriceDataSeries", () => {
  const series = buildPriceDataSeries([
    { zoneId: "NOTO-SUZU", priority: 97 },
    { zoneId: "NOTO-WAJIMA", priority: 100 },
  ]);

  it("encodes priority × 10 as a hex UInt64 string", () => {
    expect(series.map((p) => p.PriceData.AssetPrice)).toEqual(["3ca", "3e8"]); // 970, 1000
  });

  it("uses the zone currency code and SCR", () => {
    expect(series[0]?.PriceData).toMatchObject({
      BaseAsset: "4E4F544F2D53555A550000000000000000000000",
      QuoteAsset: "SCR",
    });
  });

  it("uses Scale 1 (Scale 0 is rejected by rippled; xrpl.js requires it alongside AssetPrice)", () => {
    for (const p of series) expect(p.PriceData.Scale).toBe(1);
  });

  it("round-trips through decodeScore", () => {
    expect(decodeScore("3ca", 1)).toBe(97);
    expect(decodeScore("3e8", 1)).toBe(100);
    expect(decodeScore("61", undefined)).toBe(97); // absent Scale means 0
  });
});
