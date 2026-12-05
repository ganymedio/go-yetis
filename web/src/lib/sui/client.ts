import { SuiClient } from "@mysten/sui/client";
import { suiConfig } from "./config";

let client: SuiClient | null = null;

export function getSuiClient(): SuiClient {
  if (!client) client = new SuiClient({ url: suiConfig.fullnode });
  return client;
}
