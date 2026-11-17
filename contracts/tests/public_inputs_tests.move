#[test_only]
module go_yetis::public_inputs_tests;

use go_yetis::go_yetis;
use std::string;

fun nullifier_only(): vector<u8> {
    let mut out = vector[];
    let mut i = 0;
    while (i < 32) {
        out.push_back((i as u8));
        i = i + 1;
    };
    out
}

#[test]
fun accepts_a_nullifier_and_nothing_else() {
    let bytes = nullifier_only();
    let nullifier = go_yetis::parse_public_inputs(&bytes);
    assert!(nullifier.length() == 32);
    assert!(nullifier[0] == 0);
    assert!(nullifier[31] == 31);
}

#[test, expected_failure(abort_code = go_yetis::EInvalidPublicInputsLength)]
fun rejects_a_proof_that_still_carries_coordinates() {
    let mut bytes = nullifier_only();
    let mut i = 0;
    while (i < 32) {
        bytes.push_back(0);
        i = i + 1;
    };
    go_yetis::parse_public_inputs(&bytes);
}

#[test, expected_failure(abort_code = go_yetis::EInvalidPublicInputsLength)]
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

#[test, expected_failure(abort_code = go_yetis::EInvalidWalrusBlob)]
fun rejects_a_photo_with_no_blob() {
    go_yetis::validate_metadata(
        &string::utf8(b"Mystic Yeti #1"),
        &string::utf8(b"OG"),
        &string::utf8(b""),
        &string::utf8(b""),
    );
}

#[test, expected_failure(abort_code = go_yetis::EInvalidRarity)]
fun rejects_an_unknown_rarity() {
    go_yetis::validate_metadata(
        &string::utf8(b"Mystic Yeti #1"),
        &string::utf8(b"Common"),
        &string::utf8(b""),
        &string::utf8(b"blob"),
    );
}

#[test, expected_failure(abort_code = go_yetis::EInvalidName)]
fun rejects_an_empty_name() {
    go_yetis::validate_metadata(
        &string::utf8(b""),
        &string::utf8(b"OG"),
        &string::utf8(b""),
        &string::utf8(b""),
    );
}
