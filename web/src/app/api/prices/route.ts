import { coinSymbol, isStablecoin, requiredRaw, SUI_TYPE, stableDecimals } from "../../../lib/sui/coinValue";

interface CoinBalance {
  coinType?: string;
  totalBalance?: string;
}

interface PriceRequest {
  feeMist?: string;
  coins?: CoinBalance[];
}

export async function POST(request: Request) {
  const body = (await request.json()) as PriceRequest;
  const feeMist = /^\d+$/.test(body.feeMist ?? "") ? BigInt(body.feeMist ?? "0") : 0n;
  const coins = Array.isArray(body.coins) ? body.coins : [];
  const suiUsd = await suiPriceUsd();
  const options = [];
  for (const coin of coins) {
    const coinType = coin.coinType ?? "";
    const balance = /^\d+$/.test(coin.totalBalance ?? "") ? BigInt(coin.totalBalance ?? "0") : 0n;
    if (!coinType || balance <= 0n || feeMist <= 0n) continue;
    const priced = await priceCoin(coinType, suiUsd);
    if (!priced) continue;
    const amount = coinType === SUI_TYPE ? feeMist : requiredRaw(feeMist, suiUsd, priced.priceUsd, priced.decimals);
    if (amount <= 0n || balance < amount) continue;
    options.push({
      coinType,
      symbol: coinSymbol(coinType),
      amount: amount.toString(),
      decimals: priced.decimals,
    });
  }
  return Response.json({ suiUsd, options });
}

async function suiPriceUsd(): Promise<number> {
  const response = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=sui&vs_currencies=usd");
  if (!response.ok) return 0;
  const body = (await response.json()) as { sui?: { usd?: number } };
  return body.sui?.usd ?? 0;
}

async function priceCoin(coinType: string, suiUsd: number): Promise<{ priceUsd: number; decimals: number } | null> {
  if (coinType === SUI_TYPE) return { priceUsd: suiUsd || 1, decimals: 9 };
  if (isStablecoin(coinType)) {
    if (!(suiUsd > 0)) return null;
    return { priceUsd: 1, decimals: stableDecimals(coinType) };
  }
  const response = await fetch(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(coinType)}`);
  if (!response.ok) return null;
  const body = (await response.json()) as {
    pairs?: Array<{ priceUsd?: string; baseToken?: { address?: string; decimals?: number } }>;
  };
  const pair = body.pairs?.find((item) => item.priceUsd && item.baseToken?.address && coinType.startsWith(item.baseToken.address));
  const priceUsd = Number(pair?.priceUsd);
  const decimals = pair?.baseToken?.decimals;
  if (!pair || !(priceUsd > 0) || decimals == null || !(suiUsd > 0)) return null;
  return { priceUsd, decimals };
}
