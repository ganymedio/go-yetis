import { getFullnodeUrl, SuiClient } from "@mysten/sui/client";

let client: SuiClient | null = null;

export function getSuiClient(): SuiClient {
  if (!client) client = new SuiClient({ url: getFullnodeUrl("testnet") });
  return client;
}
