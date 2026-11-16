import type { YetiRarity } from "./types";

export const YETI_CATALOG: Array<{ name: string; rarity: YetiRarity }> = [
  { name: "Frostbite Lofi", rarity: "Common" },
  { name: "Blizzard Brew Yeti", rarity: "Rare" },
  { name: "Parkland Pine Yeti", rarity: "Common" },
  { name: "Sidewalk Snowdrift Yeti", rarity: "Rare" },
  { name: "Glacier King Yeti", rarity: "Legendary" },
];

export function yetiFor(index: number, hourBucket: number) {
  return YETI_CATALOG[(index + hourBucket) % YETI_CATALOG.length];
}
