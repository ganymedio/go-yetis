import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";

const STORAGE_KEY = "goyetis.guestSecret";

export function loadOrCreateGuest(): Ed25519Keypair {
  const existing = localStorage.getItem(STORAGE_KEY);
  if (existing) return Ed25519Keypair.fromSecretKey(existing);
  const keypair = new Ed25519Keypair();
  localStorage.setItem(STORAGE_KEY, keypair.getSecretKey());
  return keypair;
}
