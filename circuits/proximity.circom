pragma circom 2.1.6;

include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/poseidon.circom";

// Proves the player is within ~30m of a public spawn without revealing
// player latitude, longitude, or the salt used to hide the nullifier.
//
// Coordinates are microdegrees shifted into the positive range:
//   lat_int = round((lat + 90) * 1e6)     // 0 .. 180_000_000
//   lon_int = round((lon + 180) * 1e6)    // 0 .. 360_000_000
// One unit is ~0.111m. Longitude is scaled by cos(spawn latitude band),
// itself scaled by 1000, so the same radius works from the equator to
// the poles. The squared threshold is 270^2 = 72900, then multiplied by
// 1_000_000 to cancel the cosine scale:
//   (dLon * cosLatScaled)^2 + (dLat * 1000)^2 <= maxDistSq * 1_000_000
template YetiProximity() {
    signal input playerLat;
    signal input playerLon;
    signal input playerSalt;

    signal input spawnLat;
    signal input spawnLon;
    signal input spawnId;
    signal input cosLatScaled;
    signal input maxDistSq;

    signal output nullifierHash;

    // Keep every coordinate inside the bit width the contract reads back,
    // so a field element cannot alias a small GPS value.
    component playerLatRange = Num2Bits(28);
    playerLatRange.in <== playerLat;
    component playerLonRange = Num2Bits(29);
    playerLonRange.in <== playerLon;
    component spawnLatRange = Num2Bits(28);
    spawnLatRange.in <== spawnLat;
    component spawnLonRange = Num2Bits(29);
    spawnLonRange.in <== spawnLon;
    component cosRange = Num2Bits(10);
    cosRange.in <== cosLatScaled;
    component distRange = Num2Bits(17);
    distRange.in <== maxDistSq;
    component spawnIdRange = Num2Bits(64);
    spawnIdRange.in <== spawnId;

    signal dLat <== playerLat - spawnLat;
    signal dLon <== playerLon - spawnLon;

    // A negative delta wraps in the field. Its square still equals the
    // square of the small integer, because (p - a)^2 ≡ a^2 (mod p).
    signal dx <== dLon * cosLatScaled;
    signal dy <== dLat * 1000;
    signal distSq <== dx * dx + dy * dy;

    component inRange = LessEqThan(64);
    inRange.in[0] <== distSq;
    inRange.in[1] <== maxDistSq * 1000000;
    inRange.out === 1;

    component hasher = Poseidon(4);
    hasher.inputs[0] <== playerLat;
    hasher.inputs[1] <== playerLon;
    hasher.inputs[2] <== spawnId;
    hasher.inputs[3] <== playerSalt;
    nullifierHash <== hasher.out;
}

component main {public [spawnLat, spawnLon, spawnId, cosLatScaled, maxDistSq]} = YetiProximity();
