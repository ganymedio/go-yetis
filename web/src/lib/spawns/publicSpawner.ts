import type { Coordinates } from "../geo/distance";
import { mysticNumberFor, mysticObjectId } from "../mystic/collection";
import type { PublicSpot, YetiSpawn } from "./types";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

const CACHE_MS = 24 * 60 * 60 * 1000;

interface OsmElement {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export interface SpotCache {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

const memoryCache = new Map<string, string>();

function browserCache(): SpotCache {
  if (typeof localStorage === "undefined") {
    return {
      get: (key) => memoryCache.get(key) ?? null,
      set: (key, value) => memoryCache.set(key, value),
    };
  }
  return {
    get: (key) => localStorage.getItem(key),
    set: (key, value) => localStorage.setItem(key, value),
  };
}

export function hourBucket(now = Date.now()): number {
  return Math.floor(now / (60 * 60 * 1000));
}

export function seededRandom(seed: number): number {
  const value = Math.sin(seed * 9999.91) * 10000;
  return value - Math.floor(value);
}

export function spawnId(lat: number, lon: number, hour: number, index: number): number {
  const latPart = Math.abs(Math.round(lat * 1e6)) % 1_000_000;
  const lonPart = Math.abs(Math.round(lon * 1e6)) % 1_000_000;
  const mixed = (latPart * 131 + lonPart * 17 + (hour % 1_000_000) * 1009 + index * 97) >>> 0;
  return mixed;
}

export function selectPublicSpawns(
  spots: PublicSpot[],
  tileLat: number,
  tileLon: number,
  hour: number,
): YetiSpawn[] {
  const count = Math.min(5, spots.length);
  const chosen = new Set<number>();
  let attempt = 0;
  while (chosen.size < count && attempt < 40) {
    const rand = seededRandom(tileLat * 1000 + tileLon * 1000 + hour + attempt);
    chosen.add(Math.floor(rand * spots.length));
    attempt += 1;
  }

  return Array.from(chosen).map((spotIndex, index) => {
    const spot = spots[spotIndex];
    const lat = Number(spot.lat.toFixed(6));
    const lon = Number(spot.lon.toFixed(6));
    return placeMystic(lat, lon, hour, index, spot.label, true);
  });
}

export function fallbackSpawns(player: Coordinates, hour: number): YetiSpawn[] {
  const subLat = Math.round(player.lat * 1000) / 1000;
  const subLon = Math.round(player.lon * 1000) / 1000;
  return [0, 1, 2].map((index) => {
    const seed = seededRandom(subLat * 1000 + subLon * 1000 + hour + index);
    const offsetLat = (seed - 0.5) * 0.002;
    const offsetLon = (seededRandom(seed * 77) - 0.5) * 0.002;
    const lat = Number((subLat + offsetLat).toFixed(6));
    const lon = Number((subLon + offsetLon).toFixed(6));
    return placeMystic(lat, lon, hour, index, "Unverified area", false);
  });
}

function placeMystic(
  lat: number,
  lon: number,
  hour: number,
  index: number,
  placeLabel: string,
  isPublicVerified: boolean,
): YetiSpawn {
  const mysticNumber = mysticNumberFor(lat, lon, hour, index);
  return {
    id: spawnId(lat, lon, hour, index),
    mysticNumber,
    mysticObjectId: mysticObjectId(mysticNumber),
    name: `Mystic Yeti #${mysticNumber}`,
    character: "",
    rarity: "OG",
    imageUrl: "",
    detailsLoaded: false,
    lat,
    lon,
    placeLabel,
    isPublicVerified,
  };
}

export async function fetchPublicOsmSpots(
  tileLat: number,
  tileLon: number,
  cache: SpotCache = browserCache(),
  fetchImpl: typeof fetch = fetch,
): Promise<PublicSpot[]> {
  const cacheKey = `goyetis_osm_${tileLat.toFixed(2)}_${tileLon.toFixed(2)}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    const parsed = JSON.parse(cached) as { timestamp: number; spots: PublicSpot[] };
    if (Date.now() - parsed.timestamp < CACHE_MS) return parsed.spots;
  }

  const south = (tileLat - 0.005).toFixed(4);
  const west = (tileLon - 0.005).toFixed(4);
  const north = (tileLat + 0.005).toFixed(4);
  const east = (tileLon + 0.005).toFixed(4);
  const bbox = `${south},${west},${north},${east}`;
  const query = `
    [out:json][timeout:12];
    (
      node["leisure"~"park|playground|garden"]["access"!~"private|no"](${bbox});
      way["leisure"~"park|playground|garden"]["access"!~"private|no"](${bbox});
      node["amenity"~"cafe|library|fountain"]["access"!~"private|no"](${bbox});
      node["tourism"~"artwork|viewpoint|museum"]["access"!~"private|no"](${bbox});
      way["highway"~"footway|pedestrian|cycleway"]["access"!~"private|no"](${bbox});
    );
    out center 40;
  `;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        body: `data=${encodeURIComponent(query)}`,
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
      });
      if (!response.ok) continue;
      const json = (await response.json()) as { elements?: OsmElement[] };
      const spots = (json.elements ?? [])
        .map((element): PublicSpot | null => {
          const lat = element.lat ?? element.center?.lat;
          const lon = element.lon ?? element.center?.lon;
          if (lat === undefined || lon === undefined) return null;
          const label =
            element.tags?.name ||
            element.tags?.leisure ||
            element.tags?.amenity ||
            element.tags?.tourism ||
            "Public walkway";
          return { lat, lon, label };
        })
        .filter((spot): spot is PublicSpot => spot !== null);

      if (spots.length > 0) {
        cache.set(cacheKey, JSON.stringify({ timestamp: Date.now(), spots }));
        return spots;
      }
    } catch {
      // Try the next Overpass mirror.
    }
  }
  return [];
}

export async function getHourlyPublicYetis(
  player: Coordinates,
  now = Date.now(),
  cache?: SpotCache,
): Promise<YetiSpawn[]> {
  const tileLat = Math.round(player.lat * 100) / 100;
  const tileLon = Math.round(player.lon * 100) / 100;
  const hour = hourBucket(now);
  const spots = await fetchPublicOsmSpots(tileLat, tileLon, cache);
  if (spots.length >= 3) return selectPublicSpawns(spots, tileLat, tileLon, hour);
  return fallbackSpawns(player, hour);
}
