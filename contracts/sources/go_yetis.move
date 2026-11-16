/// Go Yetis catch contract.
///
/// The browser proves proximity with a BN254 Groth16 proof. Sui verifies it
/// through `sui::groth16`, which deserializes Arkworks compressed points and
/// 32-byte little-endian public inputs (at most 8 of them). This circuit uses 6:
/// nullifier, spawn latitude, spawn longitude, spawn id, cosine band, max distance.
/// GPS never appears in the transaction. The contract pins the public parameters
/// the circuit is willing to accept, so a proof cannot widen the catch radius or
/// shrink the longitude scale.
module go_yetis::go_yetis;

use std::string::{Self, String};
use sui::event;
use sui::groth16::{Self, PreparedVerifyingKey};
use sui::object::{Self, ID};
use sui::table::{Self, Table};
use sui::transfer;
use sui::tx_context::TxContext;

const PUBLIC_INPUT_BYTES: u64 = 192;
const MAX_DIST_SQ: u64 = 72900;
const MAX_SCALED_LAT: u64 = 180_000_000;
const MAX_SCALED_LON: u64 = 360_000_000;
const MAX_NAME_BYTES: u64 = 48;
const MAX_BLOB_BYTES: u64 = 128;

public const EInvalidZKProof: u64 = 0;
public const EProofAlreadyUsed: u64 = 1;
public const EInvalidPublicInputsLength: u64 = 2;
public const EInvalidMaxDistance: u64 = 3;
public const EInvalidCosine: u64 = 4;
public const EInvalidSpawnCoordinate: u64 = 5;
public const EInvalidRarity: u64 = 6;
public const EInvalidName: u64 = 7;
public const EInvalidWalrusBlob: u64 = 8;
public const EPublicInputTooWide: u64 = 9;

public struct AdminCap has key {
    id: UID,
}

public struct GameRegistry has key {
    id: UID,
    prepared_vk: PreparedVerifyingKey,
    used_nullifiers: Table<vector<u8>, bool>,
    catch_count: u64,
}

public struct CapturedYeti has key, store {
    id: UID,
    name: String,
    rarity: String,
    walrus_blob_id: String,
    spawn_id: u64,
    level: u64,
}

public struct YetiCaughtEvent has copy, drop {
    player: address,
    yeti_id: ID,
    name: String,
    rarity: String,
    walrus_blob_id: String,
    spawn_id: u64,
}

fun init(ctx: &mut TxContext) {
    transfer::transfer(AdminCap { id: object::new(ctx) }, ctx.sender());
}

/// Share the registry. The verifying key is the Arkworks compressed
/// `VerifyingKey<Bn254>` produced by `scripts/exportSuiVk.ts`.
/// Aborts roll the whole transaction back, so a bad key does not burn the cap.
public fun init_registry(cap: AdminCap, vk_bytes: vector<u8>, ctx: &mut TxContext) {
    let AdminCap { id } = cap;
    object::delete(id);

    let prepared_vk = groth16::prepare_verifying_key(&groth16::bn254(), &vk_bytes);
    transfer::share_object(GameRegistry {
        id: object::new(ctx),
        prepared_vk,
        used_nullifiers: table::new(ctx),
        catch_count: 0,
    });
}

public fun catch_count(registry: &GameRegistry): u64 {
    registry.catch_count
}

public entry fun catch_yeti(
    registry: &mut GameRegistry,
    proof_points_bytes: vector<u8>,
    public_inputs_bytes: vector<u8>,
    yeti_name: String,
    yeti_rarity: String,
    walrus_blob_id: String,
    ctx: &mut TxContext,
) {
    validate_metadata(&yeti_name, &yeti_rarity, &walrus_blob_id);
    let (nullifier, _spawn_lat, _spawn_lon, spawn_id, _cos, _max_dist) =
        parse_public_inputs(&public_inputs_bytes);

    assert!(!table::contains(&registry.used_nullifiers, nullifier), EProofAlreadyUsed);

    let proof_points = groth16::proof_points_from_bytes(proof_points_bytes);
    let public_inputs = groth16::public_proof_inputs_from_bytes(public_inputs_bytes);
    let valid = groth16::verify_groth16_proof(
        &groth16::bn254(),
        &registry.prepared_vk,
        &public_inputs,
        &proof_points,
    );
    assert!(valid, EInvalidZKProof);

    table::add(&mut registry.used_nullifiers, nullifier, true);
    registry.catch_count = registry.catch_count + 1;

    let yeti = CapturedYeti {
        id: object::new(ctx),
        name: yeti_name,
        rarity: yeti_rarity,
        walrus_blob_id,
        spawn_id,
        level: 1,
    };

    event::emit(YetiCaughtEvent {
        player: ctx.sender(),
        yeti_id: object::id(&yeti),
        name: yeti.name,
        rarity: yeti.rarity,
        walrus_blob_id: yeti.walrus_blob_id,
        spawn_id: yeti.spawn_id,
    });

    transfer::public_transfer(yeti, ctx.sender());
}

