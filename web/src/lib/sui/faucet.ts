import { getSuiClient } from "./client";

export async function balanceMist(address: string): Promise<bigint> {
  const balance = await getSuiClient().getBalance({ owner: address });
  return BigInt(balance.totalBalance);
}

export async function requestTestnetGas(address: string): Promise<void> {
  const response = await fetch("https://faucet.testnet.sui.io/v2/gas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ FixedAmountRequest: { recipient: address } }),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(text || "The testnet faucet did not send gas");
  }
}

/** Fund a fresh demo address when it cannot pay for a Groth16 verification. */
export async function ensureGas(address: string): Promise<void> {
  const balance = await balanceMist(address);
  if (balance >= 500_000_000n) return;
  await requestTestnetGas(address);
}
