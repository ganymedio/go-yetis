#[test_only]
module go_yetis::public_inputs_tests;

use go_yetis::go_yetis;
use std::string;

fun push_u64(out: &mut vector<u8>, value: u64) {
    let mut i = 0;
    let mut rest = value;
    while (i < 8) {
        out.push_back(((rest % 256) as u8));
        rest = rest / 256;
        i = i + 1;
    };
    while (i < 32) {
        out.push_back(0);
        i = i + 1;
    };
}

fun inputs(
    spawn_lat: u64,
    spawn_lon: u64,
    spawn_id: u64,
    cos_lat: u64,
    max_dist: u64,
): vector<u8> {
    let mut out = vector[];
    let mut i = 0;
    while (i < 32) {
        out.push_back(0);
        i = i + 1;
    };
    push_u64(&mut out, spawn_lat);
    push_u64(&mut out, spawn_lon);
    push_u64(&mut out, spawn_id);
    push_u64(&mut out, cos_lat);
    push_u64(&mut out, max_dist);
    out
}

#[test]
fun accepts_equator_and_central_park_bands() {
    let equator = inputs(90_000_000, 180_000_000, 7, 1000, 72900);
    let (_n, lat, lon, spawn_id, cos_lat, max_dist) = go_yetis::parse_public_inputs(&equator);
    assert!(lat == 90_000_000);
    assert!(lon == 180_000_000);
    assert!(spawn_id == 7);
    assert!(cos_lat == 1000);
    assert!(max_dist == 72900);

    // 40.7812°N -> round((40.7812 + 90) * 1e6) = 130_781_200, band 130, cos 766.
    let park = inputs(130_781_200, 106_033_500, 42, 766, 72900);
    let (_n2, park_lat, _, _, park_cos, _) = go_yetis::parse_public_inputs(&park);
    assert!(park_lat == 130_781_200);
    assert!(park_cos == 766);
}

#[test, expected_failure(abort_code = go_yetis::EInvalidMaxDistance)]
fun rejects_a_wider_radius() {
    let bytes = inputs(90_000_000, 180_000_000, 1, 1000, 72901);
    go_yetis::parse_public_inputs(&bytes);
}

#[test, expected_failure(abort_code = go_yetis::EInvalidCosine)]
fun rejects_a_cosine_that_does_not_match_the_latitude_band() {
    let bytes = inputs(90_000_000, 180_000_000, 1, 999, 72900);
    go_yetis::parse_public_inputs(&bytes);
}

#[test, expected_failure(abort_code = go_yetis::EInvalidPublicInputsLength)]
fun rejects_a_short_public_input() {
    let bytes = vector[0u8];
    go_yetis::parse_public_inputs(&bytes);
}

#[test]
fun metadata_accepts_the_catalog_rarities() {
    go_yetis::validate_metadata(
        &string::utf8(b"Glacier King Yeti"),
        &string::utf8(b"Legendary"),
        &string::utf8(b""),
    );
    go_yetis::validate_metadata(
        &string::utf8(b"Frostbite Lofi"),
        &string::utf8(b"Common"),
        &string::utf8(b"blob"),
    );
}

#[test, expected_failure(abort_code = go_yetis::EInvalidRarity)]
fun rejects_an_unknown_rarity() {
    go_yetis::validate_metadata(
        &string::utf8(b"Yeti"),
        &string::utf8(b"Mythic"),
        &string::utf8(b""),
    );
}

#[test, expected_failure(abort_code = go_yetis::EInvalidName)]
fun rejects_an_empty_name() {
    go_yetis::validate_metadata(
        &string::utf8(b""),
        &string::utf8(b"Rare"),
        &string::utf8(b""),
    );
}
