export type YetiRarity = "Common" | "Rare" | "Legendary";

export interface YetiSpawn {
  id: number;
  name: string;
  rarity: YetiRarity;
  lat: number;
  lon: number;
  placeLabel: string;
  isPublicVerified: boolean;
}

export interface PublicSpot {
  lat: number;
  lon: number;
  label: string;
}
