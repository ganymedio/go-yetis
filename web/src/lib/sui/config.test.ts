import { describe, expect, it } from "vitest";
import { resolveSuiNetwork } from "exifaway/networks";

describe("sui network", () => {
  it("defaults to testnet and accepts mainnet", () => {
    expect(resolveSuiNetwork(undefined)).toBe("testnet");
    expect(resolveSuiNetwork("")).toBe("testnet");
    expect(resolveSuiNetwork("mainnet")).toBe("mainnet");
  });

  it("rejects any other name", () => {
    expect(() => resolveSuiNetwork("devnet")).toThrow(/testnet or mainnet/);
  });
});
