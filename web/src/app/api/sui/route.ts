import { resolveSuiNetwork } from "exifaway/networks";
import { suiConfig } from "../../../lib/sui/config";
import { proxySuiRpc } from "../../../lib/sui/rpcProxy";

/** The public fullnode no longer accepts browser JSON-RPC calls, so the page posts here. */
export async function POST(request: Request) {
  const requested = new URL(request.url).searchParams.get("network") ?? suiConfig.network;
  const network = resolveSuiNetwork(requested);
  const { status, payload } = await proxySuiRpc(await request.text(), network);
  return Response.json(payload, { status });
}
