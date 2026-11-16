export const suiConfig = {
  packageId: process.env.NEXT_PUBLIC_PACKAGE_ID ?? "",
  registryId: process.env.NEXT_PUBLIC_REGISTRY_ID ?? "",
  network: "testnet" as const,
};

export function contractConfigured(): boolean {
  return suiConfig.packageId.startsWith("0x") && suiConfig.registryId.startsWith("0x");
}

export function shortAddress(address: string): string {
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function explorerTxUrl(digest: string): string {
  return `https://suiscan.xyz/testnet/tx/${digest}`;
}
