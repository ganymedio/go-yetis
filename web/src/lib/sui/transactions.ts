import { Transaction } from "@mysten/sui/transactions";
import type { YetiSpawn } from "../spawns/types";
import type { SuiProofPayload } from "../zk/prover";
import { contractConfigured, suiConfig } from "./config";

export function buildCatchTransaction(
  proof: SuiProofPayload,
  spawn: YetiSpawn,
  walrusBlobId: string,
  jpegDigest: Uint8Array,
  jpegBytes: Uint8Array,
): Transaction {
  if (!contractConfigured()) {
    throw new Error("Set NEXT_PUBLIC_PACKAGE_ID and NEXT_PUBLIC_REGISTRY_ID after publishing the contract.");
  }
  const tx = new Transaction();
  // Slush reserves this whole amount up front. The mint uses a few hundredths of a SUI.
  tx.setGasBudget(50_000_000);
  // Testnet SUI lives on the address itself, so there is no coin object to attach.
  tx.setGasPayment([]);
  tx.moveCall({
    target: `${suiConfig.packageId}::go_yetis::mint_photo`,
    arguments: [
      tx.object(suiConfig.registryId),
      tx.pure.vector("u8", Array.from(proof.proofPointsBytes)),
      tx.pure.vector("u8", Array.from(proof.publicInputsBytes)),
      tx.pure.string(spawn.name),
      tx.pure.string(spawn.rarity),
      tx.pure.string(spawn.character),
      tx.pure.string(walrusBlobId),
      tx.pure.u64(spawn.mysticNumber),
      tx.pure.address(spawn.mysticObjectId),
      tx.pure.vector("u8", Array.from(jpegBytes)),
      tx.pure.vector("u8", Array.from(jpegDigest)),
    ],
  });
  return tx;
}