public(package) fun validate_metadata(name: &String, rarity: &String, blob: &String) {
    let name_len = string::length(name);
    assert!(name_len > 0 && name_len <= MAX_NAME_BYTES, EInvalidName);
    let raw = string::bytes(rarity);
    let common = b"Common";
    let rare = b"Rare";
    let legendary = b"Legendary";
    assert!(
        bytes_eq(raw, &common) || bytes_eq(raw, &rare) || bytes_eq(raw, &legendary),
        EInvalidRarity,
    );
    assert!(string::length(blob) <= MAX_BLOB_BYTES, EInvalidWalrusBlob);
}

/// Public inputs, in the order snarkjs emits them:
/// nullifierHash, spawnLat, spawnLon, spawnId, cosLatScaled, maxDistSq.
public(package) fun parse_public_inputs(bytes: &vector<u8>): (vector<u8>, u64, u64, u64, u64, u64) {
    assert!(bytes.length() == PUBLIC_INPUT_BYTES, EInvalidPublicInputsLength);

    let nullifier = copy_bytes(bytes, 0, 32);
    let spawn_lat = read_u64_le(bytes, 32);
    let spawn_lon = read_u64_le(bytes, 64);
    let spawn_id = read_u64_le(bytes, 96);
    let cos_lat = read_u64_le(bytes, 128);
    let max_dist = read_u64_le(bytes, 160);

    assert!(spawn_lat <= MAX_SCALED_LAT, EInvalidSpawnCoordinate);
    assert!(spawn_lon <= MAX_SCALED_LON, EInvalidSpawnCoordinate);
    assert!(max_dist == MAX_DIST_SQ, EInvalidMaxDistance);

    let band = spawn_lat / 1_000_000;
    let bands = cosine_bands();
    assert!(cos_lat == *bands[band], EInvalidCosine);

    (nullifier, spawn_lat, spawn_lon, spawn_id, cos_lat, max_dist)
}

fun read_u64_le(bytes: &vector<u8>, offset: u64): u64 {
    let mut i = 8;
    while (i < 32) {
        assert!(*bytes[offset + i] == 0, EPublicInputTooWide);
        i = i + 1;
    };

    let mut value = 0u64;
    let mut place = 1u64;
    i = 0;
    while (i < 8) {
        value = value + ((*bytes[offset + i] as u64) * place);
        if (i < 7) {
            place = place * 256;
        };
        i = i + 1;
    };
    value
}

fun copy_bytes(bytes: &vector<u8>, start: u64, len: u64): vector<u8> {
    let mut out = vector[];
    let mut i = 0;
    while (i < len) {
        out.push_back(*bytes[start + i]);
        i = i + 1;
    };
    out
}

fun bytes_eq(left: &vector<u8>, right: &vector<u8>): bool {
    if (left.length() != right.length()) {
        return false
    };
    let mut i = 0;
    while (i < left.length()) {
        if (*left[i] != *right[i]) {
            return false
        };
        i = i + 1;
    };
    true
}

/// floor(cos((band - 90) degrees) * 1000), with a floor of 1 at the poles.
/// Band 0 is latitude -90 and band 180 is latitude 90. The client uses this
/// same table on the scaled spawn latitude (`web/src/lib/zk/cosTable.ts`).
fun cosine_bands(): vector<u64> {
    vector[
        1, 17, 34, 52, 69, 87, 104, 121, 139, 156, 173, 190,
        207, 224, 241, 258, 275, 292, 309, 325, 342, 358, 374, 390,
        406, 422, 438, 453, 469, 484, 500, 515, 529, 544, 559, 573,
        587, 601, 615, 629, 642, 656, 669, 681, 694, 707, 719, 731,
        743, 754, 766, 777, 788, 798, 809, 819, 829, 838, 848, 857,
        866, 874, 882, 891, 898, 906, 913, 920, 927, 933, 939, 945,
        951, 956, 961, 965, 970, 974, 978, 981, 984, 987, 990, 992,
        994, 996, 997, 998, 999, 999, 1000, 999, 999, 998, 997, 996,
        994, 992, 990, 987, 984, 981, 978, 974, 970, 965, 961, 956,
        951, 945, 939, 933, 927, 920, 913, 906, 898, 891, 882, 874,
        866, 857, 848, 838, 829, 819, 809, 798, 788, 777, 766, 754,
        743, 731, 719, 707, 694, 681, 669, 656, 642, 629, 615, 601,
        587, 573, 559, 544, 529, 515, 500, 484, 469, 453, 438, 422,
        406, 390, 374, 358, 342, 325, 309, 292, 275, 258, 241, 224,
        207, 190, 173, 156, 139, 121, 104, 87, 69, 52, 34, 17,
        1,
    ]
}
