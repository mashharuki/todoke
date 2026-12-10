import type { ZoneId } from "@todoke/shared";

/** One page of the source report (plain text). `page` is 1-based. */
export type SourcePage = { page: number; text: string };

/** A row proposed by the extractor (AI). Nothing here is trusted until verified. */
export type ExtractedOutageRow = {
  /** City name as written in the source, e.g. "珠洲市". */
  city: string;
  /** Current number of households without water. */
  outageHouseholds: number;
  /** Page the extractor claims the row is on. */
  page: number;
  /** Verbatim line (or fragment) the extractor claims to have read the value from. */
  quote: string;
};

type RejectReason =
  | "city-not-in-page" // the city name does not appear on the claimed page
  | "quote-not-in-page" // the quote is not a verbatim fragment of the claimed page
  | "city-not-in-quote" // the quote does not mention the city
  | "value-not-in-quote"; // the number is not in the quote

export type RowVerification =
  | { ok: true; row: ExtractedOutageRow }
  | { ok: false; row: ExtractedOutageRow; reason: RejectReason };

/** City names per zone, as they appear in the Cabinet Office report. */
const ZONE_CITY: Partial<Record<ZoneId, string>> = {
  "NOTO-SUZU": "珠洲市",
  "NOTO-WAJIMA": "輪島市",
  "ISH-KANAZAWA": "金沢市",
};

/** Folds full-width digits / spaces / comma to ASCII and drops whitespace, so layout does not matter. */
export function normalize(text: string): string {
  return text
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[，、]/g, ",")
    .replace(/\s+/g, "");
}

/** All integers in `text`, with thousands separators removed ("約4,800" → 4800). */
export function numbersIn(text: string): number[] {
  const matches = normalize(text).match(/\d[\d,]*/g) ?? [];
  return matches.map((m) => Number(m.replaceAll(",", ""))).filter(Number.isFinite);
}

/**
 * Checks one extracted row against the original text. The row passes only if
 * the quote is verbatim on the claimed page, names the city, and contains the value.
 */
export function verifyRow(row: ExtractedOutageRow, pages: SourcePage[]): RowVerification {
  const reject = (reason: RejectReason): RowVerification => ({ ok: false, row, reason });
  const page = pages.find((p) => p.page === row.page);
  const pageText = normalize(page?.text ?? "");
  const city = normalize(row.city);
  const quote = normalize(row.quote);

  if (city === "" || !pageText.includes(city)) return reject("city-not-in-page");
  if (quote === "" || !pageText.includes(quote)) return reject("quote-not-in-page");
  if (!quote.includes(city)) return reject("city-not-in-quote");
  if (!numbersIn(row.quote).includes(row.outageHouseholds)) return reject("value-not-in-quote");
  return { ok: true, row };
}

export type OutageResult =
  | { status: "verified"; outageHouseholds: number; row: ExtractedOutageRow }
  | { status: "held"; outageHouseholds: null; reason: RejectReason | "not-extracted" | "conflict" };

/**
 * Picks the verified outage value for one zone. The score is held (value `null`)
 * when no row is extracted, none verifies, or verified rows disagree.
 */
export function resolveOutage(
  zoneId: ZoneId,
  rows: ExtractedOutageRow[],
  pages: SourcePage[],
): OutageResult {
  const city = ZONE_CITY[zoneId];
  if (!city) return { status: "held", outageHouseholds: null, reason: "not-extracted" };
  const mine = rows.filter((r) => normalize(r.city) === normalize(city));
  if (mine.length === 0) return { status: "held", outageHouseholds: null, reason: "not-extracted" };

  const results = mine.map((r) => verifyRow(r, pages));
  const ok = results.filter((r): r is Extract<RowVerification, { ok: true }> => r.ok);
  if (ok.length === 0) {
    const first = results[0];
    return {
      status: "held",
      outageHouseholds: null,
      reason: first && !first.ok ? first.reason : "not-extracted",
    };
  }
  const [head] = ok;
  if (!head || ok.some((r) => r.row.outageHouseholds !== head.row.outageHouseholds)) {
    return { status: "held", outageHouseholds: null, reason: "conflict" };
  }
  return { status: "verified", outageHouseholds: head.row.outageHouseholds, row: head.row };
}
