/**
 * Scoring policy. Thresholds and weights are demo values for the hackathon.
 * The policy version is bound to every issued pass (see docs/implementation-plan.md 1-7).
 */
export type Policy = {
  version: string;
  /** Base score at or above which an additional grant is given. */
  eligibilityMin: number;
  /** Priority at or above which the upper grant tier applies. */
  upperTierMin: number;
  /** Daily minimum temperature (°C) below which the cold bonus applies. */
  coldThresholdC: number;
  coldBonusPoints: number;
  maxScore: number;
};

export const DEMO_POLICY: Policy = {
  version: "demo-policy-v1",
  eligibilityMin: 75,
  upperTierMin: 98,
  coldThresholdC: 5,
  coldBonusPoints: 2,
  maxScore: 100,
};
