// Household eligibility proof.
//
// Claim: "I know the secret of a household that is registered for zone `zone_code` in the registry
// with Merkle root `registry_root`, and `nullifier` is that household's unique tag for `scope`."
//
// Public inputs (all checked by the verifier against its own trusted state):
//   registry_root  the registry version the verifier accepts
//   zone_code      the zone being claimed; it is inside the leaf, so a household registered in
//                  another zone cannot prove this one
//   scope          the run this claim is for (set by the verifier); one nullifier per household
//                  per scope means one pass per household per run
//   context        binds the proof to this issuance request (shop, run, zone). It needs no
//                  constraint: a public input is part of the statement the verifier checks, so a
//                  proof made for one context does not verify for another.
// Public output: the nullifier. The verifier stores it and rejects a second use.
//
// Hash: std::hash::pedersen_hash (stdlib, no external library). Every use has its own domain tag.

use std::hash::pedersen_hash;

pub global DEPTH: u32 = 8; // up to 256 registered households

global DOM_COMMIT: Field = 1;
global DOM_LEAF: Field = 2;
global DOM_NODE: Field = 3;
global DOM_NULLIFIER: Field = 4;

/// Public identity commitment of a household. Registered by the registrar; reveals nothing about
/// the secret.
pub fn commitment(secret: Field) -> Field {
    pedersen_hash([DOM_COMMIT, secret])
}

/// Registry leaf: the commitment tied to the zone the household is registered for.
pub fn leaf(commitment: Field, zone_code: Field) -> Field {
    pedersen_hash([DOM_LEAF, commitment, zone_code])
}

pub fn node(left: Field, right: Field) -> Field {
    pedersen_hash([DOM_NODE, left, right])
}

pub fn nullifier(secret: Field, scope: Field) -> Field {
    pedersen_hash([DOM_NULLIFIER, secret, scope])
}

/// `indices[i]` is true when the running node is the RIGHT child at level i.
pub fn merkle_root(leaf: Field, indices: [bool; DEPTH], siblings: [Field; DEPTH]) -> Field {
    let mut current = leaf;
    for i in 0..DEPTH {
        let (left, right) = if indices[i] {
            (siblings[i], current)
        } else {
            (current, siblings[i])
        };
        current = node(left, right);
    }
    current
}

fn main(
    // private
    secret: Field,
    indices: [bool; DEPTH],
    siblings: [Field; DEPTH],
    // public
    registry_root: pub Field,
    zone_code: pub Field,
    scope: pub Field,
    _context: pub Field,
) -> pub Field {
    // The leaf is derived from the secret, and nodes use another domain tag, so an inner node can
    // never be presented as a leaf.
    let household_leaf = leaf(commitment(secret), zone_code);
    assert_eq(
        merkle_root(household_leaf, indices, siblings),
        registry_root,
        "not a member of this zone's registry",
    );
    nullifier(secret, scope)
}

// ---------------------------------------------------------------------------------------------
// Tests. The helpers build a registry the way the registrar does: empty slots are 0 and the
// empty subtree of height h hashes to zeros[h].
// ---------------------------------------------------------------------------------------------

fn zeros() -> [Field; DEPTH] {
    let mut z = [0; DEPTH];
    for i in 1..DEPTH {
        z[i] = node(z[i - 1], z[i - 1]);
    }
    z
}

/// Registry of up to 4 households in slots 0..3 (missing ones are empty). Returns the root and
/// the (indices, siblings) path of slot `slot`.
fn registry(leaves: [Field; 4], slot: u32) -> (Field, [bool; DEPTH], [Field; DEPTH]) {
    let z = zeros();
    let n0 = node(leaves[0], leaves[1]);
    let n1 = node(leaves[2], leaves[3]);
    let m0 = node(n0, n1);
    // m0 is the root of the 4-slot subtree (height 2); above it every sibling is empty.
    let mut root = m0;
    for i in 2..DEPTH {
        root = node(root, z[i]);
    }

    let mut siblings = [0; DEPTH];
    let mut indices = [false; DEPTH];
    siblings[0] = leaves[slot ^ 1];
    indices[0] = (slot & 1) == 1;
    siblings[1] = if (slot >> 1) == 0 { n1 } else { n0 };
    indices[1] = ((slot >> 1) & 1) == 1;
    siblings[2] = z[2];
    for i in 3..DEPTH {
        siblings[i] = z[i];
    }
    (root, indices, siblings)
}

global SECRET_A: Field = 0x1111;
global SECRET_B: Field = 0x2222;
global SECRET_C: Field = 0x3333;
global ZONE_SUZU: Field = 17205;
global ZONE_WAJIMA: Field = 17204;
global SCOPE_RUN_1: Field = 0xaaaa;
global SCOPE_RUN_2: Field = 0xbbbb;
global CONTEXT: Field = 0xc0de;

fn leaves() -> [Field; 4] {
    [
        leaf(commitment(SECRET_A), ZONE_SUZU),
        leaf(commitment(SECRET_B), ZONE_SUZU),
        leaf(commitment(SECRET_C), ZONE_WAJIMA),
        0,
    ]
}

#[test]
fn registered_household_proves_membership_and_gets_its_nullifier() {
    let (root, indices, siblings) = registry(leaves(), 0);
    let n = main(
        SECRET_A,
        indices,
        siblings,
        root,
        ZONE_SUZU,
        SCOPE_RUN_1,
        CONTEXT,
    );
    assert_eq(n, nullifier(SECRET_A, SCOPE_RUN_1));
}

