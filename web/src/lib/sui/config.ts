import { getFullnodeUrl } from "@mysten/sui/client";
import { NETWORKS, resolveSuiNetwork, type SuiNetworkName } from "exifaway/networks";

const network = resolveSuiNetwork(process.env.NEXT_PUBLIC_SUI_NETWORK);
const endpoints = NETWORKS[network];

export const suiConfig = {
  packageId: process.env.NEXT_PUBLIC_PACKAGE_ID ?? "",
  registryId: process.env.NEXT_PUBLIC_REGISTRY_ID ?? "",
  network,
  chain: `sui:${network}` as `sui:${SuiNetworkName}`,
  fullnode: getFullnodeUrl(network),
  walrusPublisher: process.env.NEXT_PUBLIC_WALRUS_PUBLISHER || endpoints.publisher,
  walrusAggregator: process.env.NEXT_PUBLIC_WALRUS_AGGREGATOR || endpoints.aggregator,
};

export function contractConfigured(): boolean {
  return suiConfig.packageId.startsWith("0x") && suiConfig.registryId.startsWith("0x");
}

export function shortAddress(address: string): string {
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function explorerTxUrl(digest: string): string {
  return `https://suiscan.xyz/${suiConfig.network}/tx/${digest}`;
}
