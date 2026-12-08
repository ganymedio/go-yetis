import { Transaction } from "@mysten/sui/transactions";
import type { YetiSpawn } from "../spawns/types";
import type { SuiProofPayload } from "../zk/prover";
import { getActiveNetwork } from "./activeNetwork";
import { contractConfigured, packageFor, treasuryAddress } from "./config";

export interface StoragePayment {
  coinType: string;
  coinId: string | null;
  amount: string;
}

export function buildCatchTransaction(
  proof: SuiProofPayload,
  spawn: YetiSpawn,
  walrusBlobId: string,
  jpegDigest: Uint8Array,
  jpegBytes: Uint8Array,
  payment: StoragePayment | null = null,
): Transaction {
  const network = getActiveNetwork();
  const ids = packageFor(network);
  if (!contractConfigured(network)) {
    throw new Error(`Publish the ${network} contract and set its package and registry ids.`);
  }
  const tx = new Transaction();
  // Slush reserves this whole amount up front. The mint uses a few hundredths of a SUI.
  tx.setGasBudget(50_000_000);
  // Testnet SUI lives on the address itself, so there is no coin object to attach.
  tx.setGasPayment([]);
  if (payment && BigInt(payment.amount) > 0n) {
    const treasury = treasuryAddress();
    if (!treasury.startsWith("0x")) throw new Error("Set NEXT_PUBLIC_TREASURY_ADDRESS. The photo fee is sent there.");
    const source = payment.coinId ? tx.object(payment.coinId) : tx.gas;
    const [coin] = tx.splitCoins(source, [BigInt(payment.amount)]);
    tx.transferObjects([coin], treasury);
  }
  tx.moveCall({
    target: `${ids.packageId}::go_yetis::mint_photo`,
    arguments: [
      tx.object(ids.registryId),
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
