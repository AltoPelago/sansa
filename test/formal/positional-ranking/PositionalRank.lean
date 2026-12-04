import Lean

/-
  Model of the final filter followed by one local rank. Navigation, earlier
  filters and capability checks supply the shared `prior` in `resolve`.
  Candidate events are supplied in authored group and callback order.
-/
namespace PositionalRank
open Lean

inductive Direction where
  | first | last

/-- `index` is the public rank minus one. -/
def select (direction : Direction) (index : Nat) (accepted : List Nat) : Option Nat :=
  match direction with
  | .first => accepted[index]?
  | .last => accepted.reverse[index]?

def window (direction : Direction) (capacity : Nat) (accepted : List Nat) : List Nat :=
  match direction with
  | .first => accepted.take capacity
  | .last => accepted.reverse.take capacity

def pushBounded (direction : Direction) (capacity : Nat) (buffer : List Nat) (id : Nat) : List Nat :=
  match direction with
  | .first => (buffer ++ [id]).take capacity
  | .last => (id :: buffer).take capacity

private theorem take_append_prefix (xs ys : List Nat) (n : Nat) :
    (xs.take n ++ ys).take n = (xs ++ ys).take n := by
  induction xs generalizing n with
  | nil => simp
  | cons x xs ih => cases n <;> simp [ih]

theorem push_preserves_window (direction : Direction) (n : Nat) (xs : List Nat) (id : Nat) :
    pushBounded direction n (window direction n xs) id = window direction n (xs ++ [id]) := by
  cases direction with
  | first => exact take_append_prefix xs [id] n
  | last =>
    cases n with
    | zero => rfl
    | succ n => simp [window, pushBounded, List.reverse_append, List.take_take, Nat.min_eq_left]

theorem window_bounded (direction : Direction) (n : Nat) (xs : List Nat) :
    (window direction n xs).length ≤ n := by
  cases direction <;> simp [window, List.length_take, Nat.min_le_left]

@[simp] theorem window_nil (direction : Direction) (n : Nat) : window direction n [] = [] := by
  cases direction <;> simp [window]

private theorem index_in_prefix (xs : List Nat) (index : Nat) :
    (xs.take (index + 1))[index]? = xs[index]? := by
  induction index generalizing xs with
  | zero => cases xs <;> rfl
  | succ index ih => cases xs <;> simp [ih]

theorem window_select (direction : Direction) (index : Nat) (xs : List Nat) :
    (window direction (index + 1) xs)[index]? = select direction index xs := by
  cases direction <;> apply index_in_prefix

/-- A ring write is at or before the candidate currently being consumed. -/
theorem ring_write_le_cursor (seen cursor capacity : Nat) (accepted : seen ≤ cursor) :
    seen % capacity ≤ cursor := Nat.le_trans (Nat.mod_le _ _) accepted

theorem ring_next (seen : Nat) {capacity : Nat} (positive : 0 < capacity) :
    (if seen % capacity + 1 = capacity then 0 else seen % capacity + 1) = (seen + 1) % capacity := by
  rw [← Nat.mod_add_mod seen capacity 1]
  have lt := Nat.mod_lt seen positive
  split
  next h => rw [h, Nat.mod_self]
  next h => exact (Nat.mod_eq_of_lt (by omega)).symm

/-- After a full window, the next write slot holds the oldest retained match. -/
theorem ring_oldest (seen capacity : Nat) (full : capacity ≤ seen) :
    (seen - capacity) % capacity = seen % capacity := by
  rw [← Nat.add_mod_right (seen - capacity) capacity, Nat.sub_add_cancel full]

structure Limits where
  candidateLimit : Nat
  propertyLimit : Nat
  bindingLimit : Nat
  deriving FromJson

structure Counts where
  candidates : Nat := 0
  properties : Nat := 0
  accepted : Nat := 0
  deriving ToJson, FromJson

structure Candidate where
  id : Nat
  matched : Bool
  readsProperty : Bool := true
  cancelledBefore : Bool := false
  cancelledOnMatch : Bool := false
  fault : Option String := none
  deriving FromJson

structure Failure where
  code : String
  limit : Option Nat := none
  observed : Option Nat := none
  deriving ToJson

def cancellation : Failure := ⟨"SANSA_RESOLVE_POSITION_CANCELLED", none, none⟩

def admit (limits : Limits) (counts : Counts) (candidate : Candidate) : Except Failure (Counts × Option Nat) := do
  if candidate.cancelledBefore then throw cancellation
  let inspected := counts.candidates + 1
  if inspected > limits.candidateLimit then
    throw ⟨"SANSA_RESOLVE_POSITION_CANDIDATE_LIMIT_EXCEEDED", some limits.candidateLimit, some inspected⟩
  let properties := counts.properties + if candidate.readsProperty then 1 else 0
  if candidate.readsProperty && properties > limits.propertyLimit then
    throw ⟨"SANSA_RESOLVE_PROPERTY_LIMIT_EXCEEDED", some limits.propertyLimit, some properties⟩
  if let some error := candidate.fault then throw ⟨error, none, none⟩
  let counts := { counts with candidates := inspected, properties }
  if !candidate.matched then return (counts, none)
  if candidate.cancelledOnMatch then throw cancellation
  let accepted := counts.accepted + 1
  if accepted > limits.bindingLimit then
    throw ⟨"SANSA_RESOLVE_BINDING_LIMIT_EXCEEDED", some limits.bindingLimit, some accepted⟩
  return ({ counts with accepted }, some candidate.id)

