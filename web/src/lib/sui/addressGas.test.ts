import { describe, expect, it } from "vitest";
import { addressGasExpiration } from "./addressGas";

describe("addressGasExpiration", () => {
  it("opens a two-epoch window on the current chain", () => {
    const expiration = addressGasExpiration({ epoch: "1307", chainId: "69WiPg3DAQiwdxfncX6wYQ2siKwAe6L9BZthQea3JNMD", gasPrice: "1000" }, 7);
    expect(expiration).toEqual({
      $kind: "ValidDuring",
      ValidDuring: {
        minEpoch: "1307",
        maxEpoch: "1308",
        minTimestamp: null,
        maxTimestamp: null,
        chain: "69WiPg3DAQiwdxfncX6wYQ2siKwAe6L9BZthQea3JNMD",
        nonce: 7,
      },
    });
  });
});
