/** A quilt patch id is not a blob id. The aggregator reads it on a separate path. */
export function walrusReadUrl(aggregator: string, walrusId: string, quiltPatch: boolean): string {
  const root = aggregator.replace(/\/$/, "");
  const id = encodeURIComponent(walrusId);
  if (quiltPatch) return `${root}/v1/blobs/by-quilt-patch-id/${id}`;
  return `${root}/v1/blobs/${id}`;
}

export async function fetchWalrusBytes(
  aggregator: string,
  walrusId: string,
  fetchImpl: typeof fetch = fetch,
  quiltPatch = false,
): Promise<Uint8Array | null> {
  const response = await fetchImpl(walrusReadUrl(aggregator, walrusId, quiltPatch));
  if (response.status === 404) return null;
  if (!response.ok) {
    const detail = (await response.text()).trim().slice(0, 180);
    throw new Error(`Walrus download failed (${response.status}) for ${walrusId}${detail ? `: ${detail}` : ""}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}
