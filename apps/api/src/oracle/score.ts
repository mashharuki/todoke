import type { BaseScore, GrantDecision, RequiredInput, ZoneId, ZoneScore } from "@todoke/shared";
import { DEMO_POLICY, type Policy } from "./policy";

/** Maximum seismic intensity observed inside the zone. */
type Shindo = "7" | "6強" | "6弱" | "5強" | "5弱" | "5弱未満";

/**
 * Observations for one zone. `null` means "not observed" (missing), which is
 * different from a verified zero / "no damage confirmed within the survey range".
 */
export type ZoneObservation = {
  zoneId: ZoneId;
  shindo: Shindo | null;
  /** Current number of households without water. `0` is an explicit report of zero. */
  outageHouseholds: number | null;
  /** True when a damage polygon intersects the zone. False only when the survey covers the zone. */
  terrainDamage: boolean | null;
  /** Daily minimum temperature at the zone's representative station. */
  minTempC: number | null;
};

const SHINDO_POINTS: Record<Shindo, number> = {
  "7": 60,
  "6強": 55,
  "6弱": 45,
  "5強": 30,
  "5弱": 30,
  "5弱未満": 0,
};
const OUTAGE_POINTS = 25;
const TERRAIN_POINTS = 15;

/** Damage base score (max 60 + 25 + 15 = 100). Incomplete when any required input is missing. */
export function baseScore(obs: ZoneObservation): BaseScore {
  const missing: RequiredInput[] = [];
  if (obs.shindo === null) missing.push("shindo");
  if (obs.outageHouseholds === null) missing.push("outage");
  if (obs.terrainDamage === null) missing.push("terrain");
  if (obs.shindo === null || obs.outageHouseholds === null || obs.terrainDamage === null) {
    return { kind: "incomplete", missing };
  }
  if (!Number.isFinite(obs.outageHouseholds) || obs.outageHouseholds < 0) {
    throw new RangeError(`outageHouseholds must be a non-negative number: ${obs.outageHouseholds}`);
  }
  const breakdown = {
    shindo: SHINDO_POINTS[obs.shindo],
    outage: obs.outageHouseholds > 0 ? OUTAGE_POINTS : 0,
    terrain: obs.terrainDamage ? TERRAIN_POINTS : 0,
  };
  return {
    kind: "complete",
    total: breakdown.shindo + breakdown.outage + breakdown.terrain,
    breakdown,
  };
}

/** Cold bonus. `null` when the weather observation is missing. */
export function coldBonus(minTempC: number | null, policy: Policy = DEMO_POLICY): number | null {
  if (minTempC === null) return null;
  return minTempC < policy.coldThresholdC ? policy.coldBonusPoints : 0;
}

/**
 * Grant decision from a complete base score.
 * - Eligibility uses the base score only: the cold bonus never promotes an ineligible zone.
 * - With the weather missing, the upper tier is decided when it holds for any bonus (0..max);
 *   otherwise it is "upper-pending" while the basic grant still goes ahead.
 */
export function decideGrant(
  base: number,
  bonus: number | null,
  policy: Policy = DEMO_POLICY,
): Exclude<GrantDecision, { status: "held" }> {
  if (base < policy.eligibilityMin) return { status: "ineligible" };
  if (bonus === null) {
    if (base >= policy.upperTierMin) return { status: "granted", tier: "upper" };
    if (base + policy.coldBonusPoints < policy.upperTierMin)
      return { status: "granted", tier: "basic" };
    return { status: "granted", tier: "upper-pending" };
  }
  const priority = Math.min(policy.maxScore, base + bonus);
  return { status: "granted", tier: priority >= policy.upperTierMin ? "upper" : "basic" };
}

export function scoreZone(obs: ZoneObservation, policy: Policy = DEMO_POLICY): ZoneScore {
  const base = baseScore(obs);
  const bonus = coldBonus(obs.minTempC, policy);
  if (base.kind === "incomplete") {
    return {
      zoneId: obs.zoneId,
      policyVersion: policy.version,
      base,
      coldBonus: bonus,
      priority: null,
      decision: { status: "held", missing: base.missing },
    };
  }
  return {
    zoneId: obs.zoneId,
    policyVersion: policy.version,
    base,
    coldBonus: bonus,
    priority: bonus === null ? null : Math.min(policy.maxScore, base.total + bonus),
    decision: decideGrant(base.total, bonus, policy),
  };
}
