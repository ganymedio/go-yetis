export async function fetchWalrusBytes(
  aggregator: string,
  walrusId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Uint8Array | null> {
  const response = await fetchImpl(`${aggregator.replace(/\/$/, "")}/v1/blobs/${encodeURIComponent(walrusId)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Walrus download failed (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}
