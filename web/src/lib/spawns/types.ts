export type YetiRarity = "OG" | "Sage" | "Legend" | "Mystic";

export interface YetiSpawn {
  id: number;
  mysticNumber: number;
  mysticObjectId: string;
  name: string;
  character: string;
  rarity: YetiRarity;
  imageUrl: string;
  /** True once mainnet has returned this Yeti's artwork and tier. */
  detailsLoaded: boolean;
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
