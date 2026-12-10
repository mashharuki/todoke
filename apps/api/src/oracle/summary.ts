import { DEMO_POLICY } from "./policy";
import { scoreZone, type ZoneObservation } from "./score";

/** The comparable outcome of scoring one zone: the shape of `expected` in the shared vectors. */
export type ScoreSummary = {
  baseTotal: number | null;
  coldBonus: number | null;
  priority: number | null;
  /** held | ineligible | granted:basic | granted:upper | granted:upper-pending */
  decision: string;
  missing: string[];
};

/** Scores one set of observations and reduces the result to the vector format. */
export function summarizeScore(input: Omit<ZoneObservation, "zoneId">): ScoreSummary {
  const s = scoreZone({ zoneId: "NOTO-SUZU", ...input }, DEMO_POLICY);
  const d = s.decision;
  return {
    baseTotal: s.base.kind === "complete" ? s.base.total : null,
    coldBonus: s.coldBonus,
    priority: s.priority,
    decision: d.status === "granted" ? `granted:${d.tier}` : d.status,
    missing: d.status === "held" ? d.missing : [],
  };
}
