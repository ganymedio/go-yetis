#[test_only]
module go_yetis::public_inputs_tests;

use go_yetis::go_yetis;
use std::string;

fun zeros(n: u64): vector<u8> {
    let mut out = vector[];
    let mut i = 0;
    while (i < n) {
        out.push_back(0);
        i = i + 1;
    };
    out
}

#[test]
fun reads_the_spawn_claim() {
    let mut bytes = zeros(224);
    *vector::borrow_mut(&mut bytes, 32) = 1;
    let claim = go_yetis::parse_public_inputs(&bytes);
    assert!(go_yetis::claim_nullifier(&claim).length() == 32);
    assert!(go_yetis::claim_spawn_lat(&claim) == 1);
    assert!(go_yetis::claim_jpeg_lo(&claim).length() == 16);
}

#[test, expected_failure(abort_code = 2)]
fun rejects_a_proof_with_the_wrong_public_length() {
    go_yetis::parse_public_inputs(&zeros(32));
}

#[test]
fun mystic_number_matches_the_client_formula() {
    // lat 40.7812, lon -73.9665, hour 10, index 0.
    let number = go_yetis::mystic_for_spawn(130781200, 106033500, 10, 0);
    assert!(number == 781);
}

#[test, expected_failure(abort_code = 2)]
fun rejects_a_short_public_input() {
    let bytes = vector[0u8];
    go_yetis::parse_public_inputs(&bytes);
}

#[test]
fun metadata_accepts_the_mystic_tiers() {
    go_yetis::validate_metadata(
        &string::utf8(b"Mystic Yeti #758"),
        &string::utf8(b"Mystic"),
        &string::utf8(b"Bubble Yeti"),
        &string::utf8(b"blob"),
    );
    go_yetis::validate_metadata(
        &string::utf8(b"Mystic Yeti #1418"),
        &string::utf8(b"Sage"),
        &string::utf8(b""),
        &string::utf8(b"blob"),
    );
    go_yetis::validate_metadata(
        &string::utf8(b"Mystic Yeti #1"),
        &string::utf8(b"OG"),
        &string::utf8(b""),
        &string::utf8(b"blob"),
    );
    go_yetis::validate_metadata(
        &string::utf8(b"Mystic Yeti #2"),
        &string::utf8(b"Legend"),
        &string::utf8(b""),
        &string::utf8(b"blob"),
    );
}

#[test, expected_failure(abort_code = 8)]
fun rejects_a_photo_with_no_blob() {
    go_yetis::validate_metadata(
        &string::utf8(b"Mystic Yeti #1"),
        &string::utf8(b"OG"),
        &string::utf8(b""),
        &string::utf8(b""),
    );
}

#[test, expected_failure(abort_code = 6)]
fun rejects_an_unknown_rarity() {
    go_yetis::validate_metadata(
        &string::utf8(b"Mystic Yeti #1"),
        &string::utf8(b"Common"),
        &string::utf8(b""),
        &string::utf8(b"blob"),
    );
}

#[test, expected_failure(abort_code = 7)]
fun rejects_an_empty_name() {
    go_yetis::validate_metadata(
        &string::utf8(b""),
        &string::utf8(b"OG"),
        &string::utf8(b""),
        &string::utf8(b""),
    );
}

#[test]
fun blake2b256_of_a_clean_jpeg_matches_the_published_vector() {
    let bytes = vector[0xff, 0xd8, 0xff, 0xd9];
    let digest = go_yetis::jpeg_digest(&bytes);
    let expected = vector[
        31, 40, 241, 33, 127, 115, 38, 14, 17, 156, 102, 151, 161, 95, 72, 124,
        247, 135, 218, 168, 37, 48, 7, 246, 123, 108, 183, 0, 105, 1, 35, 237,
    ];
    assert!(digest == expected);
    assert!(!go_yetis::jpeg_has_app1(&bytes));
}

#[test]
fun an_app1_segment_is_exif() {
    let bytes = vector[
        0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xd9,
    ];
    assert!(go_yetis::jpeg_has_app1(&bytes));
}

#[test]
fun a_clean_photo_passes_the_mint_scan() {
    let bytes = vector[0xff, 0xd8, 0xff, 0xd9];
    let digest = go_yetis::jpeg_digest(&bytes);
    go_yetis::assert_clean_committed(bytes, &digest);
}

#[test, expected_failure(abort_code = 12)]
fun the_mint_scan_rejects_exif() {
    let bytes = vector[
        0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xd9,
    ];
    let digest = go_yetis::jpeg_digest(&bytes);
    go_yetis::assert_clean_committed(bytes, &digest);
}
