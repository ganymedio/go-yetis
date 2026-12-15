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
  /** Unix hour used to choose this Yeti. The proof and the contract both read it. */
  hour: number;
  /** Index passed to mysticNumberFor for this spawn. */
  index: number;
  placeLabel: string;
  isPublicVerified: boolean;
  /** OpenStreetMap id when this Yeti was placed on a park, playground, or garden. */
  parkOsmId?: number;
}

export interface PublicSpot {
  lat: number;
  lon: number;
  label: string;
  osmId?: number;
  parkOsmId?: number;
}

/** Lon/lat rings. A point is inside when it sits in an odd number of rings, so holes stay open. */
export interface ParkArea {
  osmId: number;
  rings: [number, number][][];
}
