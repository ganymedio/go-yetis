import { suiConfig } from "./config";
import type { SuiNetworkName } from "exifaway/networks";

let current: SuiNetworkName = suiConfig.network;

export function getActiveNetwork(): SuiNetworkName {
  return current;
}

export function rememberNetwork(network: SuiNetworkName): void {
  current = network;
}
