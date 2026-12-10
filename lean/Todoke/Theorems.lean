import Todoke.Policy

/-!
# Properties of the scoring policy

Each theorem states a rule of the policy that must hold for **every** input, not only for the
test vectors. They are about the Lean model in `Policy.lean`.
-/

namespace Todoke

/-- The base score is at most 100. -/
theorem baseScore_le_100 (o : Obs) (b : Nat) (h : baseScore o = some b) : b ≤ 100 := by
  unfold baseScore at h
  split at h <;> try simp at h
  rename_i s n t _ _ _
  subst h
  cases s <;> simp [Shindo.points, outagePoints, terrainPoints] <;> split <;> split <;> omega

/-- The cold bonus never exceeds its configured maximum. -/
theorem coldBonus_le (p : Policy) (t : Option Int) (b : Nat) (h : coldBonus p t = some b) :
    b ≤ p.coldBonusPoints := by
  unfold coldBonus at h
  cases t with
  | none => simp at h
  | some x =>
    simp at h
    split at h <;> omega

/-- The priority never exceeds the maximum score. -/
theorem priority_le_max (p : Policy) (b c : Option Nat) (v : Nat)
    (h : priority p b c = some v) : v ≤ p.maxScore := by
  unfold priority at h
  split at h <;> simp at h
  omega

/--
**Missing required observation ⇒ no additional grant.**
If shindo, water outage or terrain is not observed, the zone is held: it gets no priority and no
grant, whatever the weather says.
-/
theorem missing_required_is_held (p : Policy) (o : Obs)
    (h : o.shindo = none ∨ o.outage = none ∨ o.terrain = none) :
    (score p o).decision = .held (missingInputs o) ∧ (score p o).priority = none := by
  have hb : baseScore o = none := by
    unfold baseScore
    rcases h with h | h | h <;> simp [h]
  simp [score, hb]

/-- A held decision is not a grant. -/
theorem missing_required_not_granted (p : Policy) (o : Obs)
    (h : o.shindo = none ∨ o.outage = none ∨ o.terrain = none) :
    (score p o).decision.isGranted = false := by
  rw [(missing_required_is_held p o h).1]
  rfl

/--
**Below the eligibility line ⇒ ineligible, for any cold bonus.**
The cold bonus can never promote a zone whose base score is under the eligibility minimum.
-/
theorem below_eligibility_is_ineligible (p : Policy) (base : Nat) (bonus : Option Nat)
    (h : base < p.eligibilityMin) : decideGrant p base bonus = .ineligible := by
  simp [decideGrant, h]

/-- A grant is only ever made to a zone at or above the eligibility line. -/
theorem granted_implies_eligible (p : Policy) (base : Nat) (bonus : Option Nat) (t : Tier)
    (h : decideGrant p base bonus = .granted t) : p.eligibilityMin ≤ base := by
  unfold decideGrant at h
  by_cases hlt : base < p.eligibilityMin
  · simp [hlt] at h
  · omega

/--
**Upper tier needs the score to be within reach.**
An upper-tier grant implies base + (maximum cold bonus) reaches the upper-tier line when the
bonus is at most `coldBonusPoints`.
-/
theorem upper_tier_within_reach (p : Policy) (base b : Nat) (hb : b ≤ p.coldBonusPoints)
    (h : decideGrant p base (some b) = .granted .upper) : p.upperTierMin ≤ base + p.coldBonusPoints := by
  unfold decideGrant at h
  by_cases hlt : base < p.eligibilityMin
  · simp [hlt] at h
  · simp only [hlt, ite_false] at h
    by_cases hu : p.upperTierMin ≤ min p.maxScore (base + b)
    · omega
    · simp [hu] at h

/--
**No additional grant when held or not eligible.**
Whatever the observations, a zone that is missing a required input, or whose base score is under
the eligibility line, is not granted.
-/
theorem no_extra_grant (p : Policy) (o : Obs)
    (h : (o.shindo = none ∨ o.outage = none ∨ o.terrain = none) ∨
         ∃ b, baseScore o = some b ∧ b < p.eligibilityMin) :
    (score p o).decision.isGranted = false := by
  rcases h with h | ⟨b, hb, hlt⟩
  · exact missing_required_not_granted p o h
  · simp [score, hb, below_eligibility_is_ineligible p b _ hlt, Decision.isGranted]

/-- **The granted amount never exceeds what is left of the household cap.** -/
theorem grantable_le_remaining (cap alreadyGranted requested : Nat) :
    grantable cap alreadyGranted requested ≤ cap - alreadyGranted := by
  unfold grantable
  omega

/-- The granted amount never exceeds the request either. -/
theorem grantable_le_requested (cap alreadyGranted requested : Nat) :
    grantable cap alreadyGranted requested ≤ requested := by
  unfold grantable
  omega

/-- **Over time a household never gets more than its cap**, as long as it started within it. -/
theorem total_within_cap (cap alreadyGranted requested : Nat) (h : alreadyGranted ≤ cap) :
    alreadyGranted + grantable cap alreadyGranted requested ≤ cap := by
  unfold grantable
  omega

end Todoke
