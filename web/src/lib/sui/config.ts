import { getFullnodeUrl } from "@mysten/sui/client";
import { NETWORKS, resolveSuiNetwork, type SuiNetworkName } from "exifaway/networks";

function readEnv(name: string): string | undefined {
  const bundled = (import.meta.env as Record<string, string | undefined>)[name];
  if (bundled) return bundled;
  if (typeof process !== "undefined" && process.env[name]) return process.env[name];
  return undefined;
}

const network = resolveSuiNetwork(readEnv("NEXT_PUBLIC_SUI_NETWORK"));
const endpoints = NETWORKS[network];

export const suiConfig = {
  packageId: readEnv("NEXT_PUBLIC_PACKAGE_ID") ?? "",
  registryId: readEnv("NEXT_PUBLIC_REGISTRY_ID") ?? "",
  network,
  chain: `sui:${network}` as `sui:${SuiNetworkName}`,
  fullnode: getFullnodeUrl(network),
  walrusPublisher: readEnv("NEXT_PUBLIC_WALRUS_PUBLISHER") || endpoints.publisher,
  walrusAggregator: readEnv("NEXT_PUBLIC_WALRUS_AGGREGATOR") || endpoints.aggregator,
};

export function packageFor(name: SuiNetworkName): { packageId: string; registryId: string } {
  const specificPackage = readEnv(`NEXT_PUBLIC_${name.toUpperCase()}_PACKAGE_ID`);
  const specificRegistry = readEnv(`NEXT_PUBLIC_${name.toUpperCase()}_REGISTRY_ID`);
  const fallback = name === suiConfig.network;
  return {
    packageId: specificPackage || (fallback ? suiConfig.packageId : ""),
    registryId: specificRegistry || (fallback ? suiConfig.registryId : ""),
  };
}

export function contractConfigured(name: SuiNetworkName = suiConfig.network): boolean {
  const ids = packageFor(name);
  return ids.packageId.startsWith("0x") && ids.registryId.startsWith("0x");
}

/** SUI the player sends on mainnet so the publisher wallet can be refilled with WAL. */
export function storageFeeMist(name: SuiNetworkName): bigint {
  if (name !== "mainnet") return 0n;
  const raw = readEnv("NEXT_PUBLIC_STORAGE_FEE_MIST") ?? "0";
  return /^\d+$/.test(raw) ? BigInt(raw) : 0n;
}

export function treasuryAddress(): string {
  return readEnv("NEXT_PUBLIC_TREASURY_ADDRESS") ?? "";
}

export function shortAddress(address: string): string {
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function explorerTxUrl(digest: string, name: SuiNetworkName = suiConfig.network): string {
  return `https://suiscan.xyz/${name}/tx/${digest}`;
}
