import { canonicalManifest, type FreezeManifest } from "./manifest.ts";

const DEFAULT_PUBLISHER = "https://publisher.walrus-testnet.walrus.space";
const DEFAULT_AGGREGATOR = "https://aggregator.walrus-testnet.walrus.space";

interface WalrusStoreResponse {
  newlyCreated?: { blobObject?: { blobId?: string } };
  alreadyCertified?: { blobId?: string };
}

export async function uploadManifest(
  manifest: FreezeManifest,
  options: { publisher?: string; epochs?: number; fetchImpl?: typeof fetch } = {},
): Promise<string> {
  const publisher = options.publisher ?? DEFAULT_PUBLISHER;
  const epochs = options.epochs ?? 5;
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchImpl(`${publisher}/v1/blobs?epochs=${epochs}`, {
    method: "PUT",
    body: canonicalManifest(manifest),
    headers: { "Content-Type": "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Walrus upload failed (${response.status})`);
  }
  const data = (await response.json()) as WalrusStoreResponse;
  const blobId = data.newlyCreated?.blobObject?.blobId ?? data.alreadyCertified?.blobId;
  if (!blobId) throw new Error("Walrus did not return a blob id");
  return blobId;
}

export async function downloadManifest(
  blobId: string,
  options: { aggregator?: string; fetchImpl?: typeof fetch } = {},
): Promise<FreezeManifest> {
  const aggregator = options.aggregator ?? DEFAULT_AGGREGATOR;
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchImpl(`${aggregator}/v1/blobs/${encodeURIComponent(blobId)}`);
  if (!response.ok) {
    throw new Error(`Walrus download failed (${response.status})`);
  }
  const manifest = (await response.json()) as FreezeManifest;
  if (manifest.version !== 1 || !Array.isArray(manifest.files)) {
    throw new Error("Walrus blob is not a freeze manifest");
  }
  return manifest;
}
