import { describe, expect, it } from "vitest";
import { requiredRaw } from "./coinValue";

describe("requiredRaw", () => {
  it("prices a stablecoin from the SUI fee", () => {
    // 0.02 SUI at $2 is $0.04, which is 40000 raw USDC units at 6 decimals.
    expect(requiredRaw(20_000_000n, 2, 1, 6)).toBe(40_000n);
  });

  it("rounds a partial token up", () => {
    expect(requiredRaw(20_000_000n, 2, 3, 6)).toBe(13_334n);
  });
});
