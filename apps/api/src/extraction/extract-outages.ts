import type { DatasetId, OutageExtraction } from "@todoke/shared";
import { DATASETS } from "../oracle/datasets";
import type { ZoneObservation } from "../oracle/score";
import type { OutageExtractor } from "./bedrock-extractor";
import { SOURCE_PAGES } from "./source-documents";
import { type ExtractedOutageRow, resolveOutage } from "./verify";

/**
 * Replaces each zone's outage count with the AI-extracted value, but only when it
 * verifies against the source text. Anything else becomes `null` (score held).
 * An extractor failure holds every zone: a model outage must not invent values.
 */
export async function extractOutages(
  datasetId: DatasetId,
  extractor: OutageExtractor,
): Promise<{ observations: ZoneObservation[]; extraction: OutageExtraction[] }> {
  const pages = SOURCE_PAGES[datasetId];
  let rows: ExtractedOutageRow[] = [];
  let extractorError: string | undefined;
  try {
    rows = await extractor(pages);
  } catch (e) {
    extractorError = e instanceof Error ? e.name : "unknown";
  }

  const extraction: OutageExtraction[] = [];
  const observations = DATASETS[datasetId].observations.map((obs) => {
    const result = resolveOutage(obs.zoneId, rows, pages);
    if (result.status === "verified") {
      extraction.push({
        zoneId: obs.zoneId,
        status: "verified",
        outageHouseholds: result.outageHouseholds,
        source: { page: result.row.page, quote: result.row.quote },
      });
    } else {
      const reason = extractorError ? `extractor-error:${extractorError}` : result.reason;
      extraction.push({ zoneId: obs.zoneId, status: "held", outageHouseholds: null, reason });
    }
    return { ...obs, outageHouseholds: result.outageHouseholds };
  });
  return { observations, extraction };
}
