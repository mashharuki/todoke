import { describe, expect, it } from "vitest";
import {
  type ExtractedOutageRow,
  normalize,
  numbersIn,
  resolveOutage,
  type SourcePage,
  verifyRow,
} from "../../src/extraction/verify";

// Synthetic text shaped like a water-outage table (not the real report).
const pages: SourcePage[] = [
  {
    page: 3,
    text: "断水の状況\n石川県 珠洲市 約4,800 戸\n石川県 輪島市 約１０，０００ 戸\n",
  },
];

const suzu: ExtractedOutageRow = {
  city: "珠洲市",
  outageHouseholds: 4800,
  page: 3,
  quote: "珠洲市 約4,800 戸",
};

describe("normalize / numbersIn", () => {
  it("folds full-width digits and drops whitespace", () => {
    expect(normalize("約１０，０００ 戸")).toBe("約10,000戸");
  });
  it("reads numbers with thousands separators", () => {
    expect(numbersIn("約1,2００戸 と 5")).toEqual([1200, 5]);
  });
});

describe("verifyRow", () => {
  it("accepts a row whose quote is verbatim, names the city, and holds the value", () => {
    expect(verifyRow(suzu, pages).ok).toBe(true);
  });

  it("accepts full-width numbers in the source", () => {
    const wajima = {
      ...suzu,
      city: "輪島市",
      outageHouseholds: 10000,
      quote: "輪島市 約１０，０００ 戸",
    };
    expect(verifyRow(wajima, pages).ok).toBe(true);
  });

  it("rejects a hallucinated value", () => {
    const r = verifyRow({ ...suzu, outageHouseholds: 4000 }, pages);
    expect(r).toMatchObject({ ok: false, reason: "value-not-in-quote" });
  });

  it("rejects a quote that is not on the claimed page", () => {
    const r = verifyRow({ ...suzu, quote: "珠洲市 約4,900 戸" }, pages);
    expect(r).toMatchObject({ ok: false, reason: "quote-not-in-page" });
  });

  it("rejects a wrong page number", () => {
    expect(verifyRow({ ...suzu, page: 9 }, pages)).toMatchObject({
      ok: false,
      reason: "city-not-in-page",
    });
  });

  it("rejects a quote that borrows another city's line", () => {
    const r = verifyRow(
      { ...suzu, quote: "輪島市 約１０，０００ 戸", outageHouseholds: 10000 },
      pages,
    );
    expect(r).toMatchObject({ ok: false, reason: "city-not-in-quote" });
  });
});

describe("resolveOutage", () => {
  it("returns the verified value", () => {
    expect(resolveOutage("NOTO-SUZU", [suzu], pages)).toMatchObject({
      status: "verified",
      outageHouseholds: 4800,
    });
  });

  it("holds when the zone was not extracted", () => {
    expect(resolveOutage("NOTO-WAJIMA", [suzu], pages)).toEqual({
      status: "held",
      outageHouseholds: null,
      reason: "not-extracted",
    });
  });

  it("holds when the only row fails verification", () => {
    const bad = { ...suzu, outageHouseholds: 1 };
    expect(resolveOutage("NOTO-SUZU", [bad], pages)).toMatchObject({
      status: "held",
      reason: "value-not-in-quote",
    });
  });

  it("holds when verified rows disagree", () => {
    const multi: SourcePage[] = [{ page: 1, text: "珠洲市 約4,800 戸 / 珠洲市 約5,000 戸" }];
    const a = { ...suzu, page: 1, quote: "珠洲市 約4,800 戸" };
    const b = { ...suzu, page: 1, outageHouseholds: 5000, quote: "珠洲市 約5,000 戸" };
    expect(resolveOutage("NOTO-SUZU", [a, b], multi)).toMatchObject({
      status: "held",
      reason: "conflict",
    });
  });

  it("holds a zone with no known city name", () => {
    expect(resolveOutage("NOTO-SUZU", [], pages).status).toBe("held");
  });
});
