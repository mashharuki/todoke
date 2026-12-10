import Lean.Data.Json
import Todoke

/-!
# Shared-vector check

Runs every case of `packages/shared/vectors/scoring-v1.json` through the Lean model and compares
with the expected result. The TypeScript scoring is checked against the same file
(`apps/api/test/oracle/scoring-vectors.test.ts`), so the two implementations agree on all cases.

Usage: `lake exe check-vectors ../packages/shared/vectors/scoring-v1.json`
-/

open Lean Todoke

def parseShindo : String → Except String Shindo
  | "7" => .ok .s7
  | "6強" => .ok .s6s
  | "6弱" => .ok .s6w
  | "5強" => .ok .s5s
  | "5弱" => .ok .s5w
  | "5弱未満" => .ok .below
  | s => .error s!"unknown shindo: {s}"

/-- `null` → `none`, otherwise apply `f`. -/
def orNull (j : Json) (f : Json → Except String α) : Except String (Option α) :=
  match j with
  | .null => .ok none
  | j => (some <$> f j)

/-- A JSON number with at most one decimal place, as tenths. Rejects anything finer. -/
def tenths (n : JsonNumber) : Except String Int :=
  if n.exponent ≤ 1 then
    .ok (n.mantissa * (10 ^ (1 - n.exponent) : Nat))
  else
    let d : Nat := 10 ^ (n.exponent - 1)
    if n.mantissa % d = 0 then .ok (n.mantissa / d) else .error s!"too many decimals: {n}"

def parseObs (j : Json) : Except String Obs := do
  let shindo ← orNull (← j.getObjVal? "shindo") fun v => do parseShindo (← v.getStr?)
  let outage ← orNull (← j.getObjVal? "outageHouseholds") (·.getNat?)
  let terrain ← orNull (← j.getObjVal? "terrainDamage") (·.getBool?)
  let temp ← orNull (← j.getObjVal? "minTempC") fun v => do tenths (← v.getNum?)
  pure { shindo, outage, terrain, tempX10 := temp }

def decisionName : Decision → String
  | .held _ => "held"
  | .ineligible => "ineligible"
  | .granted .basic => "granted:basic"
  | .granted .upper => "granted:upper"
  | .granted .upperPending => "granted:upper-pending"

def decisionMissing : Decision → List String
  | .held m => m
  | _ => []

def optNat (j : Json) : Except String (Option Nat) := orNull j (·.getNat?)

/-- Returns `none` when the Lean result equals the expected one, else a description. -/
def checkCase (j : Json) : Except String (Option String) := do
  let name ← (← j.getObjVal? "name").getStr?
  let obs ← parseObs (← j.getObjVal? "input")
  let exp ← j.getObjVal? "expected"
  let r := score demo obs
  let eBase ← optNat (← exp.getObjVal? "baseTotal")
  let eBonus ← optNat (← exp.getObjVal? "coldBonus")
  let ePriority ← optNat (← exp.getObjVal? "priority")
  let eDecision ← (← exp.getObjVal? "decision").getStr?
  let eMissing ← (← (← exp.getObjVal? "missing").getArr?).toList.mapM (·.getStr?)
  let ok := r.base == eBase && r.bonus == eBonus && r.priority == ePriority &&
    decisionName r.decision == eDecision && decisionMissing r.decision == eMissing
  pure (if ok then none else
    some s!"{name}: lean={repr r.base} {repr r.bonus} {repr r.priority} {decisionName r.decision} {decisionMissing r.decision}")

def main (args : List String) : IO UInt32 := do
  let path ← match args with
    | [p] => pure p
    | _ => do IO.eprintln "usage: check-vectors <scoring-v1.json>"; return 2
  let text ← IO.FS.readFile path
  let run : Except String (Nat × List String) := do
    let json ← Json.parse text
    let policy ← (← json.getObjVal? "policyVersion").getStr?
    unless policy == "demo-policy-v1" do throw s!"vectors are for {policy}, the Lean model is demo-policy-v1"
    let cases ← (← json.getObjVal? "cases").getArr?
    let failures ← cases.toList.filterMapM checkCase
    pure (cases.size, failures)
  match run with
  | .error e => IO.eprintln s!"error: {e}"; return 2
  | .ok (n, []) => IO.println s!"ok: {n} vectors agree with the Lean model"; return 0
  | .ok (n, failures) =>
    IO.eprintln s!"{failures.length} of {n} vectors disagree:"
    for f in failures.take 10 do IO.eprintln s!"  {f}"
    return 1
