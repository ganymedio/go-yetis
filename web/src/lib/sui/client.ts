import { SuiClient, type SuiTransport } from "@mysten/sui/client";
import type { SuiNetworkName } from "exifaway/networks";
import { getActiveNetwork } from "./activeNetwork";
import { callSui } from "./rpcProxy";

let client: SuiClient | null = null;
let clientNetwork: SuiNetworkName | null = null;

function grpcTransport(network: SuiNetworkName): SuiTransport {
  return {
    async request<T>(input: { method: string; params: unknown[] }) {
      return callSui(input.method, input.params, network) as Promise<T>;
    },
    async subscribe() {
      throw new Error("This page does not subscribe to Sui events.");
    },
  };
}

/** Talks to the public fullnode over gRPC. The JSON-RPC URL does not accept browser calls. */
export function getSuiClient(): SuiClient {
  const network = getActiveNetwork();
  if (!client || clientNetwork !== network) {
    client = new SuiClient({ network, transport: grpcTransport(network) });
    clientNetwork = network;
  }
  return client;
}
