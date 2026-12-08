import { proxySuiRpc } from "../../../lib/sui/rpcProxy";

/** The public fullnode no longer accepts browser JSON-RPC calls, so the page posts here. */
export async function POST(request: Request) {
  const { status, payload } = await proxySuiRpc(await request.text());
  return Response.json(payload, { status });
}
