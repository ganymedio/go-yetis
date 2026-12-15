/// Go Yetis photo contract.
///
/// The player meets one of the 5,555 mainnet Mystic Yetis, photographs it in
/// the camera, and mints that picture. The original Mystic Yeti stays with its
/// owner. This object stores the Walrus blob id of the photo and which Mystic
/// Yeti was in it.
///
/// The browser proves it is within 30 meters of a public spawn. Sui verifies
/// that BN254 Groth16 proof through `sui::groth16`. The player's coordinates
/// stay private. The proof publishes the spawn coordinates, the unix hour, the
/// spawn index, and the JPEG digest. This module recomputes the Mystic Yeti
/// number from those coordinates and requires the hour to be the current hour
/// or the previous one. The nullifier is that spawn and hour, so the spawn can
/// be minted once in that hour. The 30 meter limit and the longitude scale are
/// hardcoded in the circuit.
module go_yetis::go_yetis;

use std::string::{Self, String};
use sui::display_registry::{Self, DisplayRegistry};
use sui::event;
use sui::groth16::{Self, PreparedVerifyingKey};
use sui::hash;
use sui::object::{Self, ID};
use sui::table::{Self, Table};
use sui::transfer;
use sui::tx_context::TxContext;

const PUBLIC_INPUT_BYTES: u64 = 224;
const SPAWN_LAT_MAX: u64 = 180999999;
const SPAWN_LON_MAX: u64 = 360000000;
const SPAWN_INDEX_MAX: u64 = 255;
const DIGEST_BYTES: u64 = 32;
const MAX_NAME_BYTES: u64 = 48;
const MAX_CHARACTER_BYTES: u64 = 64;
const MAX_BLOB_BYTES: u64 = 128;
const MYSTIC_SUPPLY: u64 = 5555;

const EInvalidZKProof: u64 = 0;
const EProofAlreadyUsed: u64 = 1;
const EInvalidPublicInputsLength: u64 = 2;
const EInvalidRarity: u64 = 6;
const EInvalidName: u64 = 7;
const EInvalidWalrusBlob: u64 = 8;
const EInvalidMysticNumber: u64 = 10;
const EInvalidJpegDigest: u64 = 11;
const EExifPresent: u64 = 12;
const EStaleSpawn: u64 = 13;
const ESpawnMismatch: u64 = 14;

public struct AdminCap has key {
    id: UID,
}

public struct GameRegistry has key {
    id: UID,
    prepared_vk: PreparedVerifyingKey,
    used_nullifiers: Table<vector<u8>, bool>,
    catch_count: u64,
}

/// The minted picture. `name`, `rarity`, and `character` describe the Mystic Yeti
/// in the photo. `walrus_blob_id` is the photo itself.
public struct YetiPhoto has key, store {
    id: UID,
    name: String,
    rarity: String,
    character: String,
    walrus_blob_id: String,
    /// Number of the mainnet Mystic Yeti in the photo, from 1 to 5555.
    mystic_number: u64,
    /// Object id of that mainnet Mystic Yeti. The original NFT is not transferred.
    mystic_object: address,
    /// `sui::hash::blake2b256` of the exact JPEG bytes stored on Walrus.
    jpeg_digest: vector<u8>,
}