def scan (push : List Nat → Nat → List Nat) (pick : List Nat → Option Nat) (limits : Limits) :
    List Candidate → Counts → List Nat → Except Failure (Counts × Option Nat)
  | [], counts, buffer => .ok (counts, pick buffer)
  | item :: rest, counts, buffer =>
    match admit limits counts item with
    | .error failure => .error failure
    | .ok (next, none) => scan push pick limits rest next buffer
    | .ok (next, some id) => scan push pick limits rest next (push buffer id)

def appendMatch (accepted : List Nat) (id : Nat) : List Nat := accepted ++ [id]

theorem scan_refines (direction : Direction) (index : Nat) (limits : Limits)
    (items : List Candidate) (counts : Counts) (accepted : List Nat) :
    scan (pushBounded direction (index + 1)) (·[index]?) limits items counts
      (window direction (index + 1) accepted) =
    scan appendMatch (select direction index) limits items counts accepted := by
  induction items generalizing counts accepted with
  | nil => simp [scan, window_select]
  | cons item rest ih =>
    simp only [scan]
    cases admit limits counts item with
    | error failure => rfl
    | ok admitted =>
      cases admitted with
      | mk next winner =>
        cases winner with
        | none => exact ih next accepted
        | some id => simpa only [push_preserves_window, appendMatch] using ih next (accepted ++ [id])

def groups (push : List Nat → Nat → List Nat) (pick : List Nat → Option Nat) (limits : Limits) :
    List (List Candidate) → Counts → Except Failure (Counts × List Nat)
  | [], counts => .ok (counts, [])
  | group :: rest, counts => do
    let (afterGroup, winner) ← scan push pick limits group counts []
    let (afterAll, winners) ← groups push pick limits rest afterGroup
    return (afterAll, winner.toList ++ winners)

def staged (direction : Direction) (index : Nat) (limits : Limits)
    (input : List (List Candidate)) (prior : Except Failure Counts) : Except Failure (Counts × List Nat) := do
  let counts ← prior
  groups appendMatch (select direction index) limits input counts

def bounded (direction : Direction) (index : Nat) (limits : Limits)
    (input : List (List Candidate)) (prior : Except Failure Counts) : Except Failure (Counts × List Nat) := do
  let counts ← prior
  groups (pushBounded direction (index + 1)) (·[index]?) limits input counts

/-- Equality includes the first diagnostic (with limit and observed values),
    or the successful winner list and all three final logical counters. -/
theorem bounded_eq_staged (direction : Direction) (index : Nat) (limits : Limits)
    (input : List (List Candidate)) (prior : Except Failure Counts) :
    bounded direction index limits input prior = staged direction index limits input prior := by
  have same (input : List (List Candidate)) (counts : Counts) :
      groups (pushBounded direction (index + 1)) (·[index]?) limits input counts =
      groups appendMatch (select direction index) limits input counts := by
    induction input generalizing counts with
    | nil => rfl
    | cons group rest ih =>
      simp only [groups]
      have eq := scan_refines direction index limits group counts []
      simp only [window_nil] at eq
      rw [eq]
      cases scan appendMatch (select direction index) limits group counts [] with
      | error failure => rfl
      | ok result =>
        rcases result with ⟨afterGroup, winner⟩
        simp [Except.bind, ih]
  cases prior with
  | error failure => rfl
  | ok counts => exact same input counts

/-- The rank phase cannot add a binding-limit failure after filtering succeeds. -/
theorem output_count_le_matches (direction : Direction) (index : Nat) (input : List (List Nat)) :
    (input.flatMap fun group => (select direction index group).toList).length ≤ input.flatten.length := by
  induction input with
  | nil => simp
  | cons group rest ih =>
    have h : (select direction index group).toList.length ≤ group.length := by
      cases group with
      | nil => cases direction <;> simp [select]
      | cons hd tl => cases select direction index (hd :: tl) <;> simp
    simp only [List.flatMap_cons, List.flatten_cons, List.length_append]
    exact Nat.add_le_add h ih

/-- A fused compaction releases the same logical retained count as two phases. -/
theorem same_retained_charge (before accepted winners : Nat) (h₁ : accepted ≤ before) (h₂ : winners ≤ accepted) :
    (before - accepted) + (accepted - winners) = before - winners := by omega

structure Probe where
  fromLast : Bool
  index : Nat
  limits : Limits
  counts : Counts
  candidates : List (List Candidate)
  deriving FromJson

def probe (input : Probe) : Json :=
  let direction := if input.fromLast then Direction.last else Direction.first
  match staged direction input.index input.limits input.candidates (.ok input.counts) with
  | .error fail => Json.mkObj [("error", toJson fail)]
  | .ok (counts, winners) => Json.mkObj [("counts", toJson counts), ("winners", toJson winners)]

end PositionalRank

/-- JSON input and results keep the differential runner independent of Lean representation. -/
def main : IO Unit := do
  let input ← (← IO.getStdin).getLine
  match Lean.Json.parse input >>= Lean.fromJson? (α := Array PositionalRank.Probe) with
  | .error reason => throw (IO.userError reason)
  | .ok probes => IO.println ((Lean.toJson (probes.map PositionalRank.probe)).compress)
