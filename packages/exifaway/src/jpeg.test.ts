import { describe, expect, it } from "vitest";
import { blake2b256, jpegContainsExif, jpegScanPrefix } from "./jpeg.ts";
import { judgeLocally } from "./judge.ts";
import { photoFromObject } from "./suiCheck.ts";

const CLEAN = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
const WITH_EXIF = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xd9,
]);
const CLEAN_DIGEST = Uint8Array.from([
  31, 40, 241, 33, 127, 115, 38, 14, 17, 156, 102, 151, 161, 95, 72, 124, 247, 135, 218, 168, 37, 48, 7, 246,
  123, 108, 183, 0, 105, 1, 35, 237,
]);

describe("exifaway", () => {
  it("uses the same BLAKE2b-256 vector as the Move package", () => {
    expect(blake2b256(CLEAN)).toEqual(CLEAN_DIGEST);
    expect(jpegContainsExif(CLEAN)).toBe(false);
    expect(jpegContainsExif(WITH_EXIF)).toBe(true);
    expect(jpegScanPrefix(WITH_EXIF)).toEqual(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1]));
  });

  it("accepts a photo only when the Sui digest matches and EXIF is gone", () => {
    expect(judgeLocally(CLEAN, CLEAN_DIGEST)).toEqual({ digestMatches: true, hasExif: false });
    expect(judgeLocally(WITH_EXIF, CLEAN_DIGEST).hasExif).toBe(true);
    expect(judgeLocally(CLEAN, new Uint8Array(32)).digestMatches).toBe(false);
  });

  it("reads the digest and blob id from a YetiPhoto", () => {
    const photo = photoFromObject("0xphoto", {
      type: "0xabc::go_yetis::YetiPhoto",
      fields: { walrus_blob_id: "blob", jpeg_digest: [...CLEAN_DIGEST] },
    });
    expect(photo.packageId).toBe("0xabc");
    expect(photo.walrusBlobId).toBe("blob");
    expect(photo.digest).toEqual(CLEAN_DIGEST);
  });
});
