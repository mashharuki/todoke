import type { DatasetId } from "@todoke/shared";
import type { SourcePage } from "./verify";

/**
 * Fixed source text for the demo datasets: the water-outage table of the Cabinet Office report
 * (as of 2024-01-03, "current" column, approximate). The counts match `oracle/datasets.ts`.
 * This is a transcription of the table rows for replay, not a copy of the report's layout.
 */
const HEADER: SourcePage = {
  page: 1,
  text: "令和6年能登半島地震 被害状況（1月3日分）の断水に関する表\n断水戸数（現在）は約の概数\n",
};

const SUZU_ROW = "石川県 珠洲市 約4,800";
const WAJIMA_ROW = "石川県 輪島市 約10,000";

export const SOURCE_PAGES: Record<DatasetId, SourcePage[]> = {
  "noto-full-v1": [HEADER, { page: 2, text: `${SUZU_ROW}\n${WAJIMA_ROW}\n` }],
  // Demo assumption (see datasets.ts): Wajima's report is missing from the source.
  "noto-missing-v1": [HEADER, { page: 2, text: `${SUZU_ROW}\n` }],
};
