/**
 * Writes packages/shared/vectors/scoring-v1.json: shared test vectors for the scoring policy.
 * Both the TypeScript implementation (apps/api test) and the Lean model (lean/Main.lean) are
 * checked against this file, so a change to the policy in only one place fails a check.
 *
 * - `grid`: every combination of the boundary-relevant inputs, with the TypeScript result.
 * - `anchor`: values written by hand from the documented examples. They are asserted before the
 *   file is written, so the generator cannot silently bless a wrong implementation.
 * Usage: pnpm --filter @todoke/api vectors:gen
 */
import { writeFileSync } from "node:fs";
import { DEMO_POLICY } from "../src/oracle/policy";
import type { ZoneObservation } from "../src/oracle/score";
import { summarizeScore } from "../src/oracle/summary";

type Shindo = NonNullable<ZoneObservation["shindo"]>;

const SHINDO: (Shindo | null)[] = ["7", "6強", "6弱", "5強", "5弱", "5弱未満", null];
const OUTAGE = [null, 0, 1, 4800];
const TERRAIN = [null, true, false];
// 4.9 / 5.0 / 5.1 straddle the cold threshold (5 °C, strict).
const TEMP = [null, 4.9, 5, 5.1];

const grid = SHINDO.flatMap((shindo) =>
  OUTAGE.flatMap((outageHouseholds) =>
    TERRAIN.flatMap((terrainDamage) =>
      TEMP.map((minTempC) => {
        const input = { shindo, outageHouseholds, terrainDamage, minTempC };
        return {
          name: `grid shindo=${shindo} outage=${outageHouseholds} terrain=${terrainDamage} temp=${minTempC}`,
          kind: "grid",
          input,
          expected: summarizeScore(input),
        };
      }),
    ),
  ),
);

/** Hand-written from docs/implementation-plan.md (1-3) and the public data in oracle/datasets.ts. */
const anchors = [
  {
    name: "Suzu: base 95 + cold bonus 2 = 97, below the upper line, basic grant",
    input: { shindo: "6強", outageHouseholds: 4800, terrainDamage: true, minTempC: 4.8 },
    expected: { baseTotal: 95, coldBonus: 2, priority: 97, decision: "granted:basic", missing: [] },
  },
  {
    name: "Wajima: base 100, no cold bonus at 5.9 °C, upper tier",
    input: { shindo: "7", outageHouseholds: 10000, terrainDamage: true, minTempC: 5.9 },
    expected: {
      baseTotal: 100,
      coldBonus: 0,
      priority: 100,
      decision: "granted:upper",
      missing: [],
    },
  },
  {
    name: "Wajima with the outage report missing: held",
    input: { shindo: "7", outageHouseholds: null, terrainDamage: true, minTempC: 5.9 },
    expected: {
      baseTotal: null,
      coldBonus: 0,
      priority: null,
      decision: "held",
      missing: ["outage"],
    },
  },
  {
    name: "base exactly 75 is eligible",
    input: { shindo: "7", outageHouseholds: 0, terrainDamage: true, minTempC: 20 },
    expected: { baseTotal: 75, coldBonus: 0, priority: 75, decision: "granted:basic", missing: [] },
  },
  {
    name: "base 70 is below the line, even with the cold bonus",
    input: { shindo: "5強", outageHouseholds: 1, terrainDamage: true, minTempC: 0 },
    expected: { baseTotal: 70, coldBonus: 2, priority: 72, decision: "ineligible", missing: [] },
  },
  {
    name: "exactly 5.0 °C is not below the threshold: no bonus",
    input: { shindo: "6強", outageHouseholds: 1, terrainDamage: true, minTempC: 5 },
    expected: { baseTotal: 95, coldBonus: 0, priority: 95, decision: "granted:basic", missing: [] },
  },
  {
    name: "4.9 °C gets the bonus: 95 + 2 = 97",
    input: { shindo: "6強", outageHouseholds: 1, terrainDamage: true, minTempC: 4.9 },
    expected: { baseTotal: 95, coldBonus: 2, priority: 97, decision: "granted:basic", missing: [] },
  },
  {
    name: "priority is capped at 100 even with the bonus",
    input: { shindo: "7", outageHouseholds: 1, terrainDamage: true, minTempC: 0 },
    expected: {
      baseTotal: 100,
      coldBonus: 2,
      priority: 100,
      decision: "granted:upper",
      missing: [],
    },
  },
  {
    name: "terrain not surveyed (null) holds, which is not the same as no damage (false)",
    input: { shindo: "7", outageHouseholds: 1, terrainDamage: null, minTempC: 0 },
    expected: {
      baseTotal: null,
      coldBonus: 2,
      priority: null,
      decision: "held",
      missing: ["terrain"],
    },
  },
].map((a) => ({ ...a, kind: "anchor" }));

for (const a of anchors) {
  const actual = summarizeScore(a.input as Omit<ZoneObservation, "zoneId">);
  if (JSON.stringify(actual) !== JSON.stringify(a.expected)) {
    throw new Error(
      `anchor disagrees with the implementation: ${a.name}\n` +
        `  hand-written: ${JSON.stringify(a.expected)}\n  implementation: ${JSON.stringify(actual)}`,
    );
  }
}

const out = new URL("../../../packages/shared/vectors/scoring-v1.json", import.meta.url);
writeFileSync(
  out,
  `${JSON.stringify({ policyVersion: DEMO_POLICY.version, cases: [...anchors, ...grid] }, null, 2)}\n`,
);
console.log(`wrote ${anchors.length} anchors + ${grid.length} grid cases to ${out.pathname}`);
