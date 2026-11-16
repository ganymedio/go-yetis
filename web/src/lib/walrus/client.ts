const DEFAULT_PUBLISHER = "https://publisher.walrus-testnet.walrus.space";
const DEFAULT_AGGREGATOR = "https://aggregator.walrus-testnet.walrus.space";

export const WALRUS_PUBLISHER =
  process.env.NEXT_PUBLIC_WALRUS_PUBLISHER || DEFAULT_PUBLISHER;
export const WALRUS_AGGREGATOR =
  process.env.NEXT_PUBLIC_WALRUS_AGGREGATOR || DEFAULT_AGGREGATOR;

export const WALRUS_EPOCHS = 5;

export function walrusBlobUrl(blobId: string): string {
  return `${WALRUS_AGGREGATOR}/v1/blobs/${encodeURIComponent(blobId)}`;
}

interface WalrusStoreResponse {
  newlyCreated?: { blobObject?: { blobId?: string } };
  alreadyCertified?: { blobId?: string };
}

export async function uploadToWalrus(blob: Blob): Promise<string> {
  const response = await fetch(`${WALRUS_PUBLISHER}/v1/blobs?epochs=${WALRUS_EPOCHS}`, {
    method: "PUT",
    body: blob,
  });
  if (!response.ok) {
    throw new Error(`Walrus upload failed (${response.status})`);
  }
  const data = (await response.json()) as WalrusStoreResponse;
  const blobId = data.newlyCreated?.blobObject?.blobId ?? data.alreadyCertified?.blobId;
  if (!blobId) throw new Error("Walrus did not return a blob id");
  return blobId;
}
