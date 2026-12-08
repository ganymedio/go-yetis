"use client";

import { createNetworkConfig, SuiClientProvider, WalletProvider } from "@mysten/dapp-kit";
import { getFullnodeUrl } from "@mysten/sui/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import type { SuiNetworkName } from "exifaway/networks";
import { suiConfig } from "../lib/sui/config";
import { GameSessionProvider } from "../lib/sui/session";

function rpcUrl(network: SuiNetworkName): string {
  if (typeof window === "undefined") return getFullnodeUrl(network);
  return new URL(`/api/sui?network=${network}`, window.location.origin).href;
}

const { networkConfig } = createNetworkConfig({
  testnet: { url: rpcUrl("testnet") },
  mainnet: { url: rpcUrl("mainnet") },
});

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <SuiClientProvider networks={networkConfig} defaultNetwork={suiConfig.network}>
        <WalletProvider autoConnect slushWallet={{ name: "Go Yetis" }}>
          <GameSessionProvider>{children}</GameSessionProvider>
        </WalletProvider>
      </SuiClientProvider>
    </QueryClientProvider>
  );
}
