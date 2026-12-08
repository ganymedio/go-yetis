import { SuiClient } from "@mysten/sui/client";
import { NETWORKS, type SuiNetworkName } from "exifaway/networks";
import { getActiveNetwork } from "./activeNetwork";

let client: SuiClient | null = null;
let clientNetwork: SuiNetworkName | null = null;

export function getSuiClient(): SuiClient {
  const network = getActiveNetwork();
  if (!client || clientNetwork !== network) {
    const url =
      typeof window === "undefined"
        ? NETWORKS[network].fullnode
        : new URL(`/api/sui?network=${network}`, window.location.origin).href;
    client = new SuiClient({ url });
    clientNetwork = network;
  }
  return client;
}
