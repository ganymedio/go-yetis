import { NETWORKS, resolveSuiNetwork } from "exifaway/networks";

const BLOB_ID = /^[A-Za-z0-9_-]{20,128}$/;

export async function GET(_request: Request, context: { params: Promise<{ blobId: string }> }) {
  const { blobId } = await context.params;
  if (!BLOB_ID.test(blobId)) return new Response("Unknown photo.", { status: 404 });
  const network = resolveSuiNetwork(new URL(_request.url).searchParams.get("network") ?? undefined);
  const upstream = await fetch(`${NETWORKS[network].aggregator}/v1/blobs/${encodeURIComponent(blobId)}`);
  if (!upstream.ok) return new Response("This photo is not on Walrus.", { status: upstream.status });
  return new Response(await upstream.arrayBuffer(), {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "public, max-age=86400",
    },
  });
}
