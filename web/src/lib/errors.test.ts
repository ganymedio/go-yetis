import { describe, expect, it } from "vitest";
import { explainError } from "./errors";

describe("explainError", () => {
  it("says a rejected submit never minted", () => {
    const explained = explainError("invalid%20read_mask%20path:%20transaction.effects");
    expect(explained.summary).toMatch(/never reached Sui/);
    expect(explained.summary).toMatch(/not minted/);
    expect(explained.href).toBeNull();
  });

  it("turns a recorded failure into a sentence and a link", () => {
    const explained = explainError(
      "The transaction failed on Sui testnet: MoveAbort(go_yetis, 12). https://suiscan.xyz/testnet/tx/ABC123xyz",
    );
    expect(explained.summary).toMatch(/camera metadata/);
    expect(explained.summary).toMatch(/recorded the failed mint/);
    expect(explained.href).toBe("https://suiscan.xyz/testnet/tx/ABC123xyz");
    expect(explained.hrefLabel).toBe("View the transaction on testnet");
  });

  it("keeps sentences that are already clear", () => {
    expect(explainError("Take the photo before minting it.").summary).toBe("Take the photo before minting it.");
  });

  it("does not tell a funded address balance to buy more SUI", () => {
    expect(explainError("Insufficient SUI for gas").summary).toMatch(/could not pay gas/);
    expect(explainError("Insufficient SUI for gas").summary).not.toMatch(/needs more/);
  });

  it("explains a wallet rejection", () => {
    expect(explainError("User rejected the request.", "wallet").summary).toMatch(/did not sign/);
  });

  it("does not call a proof failure a mint", () => {
    expect(explainError("proof::broken 0xabc123456789", "proof").summary).toMatch(/location proof/);
  });
});
