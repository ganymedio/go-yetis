import type { Transaction } from "@mysten/sui/transactions";
import { NETWORKS, type SuiNetworkName } from "exifaway/networks";
import { suiConfig } from "../sui/config";

export const WALRUS_PUBLISHER = suiConfig.walrusPublisher;
export const WALRUS_AGGREGATOR = suiConfig.walrusAggregator;

export const WALRUS_EPOCHS = 5;

export interface WalrusPayer {
  address: string;
  submit: (tx: Transaction) => Promise<string>;
}

export function walrusBlobUrl(blobId: string, network: SuiNetworkName = suiConfig.network): string {
  const aggregator = network === suiConfig.network ? WALRUS_AGGREGATOR : NETWORKS[network].aggregator;
  return `${aggregator}/v1/blobs/${encodeURIComponent(blobId)}`;
}

interface WalrusStoreResponse {
  newlyCreated?: { blobObject?: { blobId?: string } };
  alreadyCertified?: { blobId?: string };
}

export async function uploadToWalrus(blob: Blob, network: SuiNetworkName, payer: WalrusPayer): Promise<string> {
  if (network === "mainnet") {
    const { uploadWithWallet } = await import("./walletUpload");
    return uploadWithWallet(new Uint8Array(await blob.arrayBuffer()), payer);
  }
  return publishToTestnet(blob);
}

async function publishToTestnet(blob: Blob): Promise<string> {
  const publisher = (suiConfig.network === "testnet" ? WALRUS_PUBLISHER : NETWORKS.testnet.publisher).replace(/\/$/, "");
  let response: Response;
  try {
    response = await fetch(`${publisher}/v1/blobs?epochs=${WALRUS_EPOCHS}`, {
      method: "PUT",
      body: blob,
    });
  } catch {
    throw new Error("Could not reach Walrus to store the photo.");
  }
  if (!response.ok) {
    const message = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(message?.error ?? `Walrus upload failed (${response.status})`);
  }
  const data = (await response.json()) as WalrusStoreResponse;
  const blobId = data.newlyCreated?.blobObject?.blobId ?? data.alreadyCertified?.blobId;
  if (!blobId) throw new Error("Walrus did not return a blob id");
  return blobId;
}