public struct PhotoMintedEvent has copy, drop {
    player: address,
    photo_id: ID,
    name: String,
    rarity: String,
    character: String,
    walrus_blob_id: String,
    mystic_number: u64,
    mystic_object: address,
    jpeg_digest: vector<u8>,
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

public entry fun mint_photo(
    registry: &mut GameRegistry,
    proof_points_bytes: vector<u8>,
    public_inputs_bytes: vector<u8>,
    yeti_name: String,
    yeti_rarity: String,
    character: String,
    walrus_blob_id: String,
    mystic_number: u64,
    mystic_object: address,
    jpeg_bytes: vector<u8>,
    jpeg_digest: vector<u8>,
    ctx: &mut TxContext,
) {
    validate_metadata(&yeti_name, &yeti_rarity, &character, &walrus_blob_id);
    assert!(mystic_number >= 1 && mystic_number <= MYSTIC_SUPPLY, EInvalidMysticNumber);
    assert!(mystic_object != @0x0, EInvalidMysticNumber);
    assert_clean_committed(jpeg_bytes, &jpeg_digest);
    let claim = parse_public_inputs(&public_inputs_bytes);
    assert_claim_matches(&claim, mystic_number, &jpeg_digest, ctx.epoch_timestamp_ms());

    assert!(!table::contains(&registry.used_nullifiers, claim.nullifier), EProofAlreadyUsed);

    let proof_points = groth16::proof_points_from_bytes(proof_points_bytes);
    let public_inputs = groth16::public_proof_inputs_from_bytes(public_inputs_bytes);
    let valid = groth16::verify_groth16_proof(
        &groth16::bn254(),
        &registry.prepared_vk,
        &public_inputs,
        &proof_points,
    );
    assert!(valid, EInvalidZKProof);

    table::add(&mut registry.used_nullifiers, claim.nullifier, true);
    registry.catch_count = registry.catch_count + 1;

    let photo = YetiPhoto {
        id: object::new(ctx),
        name: yeti_name,
        rarity: yeti_rarity,
        character,
        walrus_blob_id,
        mystic_number,
        mystic_object,
        jpeg_digest,
    };

    event::emit(PhotoMintedEvent {
        player: ctx.sender(),
        photo_id: object::id(&photo),
        name: photo.name,
        rarity: photo.rarity,
        character: photo.character,
        walrus_blob_id: photo.walrus_blob_id,
        mystic_number: photo.mystic_number,
        mystic_object: photo.mystic_object,
        jpeg_digest: photo.jpeg_digest,
    });

    transfer::public_transfer(photo, ctx.sender());
}

public(package) fun validate_metadata(name: &String, rarity: &String, character: &String, blob: &String) {
    let name_len = string::length(name);
    assert!(name_len > 0 && name_len <= MAX_NAME_BYTES, EInvalidName);
    let raw = string::bytes(rarity);
    let og = b"OG";
    let sage = b"Sage";
    let legend = b"Legend";
    let mystic = b"Mystic";
    assert!(
        bytes_eq(raw, &og) || bytes_eq(raw, &sage) || bytes_eq(raw, &legend) || bytes_eq(raw, &mystic),
        EInvalidRarity,
    );
    assert!(string::length(character) <= MAX_CHARACTER_BYTES, EInvalidName);
    let blob_len = string::length(blob);
    assert!(blob_len > 0 && blob_len <= MAX_BLOB_BYTES, EInvalidWalrusBlob);
}

/// `sui::hash::blake2b256` of the JPEG. exifaway recomputes this from the Walrus blob.
public fun jpeg_digest(bytes: &vector<u8>): vector<u8> {
    hash::blake2b256(bytes)
}

/// True when a JPEG still has an APP1 segment, which is where EXIF and GPS live.
/// The scan stops at the image data. exifaway dry-runs this on Sui for free.
public fun jpeg_has_app1(bytes: &vector<u8>): bool {
    let len = bytes.length();
    if (len < 4 || bytes[0] != 0xff || bytes[1] != 0xd8) {
        return false
    };
    let mut offset = 2;
    while (offset + 3 < len) {
        if (bytes[offset] != 0xff) {
            return false
        };
        let marker = bytes[offset + 1];
        if (marker == 0xd9 || marker == 0xda) {
            return false
        };
        if (marker == 0xe1) {
            return true
        };
        let length = ((bytes[offset + 2] as u64) << 8) + (bytes[offset + 3] as u64);
        if (length < 2 || offset + 2 + length > len) {
            return false
        };
        offset = offset + 2 + length;
    };
    false
}

/// Dry-run entry. Checks the Sui hash and the marker scan against the published bytes.
public fun assert_clean_committed(bytes: vector<u8>, expected_digest: &vector<u8>) {
    assert!(expected_digest.length() == DIGEST_BYTES, EInvalidJpegDigest);
    assert!(jpeg_digest(&bytes) == *expected_digest, EInvalidJpegDigest);
    assert!(!jpeg_has_app1(&bytes), EExifPresent);
}

/// Dry-run entry for a photo that is too large to send whole. Scans the header only.
public fun assert_no_app1(bytes: vector<u8>) {
    assert!(!jpeg_has_app1(&bytes), EExifPresent);
}

public struct ProofClaim has drop {
    nullifier: vector<u8>,
    spawn_lat: u64,
    spawn_lon: u64,
    hour: u64,
    index: u64,
    jpeg_lo: vector<u8>,
    jpeg_hi: vector<u8>,
}

public(package) fun claim_nullifier(claim: &ProofClaim): vector<u8> { claim.nullifier }
public(package) fun claim_spawn_lat(claim: &ProofClaim): u64 { claim.spawn_lat }
public(package) fun claim_jpeg_lo(claim: &ProofClaim): vector<u8> { claim.jpeg_lo }

/// Public signals, in snarkjs order: nullifier, spawn latitude, spawn longitude,
/// unix hour, spawn index, then the JPEG digest split into two 16-byte limbs.
public(package) fun parse_public_inputs(bytes: &vector<u8>): ProofClaim {
    assert!(bytes.length() == PUBLIC_INPUT_BYTES, EInvalidPublicInputsLength);
    ProofClaim {
        nullifier: copy_bytes(bytes, 0, 32),
        spawn_lat: field_u64(bytes, 32),
        spawn_lon: field_u64(bytes, 64),
        hour: field_u64(bytes, 96),
        index: field_u64(bytes, 128),
        jpeg_lo: field_limb(bytes, 160),
        jpeg_hi: field_limb(bytes, 192),
    }
}

/// The Yeti number the spawn coordinates, hour, and index select.
public(package) fun mystic_for_spawn(spawn_lat: u64, spawn_lon: u64, hour: u64, index: u64): u64 {
    let mixed =
        abs_micro(spawn_lat, 90000000) * 131
        + abs_micro(spawn_lon, 180000000) * 17
        + (hour % 1000000) * 1009
        + index * 97;
    (mixed % MYSTIC_SUPPLY) + 1
}

fun assert_claim_matches(claim: &ProofClaim, mystic_number: u64, jpeg_digest: &vector<u8>, now_ms: u64) {
    assert!(claim.spawn_lat <= SPAWN_LAT_MAX, ESpawnMismatch);
    assert!(claim.spawn_lon <= SPAWN_LON_MAX, ESpawnMismatch);
    assert!(claim.index <= SPAWN_INDEX_MAX, ESpawnMismatch);
    let now_hour = now_ms / 3600000;
    assert!(claim.hour == now_hour || claim.hour + 1 == now_hour, EStaleSpawn);
    assert!(mystic_number == mystic_for_spawn(claim.spawn_lat, claim.spawn_lon, claim.hour, claim.index), EInvalidMysticNumber);
    let mut digest = claim.jpeg_lo;
    digest.append(claim.jpeg_hi);
    assert!(digest == *jpeg_digest, EInvalidJpegDigest);
}

fun abs_micro(scaled: u64, origin: u64): u64 {
    let micro = if (scaled >= origin) { scaled - origin } else { origin - scaled };
    micro % 1000000
}

fun field_u64(bytes: &vector<u8>, start: u64): u64 {
    let mut i = 8;
    while (i < 32) {
        assert!(bytes[start + i] == 0, ESpawnMismatch);
        i = i + 1;
    };
    let mut value = 0;
    let mut shift = 0;
    while (shift < 8) {
        value = value + ((bytes[start + shift] as u64) << ((shift * 8) as u8));
        shift = shift + 1;
    };
    value
}

fun field_limb(bytes: &vector<u8>, start: u64): vector<u8> {
    let mut i = 16;
    while (i < 32) {
        assert!(bytes[start + i] == 0, EInvalidJpegDigest);
        i = i + 1;
    };
    copy_bytes(bytes, start, 16)
}

fun copy_bytes(bytes: &vector<u8>, start: u64, len: u64): vector<u8> {
    let mut out = vector[];
    let mut i = 0;
    while (i < len) {
        out.push_back(bytes[start + i]);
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
        if (left[i] != right[i]) {
            return false
        };
        i = i + 1;
    };
    true
}

/// Publish the wallet card for every YetiPhoto of this type.
/// `image_url` is a Display template and may include `{walrus_blob_id}`.
/// The sender keeps `DisplayCap` so the card can be edited later.
public fun create_display(
    registry: &mut DisplayRegistry,
    image_url: String,
    project_url: String,
    ctx: &mut TxContext,
) {
    let (mut display, cap) = display_registry::new(
        registry,
        internal::permit<YetiPhoto>(),
        ctx,
    );
    display_registry::set(
        &mut display,
        &cap,
        string::utf8(b"name"),
        string::utf8(b"Photo with {name}"),
    );
    display_registry::set(
        &mut display,
        &cap,
        string::utf8(b"description"),
        string::utf8(b"Photograph of Mystic Yeti #{mystic_number}."),
    );
    display_registry::set(&mut display, &cap, string::utf8(b"image_url"), image_url);
    display_registry::set(&mut display, &cap, string::utf8(b"thumbnail_url"), image_url);
    display_registry::set(&mut display, &cap, string::utf8(b"project_url"), project_url);
    transfer::public_transfer(cap, ctx.sender());
    display_registry::share(display);
}

/// floor(cos((band - 90) degrees) * 1000), with a floor of 1 at the poles.
/// Band 0 is latitude -90 and band 180 is latitude 90. The circuit enforces
/// this table against the private spawn latitude. It stays in the source so
/// `web/src/lib/zk/cosTable.ts` can be checked against it.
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
