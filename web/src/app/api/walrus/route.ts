import { NETWORKS, resolveSuiNetwork } from "exifaway/networks";
import { WALRUS_EPOCHS } from "../../../lib/walrus/client";

export async function PUT(request: Request) {
  const network = resolveSuiNetwork(new URL(request.url).searchParams.get("network") ?? undefined);
  const publisher = publisherFor(network);
  if (!publisher) {
    return Response.json(
      { error: "Mainnet Walrus publisher is not configured. Set WALRUS_MAINNET_PUBLISHER to the publisher you fund." },
      { status: 503 },
    );
  }
  const headers = new Headers();
  if (publisher.token) headers.set("authorization", `Bearer ${publisher.token}`);
  let upstream: Response;
  try {
    upstream = await fetch(`${publisher.url.replace(/\/$/, "")}/v1/blobs?epochs=${WALRUS_EPOCHS}`, {
      method: "PUT",
      headers,
      body: await request.arrayBuffer(),
    });
  } catch {
    return Response.json({ error: "Could not reach the Walrus publisher." }, { status: 502 });
  }
  const text = await upstream.text();
  return new Response(text, { status: upstream.status, headers: { "content-type": "application/json" } });
}

function publisherFor(network: "testnet" | "mainnet"): { url: string; token?: string } | null {
  if (network === "mainnet") {
    const url = process.env.WALRUS_MAINNET_PUBLISHER;
    if (!url) return null;
    return { url, token: process.env.WALRUS_MAINNET_PUBLISHER_TOKEN };
  }
  return {
    url: process.env.WALRUS_TESTNET_PUBLISHER || NETWORKS.testnet.publisher,
    token: process.env.WALRUS_TESTNET_PUBLISHER_TOKEN,
  };
}
