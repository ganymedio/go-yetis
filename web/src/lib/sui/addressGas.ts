import type { Transaction } from "@mysten/sui/transactions";
import { getActiveNetwork } from "./activeNetwork";
import { getSuiClient } from "./client";
import { callSui } from "./rpcProxy";

export interface AddressGasContext {
  epoch: string;
  chainId: string;
  gasPrice: string;
}

/** Address-balance gas is only accepted with a one- or two-epoch validity window. */
export function addressGasExpiration(context: AddressGasContext, nonce: number) {
  const epoch = BigInt(context.epoch);
  return {
    $kind: "ValidDuring" as const,
    ValidDuring: {
      minEpoch: epoch.toString(),
      maxEpoch: (epoch + 1n).toString(),
      minTimestamp: null,
      maxTimestamp: null,
      chain: context.chainId,
      nonce,
    },
  };
}

async function addressGasContext(): Promise<AddressGasContext> {
  const result = (await callSui("sui_getAddressGasContext", [], getActiveNetwork())) as Partial<AddressGasContext>;
  if (!result.epoch || !result.chainId || !result.gasPrice) {
    throw new Error("Could not read the current Sui epoch.");
  }
  return { epoch: result.epoch, chainId: result.chainId, gasPrice: result.gasPrice };
}

/**
 * Slush pays gas from a coin object unless the transaction already says to withdraw
 * the address balance. Faucet SUI lives on the address, so the signed JSON has to
 * carry that withdrawal itself.
 */
export async function transactionForAddressGas(tx: Transaction, sender: string): Promise<string> {
  const context = await addressGasContext();
  tx.setSender(sender);
  tx.setGasOwner(sender);
  tx.setGasPrice(BigInt(context.gasPrice));
  tx.setGasPayment([]);
  const data = JSON.parse(await tx.toJSON({ client: getSuiClient() })) as {
    digest?: string;
    expiration: unknown;
    gasData: { budget: string | null; price: string | null; owner: string | null; payment: unknown };
  };
  data.expiration = addressGasExpiration(context, crypto.getRandomValues(new Uint32Array(1))[0]);
  data.gasData.owner = sender;
  data.gasData.price = context.gasPrice;
  data.gasData.payment = [];
  delete data.digest;
  return JSON.stringify(data);
}
