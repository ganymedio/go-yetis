import { suiConfig } from "../sui/config";

export const WALRUS_PUBLISHER = suiConfig.walrusPublisher;
export const WALRUS_AGGREGATOR = suiConfig.walrusAggregator;

export const WALRUS_EPOCHS = 5;

export function walrusBlobUrl(blobId: string): string {
  return `${WALRUS_AGGREGATOR}/v1/blobs/${encodeURIComponent(blobId)}`;
}

export function photoPageUrl(blobId: string): string {
  return `/api/photo/${encodeURIComponent(blobId)}`;
}

interface WalrusStoreResponse {
  newlyCreated?: { blobObject?: { blobId?: string } };
  alreadyCertified?: { blobId?: string };
}

export async function uploadToWalrus(blob: Blob): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${WALRUS_PUBLISHER}/v1/blobs?epochs=${WALRUS_EPOCHS}`, {
      method: "PUT",
      body: blob,
    });
  } catch {
    throw new Error("Could not reach Walrus to store the photo.");
  }
  if (!response.ok) {
    throw new Error(`Walrus upload failed (${response.status})`);
  }
  const data = (await response.json()) as WalrusStoreResponse;
  const blobId = data.newlyCreated?.blobObject?.blobId ?? data.alreadyCertified?.blobId;
  if (!blobId) throw new Error("Walrus did not return a blob id");
  return blobId;
}
