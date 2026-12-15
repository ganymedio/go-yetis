pragma circom 2.1.6;

include "circomlib/circuits/bitify.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/poseidon.circom";

// Proves the player is within ~30m of a public spawn. The player's coordinates
// stay private. The spawn, the hour, the spawn index, and the photo hash are
// public, and the nullifier is Poseidon of that public spawn so one spawn
// can be minted once per hour.
//
// Coordinates are microdegrees shifted into the positive range:
//   lat_int = round((lat + 90) * 1e6)     // 0 .. 180_000_000
//   lon_int = round((lon + 180) * 1e6)    // 0 .. 360_000_000
// One unit is ~0.111m. Longitude is scaled by cos(spawn latitude band),
// itself scaled by 1000. The squared threshold is hardcoded at 270^2 = 72900:
//   (dLon * cosLatScaled)^2 + (dLat * 1000)^2 <= 72900 * 1_000_000
// The cosine band is derived from the spawn latitude, using the same
// table as web/src/lib/zk/cosTable.ts and contracts/sources/go_yetis.move.
template YetiProximity() {
    signal input playerLat;
    signal input playerLon;
    signal input spawnLat;
    signal input spawnLon;
    signal input hour;
    signal input spawnIndex;
    signal input jpegLo;
    signal input jpegHi;

    signal output nullifierHash;

    component playerLatRange = Num2Bits(28);
    playerLatRange.in <== playerLat;
    component playerLonRange = Num2Bits(29);
    playerLonRange.in <== playerLon;
    component spawnLatRange = Num2Bits(28);
    spawnLatRange.in <== spawnLat;
    component spawnLonRange = Num2Bits(29);
    spawnLonRange.in <== spawnLon;

    // band = floor(spawnLat / 1_000_000), rem = spawnLat % 1_000_000.
    signal band <-- spawnLat \ 1000000;
    signal rem <-- spawnLat % 1000000;
    component bandBits = Num2Bits(8);
    bandBits.in <== band;
    component remBits = Num2Bits(20);
    remBits.in <== rem;
    component remOk = LessThan(20);
    remOk.in[0] <== rem;
    remOk.in[1] <== 1000000;
    remOk.out === 1;
    component bandOk = LessEqThan(8);
    bandOk.in[0] <== band;
    bandOk.in[1] <== 180;
    bandOk.out === 1;
    band * 1000000 + rem === spawnLat;

    var COS[181] = [
        1, 17, 34, 52, 69, 87, 104, 121, 139, 156, 173, 190, 207, 224, 241, 258, 275, 292, 309, 325,
        342, 358, 374, 390, 406, 422, 438, 453, 469, 484, 500, 515, 529, 544, 559, 573, 587, 601, 615,
        629, 642, 656, 669, 681, 694, 707, 719, 731, 743, 754, 766, 777, 788, 798, 809, 819, 829, 838,
        848, 857, 866, 874, 882, 891, 898, 906, 913, 920, 927, 933, 939, 945, 951, 956, 961, 965, 970,
        974, 978, 981, 984, 987, 990, 992, 994, 996, 997, 998, 999, 999, 1000, 999, 999, 998, 997, 996,
        994, 992, 990, 987, 984, 981, 978, 974, 970, 965, 961, 956, 951, 945, 939, 933, 927, 920, 913,
        906, 898, 891, 882, 874, 866, 857, 848, 838, 829, 819, 809, 798, 788, 777, 766, 754, 743, 731,
        719, 707, 694, 681, 669, 656, 642, 629, 615, 601, 587, 573, 559, 544, 529, 515, 500, 484, 469,
        453, 438, 422, 406, 390, 374, 358, 342, 325, 309, 292, 275, 258, 241, 224, 207, 190, 173, 156,
        139, 121, 104, 87, 69, 52, 34, 17, 1
    ];

    component bandEq[181];
    signal picked[181];
    signal cosSum[181];
    for (var i = 0; i < 181; i++) {
        bandEq[i] = IsEqual();
        bandEq[i].in[0] <== band;
        bandEq[i].in[1] <== i;
        picked[i] <== bandEq[i].out * COS[i];
        if (i == 0) {
            cosSum[i] <== picked[i];
        } else {
            cosSum[i] <== cosSum[i - 1] + picked[i];
        }
    }
    signal cosLatScaled;
    cosLatScaled <== cosSum[180];

    signal dLat <== playerLat - spawnLat;
    signal dLon <== playerLon - spawnLon;
    signal dx <== dLon * cosLatScaled;
    signal dy <== dLat * 1000;
    signal dxSq <== dx * dx;
    signal dySq <== dy * dy;
    signal distSq <== dxSq + dySq;

    component inRange = LessEqThan(64);
    inRange.in[0] <== distSq;
    inRange.in[1] <== 72900 * 1000000;
    inRange.out === 1;

    component hourBits = Num2Bits(40);
    hourBits.in <== hour;
    component indexBits = Num2Bits(8);
    indexBits.in <== spawnIndex;
    component jpegLoBits = Num2Bits(128);
    jpegLoBits.in <== jpegLo;
    component jpegHiBits = Num2Bits(128);
    jpegHiBits.in <== jpegHi;

    component hasher = Poseidon(4);
    hasher.inputs[0] <== spawnLat;
    hasher.inputs[1] <== spawnLon;
    hasher.inputs[2] <== hour;
    hasher.inputs[3] <== spawnIndex;
    nullifierHash <== hasher.out;
}

component main {public [spawnLat, spawnLon, hour, spawnIndex, jpegLo, jpegHi]} = YetiProximity();
