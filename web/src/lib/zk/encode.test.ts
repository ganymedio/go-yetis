import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COS_BANDS } from "./cosTable";
import { cosineForScaledLatitude, scaleLatitude, scaleLongitude } from "./encode";

describe("coordinate scaling", () => {
  it("matches the contract bands for the equator and Central Park", () => {
    expect(COS_BANDS).toHaveLength(181);
    expect(scaleLatitude(0)).toBe(90_000_000n);
    expect(cosineForScaledLatitude(90_000_000n)).toBe(1000);
    expect(scaleLatitude(40.7812)).toBe(130_781_200n);
    expect(cosineForScaledLatitude(130_781_200n)).toBe(766);
    expect(scaleLongitude(-73.9665)).toBe(106_033_500n);
    expect(COS_BANDS[0]).toBe(1);
    expect(COS_BANDS[180]).toBe(1);
  });

  it("uses the same cosine table as the Move contract", () => {
    const source = readFileSync(
      new URL("../../../../contracts/sources/go_yetis.move", import.meta.url),
      "utf8",
    );
    const match = source.match(/fun cosine_bands\(\): vector<u64> \{\s*vector\[([\s\S]*?)\]/);
    expect(match).not.toBeNull();
    const numbers = match?.[1].match(/\d+/g)?.map(Number) ?? [];
    expect(numbers).toEqual([...COS_BANDS]);
  });
});
