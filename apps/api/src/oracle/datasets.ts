import type { DatasetId } from "@todoke/shared";
import type { ZoneObservation } from "./score";

/**
 * Fixed demo datasets (2024 Noto Peninsula earthquake, public data).
 * Values were cross-checked against the primary sources on 2026-12-09:
 * - shindo: JMA seismic intensity database (mainshock, max per city)
 * - outage: Cabinet Office report as of 2024-01-03 (water outage "current" column, approximate)
 * - terrain: GSI slope-failure/deposit GeoJSON ∩ MLIT N03 city boundary
 * - minTempC: JMA daily minimum temperature on 2024-01-03 (Suzu 4.8, Wajima 5.9)
 * The outage values are approximate ("約"); replaying fixed data, not live observation.
 */
export type Dataset = {
  id: DatasetId;
  description: string;
  observations: ZoneObservation[];
};

const full: ZoneObservation[] = [
  {
    zoneId: "NOTO-SUZU",
    shindo: "6強",
    outageHouseholds: 4800,
    terrainDamage: true,
    minTempC: 4.8,
  },
  {
    zoneId: "NOTO-WAJIMA",
    shindo: "7",
    outageHouseholds: 10000,
    terrainDamage: true,
    minTempC: 5.9,
  },
];

export const DATASETS: Record<DatasetId, Dataset> = {
  "noto-full-v1": {
    id: "noto-full-v1",
    description: "All required observations present for both zones.",
    observations: full,
  },
  "noto-missing-v1": {
    id: "noto-missing-v1",
    // Demo assumption: the water-outage report for Wajima is missing, so its additional grant is held.
    description: "Wajima's water-outage report is missing; its additional grant must be held.",
    observations: full.map((o) =>
      o.zoneId === "NOTO-WAJIMA" ? { ...o, outageHouseholds: null } : o,
    ),
  },
};
