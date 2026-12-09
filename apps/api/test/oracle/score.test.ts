import { describe, expect, it } from "vitest";
import { DATASETS } from "../../src/oracle/datasets";
import { DEMO_POLICY } from "../../src/oracle/policy";
import {
  baseScore,
  coldBonus,
  decideGrant,
  scoreZone,
  type ZoneObservation,
} from "../../src/oracle/score";

const suzu = DATASETS["noto-full-v1"].observations[0] as ZoneObservation;
const wajima = DATASETS["noto-full-v1"].observations[1] as ZoneObservation;

describe("baseScore", () => {
  it.each([
    ["7", 60],
    ["6強", 55],
    ["6弱", 45],
    ["5強", 30],
    ["5弱", 30],
    ["5弱未満", 0],
  ] as const)("shindo %s gives %i points", (shindo, points) => {
    const r = baseScore({ ...suzu, shindo, outageHouseholds: 0, terrainDamage: false });
    expect(r).toMatchObject({ kind: "complete", total: points });
  });

  it("treats an explicit 0 outage as zero points, not missing", () => {
    const r = baseScore({ ...suzu, outageHouseholds: 0 });
    expect(r).toMatchObject({ kind: "complete", breakdown: { outage: 0 } });
  });

  it("reports every missing required input", () => {
    const r = baseScore({ ...suzu, shindo: null, terrainDamage: null });
    expect(r).toEqual({ kind: "incomplete", missing: ["shindo", "terrain"] });
  });

  it("rejects a negative outage count", () => {
    expect(() => baseScore({ ...suzu, outageHouseholds: -1 })).toThrow(RangeError);
  });
});

describe("coldBonus", () => {
  it("applies below the threshold only", () => {
    expect(coldBonus(4.9)).toBe(2);
    expect(coldBonus(5)).toBe(0);
  });
  it("is null when missing", () => {
    expect(coldBonus(null)).toBeNull();
  });
});

describe("decideGrant boundaries (common test vectors)", () => {
  // [base, bonus, expected]
  it.each([
    [74, 2, { status: "ineligible" }], // cold bonus never promotes an ineligible zone
    [75, 0, { status: "granted", tier: "basic" }],
    [95, 2, { status: "granted", tier: "basic" }], // priority 97
    [96, 2, { status: "granted", tier: "upper" }], // priority 98
    [96, 0, { status: "granted", tier: "basic" }],
    [98, 0, { status: "granted", tier: "upper" }],
    [100, 2, { status: "granted", tier: "upper" }], // capped at 100
  ] as const)("base %i, bonus %i", (base, bonus, expected) => {
    expect(decideGrant(base, bonus)).toEqual(expected);
  });

  it.each([
    [74, { status: "ineligible" }],
    [75, { status: "granted", tier: "basic" }],
    [95, { status: "granted", tier: "basic" }],
    [96, { status: "granted", tier: "upper-pending" }],
    [97, { status: "granted", tier: "upper-pending" }],
    [98, { status: "granted", tier: "upper" }],
  ] as const)("weather missing, base %i", (base, expected) => {
    expect(decideGrant(base, null)).toEqual(expected);
  });
});

describe("scoreZone on the verified Noto dataset", () => {
  it("Suzu: base 95 + cold 2 = priority 97 → basic", () => {
    const s = scoreZone(suzu);
    expect(s.base).toMatchObject({ kind: "complete", total: 95 });
    expect(s.coldBonus).toBe(2);
    expect(s.priority).toBe(97);
    expect(s.decision).toEqual({ status: "granted", tier: "basic" });
    expect(s.policyVersion).toBe(DEMO_POLICY.version);
  });

  it("Wajima: base 100 + cold 0 = priority 100 → upper", () => {
    const s = scoreZone(wajima);
    expect(s.base).toMatchObject({ kind: "complete", total: 100 });
    expect(s.coldBonus).toBe(0);
    expect(s.priority).toBe(100);
    expect(s.decision).toEqual({ status: "granted", tier: "upper" });
  });

  it("missing dataset holds only the zone with the missing observation", () => {
    const [s, w] = DATASETS["noto-missing-v1"].observations.map((o) => scoreZone(o));
    expect(s?.decision).toEqual({ status: "granted", tier: "basic" });
    expect(w?.decision).toEqual({ status: "held", missing: ["outage"] });
    expect(w?.priority).toBeNull();
  });

  it("missing weather: Suzu stays basic, priority is unknown", () => {
    const s = scoreZone({ ...suzu, minTempC: null });
    expect(s.priority).toBeNull();
    expect(s.decision).toEqual({ status: "granted", tier: "basic" });
  });
});
