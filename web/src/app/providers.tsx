"use client";

import { createNetworkConfig, SuiClientProvider, WalletProvider } from "@mysten/dapp-kit";
import { getFullnodeUrl } from "@mysten/sui/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { suiConfig } from "../lib/sui/config";
import { GameSessionProvider } from "../lib/sui/session";

const browserRpc =
  typeof window === "undefined" ? getFullnodeUrl(suiConfig.network) : new URL("/api/sui", window.location.origin).href;
const { networkConfig } = createNetworkConfig({
  testnet: { url: suiConfig.network === "testnet" ? browserRpc : getFullnodeUrl("testnet") },
  mainnet: { url: suiConfig.network === "mainnet" ? browserRpc : getFullnodeUrl("mainnet") },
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
