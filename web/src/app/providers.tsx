import { createNetworkConfig, SuiClientProvider, WalletProvider } from "@mysten/dapp-kit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { NETWORKS } from "exifaway/networks";
import { suiConfig } from "../lib/sui/config";
import { GameSessionProvider } from "../lib/sui/session";

const { networkConfig } = createNetworkConfig({
  testnet: { url: NETWORKS.testnet.fullnode },
  mainnet: { url: NETWORKS.mainnet.fullnode },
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
