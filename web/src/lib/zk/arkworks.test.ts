import { bn254 } from "@noble/curves/bn254";
import { describe, expect, it } from "vitest";
import { serializeG1, serializeG2 } from "./arkworks";

describe("arkworks compression", () => {
  it("encodes the BN254 generator as 32 bytes and flips the sign bit for -y", () => {
    const affine = bn254.G1.ProjectivePoint.BASE.toAffine();
    const positive = serializeG1(affine.x, affine.y);
    const negativeY = (bn254.fields.Fp.ORDER - affine.y) % bn254.fields.Fp.ORDER;
    const negative = serializeG1(affine.x, negativeY);
    expect(positive).toHaveLength(32);
    expect(negative).toHaveLength(32);
    expect(positive[31] & 0x80).not.toBe(negative[31] & 0x80);
  });

  it("encodes a G2 generator as 64 bytes", () => {
    const affine = bn254.G2.ProjectivePoint.BASE.toAffine();
    const bytes = serializeG2(affine.x, affine.y);
    expect(bytes).toHaveLength(64);
  });
});
