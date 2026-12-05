export type SuiNetworkName = "testnet" | "mainnet";

export interface NetworkEndpoints {
  fullnode: string;
  publisher: string;
  aggregator: string;
}

export const NETWORKS: Record<SuiNetworkName, NetworkEndpoints> = {
  testnet: {
    fullnode: "https://fullnode.testnet.sui.io:443",
    publisher: "https://publisher.walrus-testnet.walrus.space",
    aggregator: "https://aggregator.walrus-testnet.walrus.space",
  },
  mainnet: {
    fullnode: "https://fullnode.mainnet.sui.io:443",
    publisher: "https://publisher.walrus-mainnet.walrus.space",
    aggregator: "https://aggregator.walrus-mainnet.walrus.space",
  },
};

export function resolveSuiNetwork(value: string | undefined): SuiNetworkName {
  if (value === undefined || value === "") return "testnet";
  if (value === "testnet" || value === "mainnet") return value;
  throw new Error("Sui network must be testnet or mainnet");
}
