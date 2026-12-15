import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COS_BANDS } from "../zk/cosTable";
import { jpegContainsExif } from "./jpeg";

describe("jpeg camera metadata", () => {
  it("detects an EXIF segment and accepts a JPEG without one", () => {
    const withExif = Uint8Array.from([
      0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xd9,
    ]);
    const clean = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
    expect(jpegContainsExif(withExif)).toBe(true);
    expect(jpegContainsExif(clean)).toBe(false);
  });
});

describe("private proximity circuit", () => {
  it("hardcodes the 30 meter limit and publishes the spawn and the photo hash", () => {
    const source = readFileSync(new URL("../../../../circuits/proximity.circom", import.meta.url), "utf8");
    expect(source).toContain("72900 * 1000000");
    expect(source).not.toContain("signal input maxDistSq");
    expect(source).not.toContain("signal input cosLatScaled");
    expect(source).not.toContain("signal input spawnId");
    expect(source).not.toContain("signal input playerSalt");
    expect(source).toContain(
      "component main {public [spawnLat, spawnLon, hour, spawnIndex, jpegLo, jpegHi]} = YetiProximity()",
    );
    const match = source.match(/var COS\[181\] = \[([\s\S]*?)\]/);
    expect(match).not.toBeNull();
    const numbers = match?.[1].match(/\d+/g)?.map(Number) ?? [];
    expect(numbers).toEqual([...COS_BANDS]);
  });
});
