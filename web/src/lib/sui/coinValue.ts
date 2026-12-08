export const SUI_TYPE = "0x2::sui::SUI";

export interface PayChoice {
  coinType: string;
  symbol: string;
  amount: string;
  decimals: number;
}

export function isStablecoin(coinType: string): boolean {
  return /::usdc::usdc$/i.test(coinType) || /::usdt::usdt$/i.test(coinType);
}

export function coinSymbol(coinType: string): string {
  return coinType.split("::").at(-1) || coinType;
}

export function stableDecimals(coinType: string): number {
  return isStablecoin(coinType) ? 6 : 9;
}

/** Raw token units that equal `feeMist` of SUI at the given USD prices. Rounds up. */
export function requiredRaw(feeMist: bigint, suiUsd: number, priceUsd: number, decimals: number): bigint {
  if (feeMist <= 0n) return 0n;
  if (!(suiUsd > 0) || !(priceUsd > 0) || decimals < 0) return 0n;
  const suiMicro = BigInt(Math.round(suiUsd * 1_000_000));
  const priceMicro = BigInt(Math.round(priceUsd * 1_000_000));
  if (suiMicro <= 0n || priceMicro <= 0n) return 0n;
  const scale = 10n ** BigInt(decimals);
  const feeMicro = (feeMist * suiMicro + 999_999_999n) / 1_000_000_000n;
  return (feeMicro * scale + priceMicro - 1n) / priceMicro;
}

export function formatRaw(amount: bigint, decimals: number, symbol: string): string {
  const scale = 10n ** BigInt(decimals);
  const whole = amount / scale;
  const fraction = amount % scale;
  const digits = fraction.toString().padStart(decimals, "0").slice(0, 4).replace(/0+$/, "");
  return digits ? `${whole}.${digits} ${symbol}` : `${whole} ${symbol}`;
}
