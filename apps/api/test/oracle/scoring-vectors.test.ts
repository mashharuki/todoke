import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEMO_POLICY } from "../../src/oracle/policy";
import type { ZoneObservation } from "../../src/oracle/score";
import { type ScoreSummary, summarizeScore } from "../../src/oracle/summary";

type Vector = {
  name: string;
  kind: "anchor" | "grid";
  input: Omit<ZoneObservation, "zoneId">;
  expected: ScoreSummary;
};

// Shared with the Lean model (lean/Main.lean): both implementations must agree on every case.
const file = JSON.parse(
  readFileSync(
    new URL("../../../../packages/shared/vectors/scoring-v1.json", import.meta.url),
    "utf8",
  ),
) as { policyVersion: string; cases: Vector[] };

describe("scoring vectors shared with the Lean model", () => {
  it("are for the current policy version (regenerate with `pnpm --filter @todoke/api vectors:gen`)", () => {
    expect(file.policyVersion).toBe(DEMO_POLICY.version);
  });

  it("cover the documented examples and every boundary combination", () => {
    expect(file.cases.filter((c) => c.kind === "anchor").length).toBeGreaterThanOrEqual(9);
    expect(file.cases.filter((c) => c.kind === "grid")).toHaveLength(7 * 4 * 3 * 4);
  });

  it("match the TypeScript scoring on every case", () => {
    const mismatches = file.cases.flatMap((c) =>
      JSON.stringify(summarizeScore(c.input)) === JSON.stringify(c.expected) ? [] : [c.name],
    );
    expect(mismatches).toEqual([]);
  });
});