#[test]
fn every_registered_slot_can_prove() {
    for slot in 0..3 {
        let secrets = [SECRET_A, SECRET_B, SECRET_C];
        let zones = [ZONE_SUZU, ZONE_SUZU, ZONE_WAJIMA];
        let (root, indices, siblings) = registry(leaves(), slot);
        let _ = main(
            secrets[slot],
            indices,
            siblings,
            root,
            zones[slot],
            SCOPE_RUN_1,
            CONTEXT,
        );
    }
}

#[test(should_fail_with = "not a member of this zone's registry")]
fn household_registered_in_another_zone_cannot_claim_this_zone() {
    // Household C is registered for Wajima. Claiming Suzu must fail.
    let (root, indices, siblings) = registry(leaves(), 2);
    let _ = main(
        SECRET_C,
        indices,
        siblings,
        root,
        ZONE_SUZU,
        SCOPE_RUN_1,
        CONTEXT,
    );
}

#[test(should_fail_with = "not a member of this zone's registry")]
fn unregistered_household_cannot_prove() {
    let (root, indices, siblings) = registry(leaves(), 0);
    let _ = main(
        0x9999,
        indices,
        siblings,
        root,
        ZONE_SUZU,
        SCOPE_RUN_1,
        CONTEXT,
    );
}

#[test(should_fail_with = "not a member of this zone's registry")]
fn another_households_path_does_not_work_for_my_secret() {
    // Household B's secret with household A's path.
    let (root, indices, siblings) = registry(leaves(), 0);
    let _ = main(
        SECRET_B,
        indices,
        siblings,
        root,
        ZONE_SUZU,
        SCOPE_RUN_1,
        CONTEXT,
    );
}

#[test(should_fail_with = "not a member of this zone's registry")]
fn wrong_registry_root_is_rejected() {
    let (root, indices, siblings) = registry(leaves(), 0);
    let _ = main(
        SECRET_A,
        indices,
        siblings,
        root + 1,
        ZONE_SUZU,
        SCOPE_RUN_1,
        CONTEXT,
    );
}

#[test(should_fail_with = "not a member of this zone's registry")]
fn tampered_sibling_is_rejected() {
    let (root, indices, mut siblings) = registry(leaves(), 0);
    siblings[3] += 1;
    let _ = main(
        SECRET_A,
        indices,
        siblings,
        root,
        ZONE_SUZU,
        SCOPE_RUN_1,
        CONTEXT,
    );
}

#[test(should_fail_with = "not a member of this zone's registry")]
fn flipped_index_bit_is_rejected() {
    let (root, mut indices, siblings) = registry(leaves(), 0);
    indices[0] = !indices[0];
    let _ = main(
        SECRET_A,
        indices,
        siblings,
        root,
        ZONE_SUZU,
        SCOPE_RUN_1,
        CONTEXT,
    );
}

#[test(should_fail_with = "not a member of this zone's registry")]
fn an_inner_node_cannot_be_presented_as_a_leaf() {
    // The path of the pair (slots 0 and 1) one level up, with the inner node as the "leaf":
    // the leaf must come from a secret, so no secret reproduces it.
    let (root, indices, siblings) = registry(leaves(), 0);
    let _ = main(
        node(leaves()[0], leaves()[1]),
        indices,
        siblings,
        root,
        ZONE_SUZU,
        SCOPE_RUN_1,
        CONTEXT,
    );
}

#[test]
fn nullifier_is_stable_per_household_and_scope_and_differs_otherwise() {
    let (root, indices, siblings) = registry(leaves(), 0);
    let first = main(
        SECRET_A,
        indices,
        siblings,
        root,
        ZONE_SUZU,
        SCOPE_RUN_1,
        CONTEXT,
    );
    // Same household, same run, different request context: the same nullifier (no second pass).
    let again = main(
        SECRET_A,
        indices,
        siblings,
        root,
        ZONE_SUZU,
        SCOPE_RUN_1,
        CONTEXT + 1,
    );
    assert_eq(first, again);
    // Same household in another run: unlinkable to the first.
    let next_run = main(
        SECRET_A,
        indices,
        siblings,
        root,
        ZONE_SUZU,
        SCOPE_RUN_2,
        CONTEXT,
    );
    assert(first != next_run);
    // Another household in the same run.
    let (root_b, indices_b, siblings_b) = registry(leaves(), 1);
    let other = main(
        SECRET_B,
        indices_b,
        siblings_b,
        root_b,
        ZONE_SUZU,
        SCOPE_RUN_1,
        CONTEXT,
    );
    assert(first != other);
}

#[test]
fn domain_tags_keep_the_hashes_apart() {
    // The same inputs under different roles never collide.
    assert(commitment(5) != nullifier(5, 0));
    assert(node(1, 2) != leaf(1, 2));
    assert(leaf(1, 2) != nullifier(1, 2));
}

/// Prints a Prover.toml for household A (synthetic demo values):
/// `nargo test --show-output print_sample_prover_toml`
#[test]
fn print_sample_prover_toml() {
    let (root, indices, siblings) = registry(leaves(), 0);
    println(f"secret = \"{SECRET_A}\"");
    println(f"indices = {indices}");
    println(f"siblings = {siblings}");
    println(f"registry_root = \"{root}\"");
    println(f"zone_code = \"{ZONE_SUZU}\"");
    println(f"scope = \"{SCOPE_RUN_1}\"");
    println(f"_context = \"{CONTEXT}\"");
}
