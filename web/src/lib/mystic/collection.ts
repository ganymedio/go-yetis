import type { YetiRarity } from "../spawns/types";
import objectIdList from "./objectIds.json";

const objectIds = objectIdList as string[];

export const MYSTIC_SUPPLY = 5555;
export const MYSTIC_PACKAGE =
  "0xb07b09b016d28f989b6adda8069096da0c0a0ff6490f6e0866858c023b061bee";
export const MYSTIC_TYPE = `${MYSTIC_PACKAGE}::mystic_yeti::MysticYeti`;
// Both builds read the Yetis here. The mint does not write to mainnet.
export const MYSTIC_GRAPHQL = "https://graphql.mainnet.sui.io/graphql";

const TIERS: Record<string, YetiRarity> = {
  "Tier 1": "OG",
  "Tier 2": "Sage",
  "Tier 3": "Legend",
  "Tier 4": "Mystic",
};

export interface MysticYeti {
  number: number;
  objectId: string;
  name: string;
  character: string;
  rarity: YetiRarity;
  imageUrl: string;
}

export function mysticNumberFor(lat: number, lon: number, hour: number, index: number): number {
  const latPart = Math.abs(Math.round(lat * 1e6)) % 1_000_000;
  const lonPart = Math.abs(Math.round(lon * 1e6)) % 1_000_000;
  const mixed = (latPart * 131 + lonPart * 17 + (hour % 1_000_000) * 1009 + index * 97) >>> 0;
  return (mixed % MYSTIC_SUPPLY) + 1;
}

export function mysticObjectId(number: number): string {
  if (!Number.isInteger(number) || number < 1 || number > MYSTIC_SUPPLY) return "";
  return objectIds[number - 1] ?? "";
}

export function mysticImageSrc(imageUrl: string): string {
  if (!imageUrl) return "";
  return `/api/mystic-image?src=${encodeURIComponent(imageUrl)}`;
}

/** The collection publishes one PNG per Yeti on its Walrus Site. */
export function mysticArtSrc(number: number): string {
  const url = `https://mysticyetinft.wal.app/images/${number}.png`;
  return `/api/mystic-image?src=${encodeURIComponent(url)}`;
}

export function clipUtf8(value: string, maxBytes: number): string {
  const bytes = new TextEncoder().encode(value);
  if (bytes.byteLength <= maxBytes) return value;
  let end = maxBytes;
  while (end > 0 && (bytes[end - 1] & 0xc0) === 0x80) end -= 1;
  if (end > 0 && bytes[end - 1] >= 0x80) end -= 1;
  return new TextDecoder().decode(bytes.slice(0, Math.max(end, 0)));
}

interface AttributeRow {
  key?: unknown;
  value?: unknown;
}

export function parseMysticObject(number: number, objectId: string, json: unknown): MysticYeti {
  const record = json && typeof json === "object" ? (json as Record<string, unknown>) : {};
  const rawName = typeof record.name === "string" ? record.name.trim() : "";
  const imageUrl = typeof record.image_url === "string" ? record.image_url : "";
  const attributes = record.attributes as { map?: { contents?: AttributeRow[] } } | undefined;
  let tier = "";
  let character = "";
  for (const row of attributes?.map?.contents ?? []) {
    const key = typeof row.key === "string" ? row.key.replace(/\s+/g, " ").trim() : "";
    const value = typeof row.value === "string" ? row.value.trim() : "";
    if (key === "Rarity Tier") tier = value;
    if (key === "Mystic Yeti") character = value;
  }
  return {
    number,
    objectId,
    name: clipUtf8(rawName || `Mystic Yeti #${number}`, 48),
    character: clipUtf8(character, 64),
    rarity: TIERS[tier] ?? "OG",
    imageUrl,
  };
}

export async function loadMysticYetis(
  numbers: number[],
  fetchImpl: typeof fetch = fetch,
): Promise<Map<number, MysticYeti>> {
  const wanted = [...new Set(numbers)].flatMap((number) => {
    const objectId = mysticObjectId(number);
    return objectId ? [{ number, objectId }] : [];
  });
  const found = new Map<number, MysticYeti>();
  if (wanted.length === 0) return found;

  const query = `query {\n${wanted
    .map(
      (item, index) =>
        `y${index}: object(address: "${item.objectId}") { asMoveObject { contents { json } } }`,
    )
    .join("\n")}\n}`;
  const response = await fetchImpl(MYSTIC_GRAPHQL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Sui mainnet did not return the Mystic Yetis.");
  const body = (await response.json()) as {
    data?: Record<string, { asMoveObject?: { contents?: { json?: unknown } } | null } | null>;
  };
  wanted.forEach((item, index) => {
    const json = body.data?.[`y${index}`]?.asMoveObject?.contents?.json;
    if (json) found.set(item.number, parseMysticObject(item.number, item.objectId, json));
  });
  return found;
}
