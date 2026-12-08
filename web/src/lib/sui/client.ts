import { SuiClient } from "@mysten/sui/client";
import { suiConfig } from "./config";

let client: SuiClient | null = null;

export function getSuiClient(): SuiClient {
  if (!client) {
    const url = typeof window === "undefined" ? suiConfig.fullnode : new URL("/api/sui", window.location.origin).href;
    client = new SuiClient({ url });
  }
  return client;
}
