/-!
# Todoke scoring policy (Lean model)

An independent re-statement of `apps/api/src/oracle/score.ts` and `policy.ts`
(policy version `demo-policy-v1`). The TypeScript code is what runs; this file is what is
proved. The two are tied together by the shared test vectors in
`packages/shared/vectors/scoring-v1.json` (see `Main.lean`), not by a proof of equivalence.

Temperatures are in tenths of a degree Celsius (`Int`), so no floating point appears.
-/

namespace Todoke

inductive Shindo where
  | s7 | s6s | s6w | s5s | s5w | below
  deriving DecidableEq, Repr

def Shindo.points : Shindo → Nat
  | .s7 => 60
  | .s6s => 55
  | .s6w => 45
  | .s5s => 30
  | .s5w => 30
  | .below => 0

/-- Observations of one zone. `none` = not observed, which is not the same as zero / "no damage". -/
structure Obs where
  shindo : Option Shindo
  /-- Current number of households without water. `some 0` is an explicit report of zero. -/
  outage : Option Nat
  terrain : Option Bool
  /-- Daily minimum temperature, tenths of °C. -/
  tempX10 : Option Int
  deriving Repr

structure Policy where
  eligibilityMin : Nat
  upperTierMin : Nat
  coldThresholdX10 : Int
  coldBonusPoints : Nat
  maxScore : Nat

/-- `demo-policy-v1`. -/
def demo : Policy where
  eligibilityMin := 75
  upperTierMin := 98
  coldThresholdX10 := 50
  coldBonusPoints := 2
  maxScore := 100

def outagePoints : Nat := 25
def terrainPoints : Nat := 15

inductive Tier where
  | basic | upper | upperPending
  deriving DecidableEq, Repr

inductive Decision where
  | held (missing : List String)
  | ineligible
  | granted (tier : Tier)
  deriving DecidableEq, Repr

/-- Names of the required observations that are missing, in the order shindo, outage, terrain. -/
def missingInputs (o : Obs) : List String :=
  (if o.shindo.isNone then ["shindo"] else []) ++
  (if o.outage.isNone then ["outage"] else []) ++
  (if o.terrain.isNone then ["terrain"] else [])

/-- Damage base score (at most 60 + 25 + 15 = 100). `none` when a required input is missing. -/
def baseScore (o : Obs) : Option Nat :=
  match o.shindo, o.outage, o.terrain with
  | some s, some n, some t =>
    some (s.points + (if n > 0 then outagePoints else 0) + (if t then terrainPoints else 0))
  | _, _, _ => none

/-- Cold bonus. `none` when the weather observation is missing. -/
def coldBonus (p : Policy) (t : Option Int) : Option Nat :=
  t.map fun x => if x < p.coldThresholdX10 then p.coldBonusPoints else 0

/--
Grant decision from a complete base score.
Eligibility uses the base score only: the cold bonus never promotes an ineligible zone.
With the weather missing, the upper tier is decided when it holds for any bonus; otherwise it is
`upperPending` while the basic grant goes ahead.
-/
def decideGrant (p : Policy) (base : Nat) (bonus : Option Nat) : Decision :=
  if base < p.eligibilityMin then .ineligible
  else match bonus with
    | none =>
      if p.upperTierMin ≤ base then .granted .upper
      else if base + p.coldBonusPoints < p.upperTierMin then .granted .basic
      else .granted .upperPending
    | some b =>
      if p.upperTierMin ≤ min p.maxScore (base + b) then .granted .upper else .granted .basic

/-- min(maxScore, base + bonus); `none` when either part is missing. -/
def priority (p : Policy) (base : Option Nat) (bonus : Option Nat) : Option Nat :=
  match base, bonus with
  | some b, some c => some (min p.maxScore (b + c))
  | _, _ => none

structure Result where
  base : Option Nat
  bonus : Option Nat
  priority : Option Nat
  decision : Decision
  deriving Repr

def score (p : Policy) (o : Obs) : Result :=
  let bonus := coldBonus p o.tempX10
  match baseScore o with
  | none => { base := none, bonus, priority := none, decision := .held (missingInputs o) }
  | some b =>
    { base := some b, bonus, priority := priority p (some b) bonus, decision := decideGrant p b bonus }

def Decision.isGranted : Decision → Bool
  | .granted _ => true
  | _ => false

/--
Amount that may still be granted to a household: never more than what is left of its cap.
(`Nat` subtraction truncates at zero, so an exhausted cap grants nothing.)
-/
def grantable (cap alreadyGranted requested : Nat) : Nat :=
  min requested (cap - alreadyGranted)

end Todoke
