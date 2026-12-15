import { getDistanceMeters, type Coordinates } from "../geo/distance";
import { mysticNumberFor, mysticObjectId } from "../mystic/collection";
import type { ParkArea, PublicSpot, YetiSpawn } from "./types";

const OVERPASS_ENDPOINTS = [
  "https://overpass.openstreetmap.fr/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

const CACHE_MS = 24 * 60 * 60 * 1000;

interface OsmPoint {
  lat: number;
  lon: number;
}

interface OsmElement {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: OsmPoint;
  tags?: Record<string, string>;
  geometry?: OsmPoint[];
  members?: { role?: string; geometry?: OsmPoint[] }[];
}

const PARK_LEISURE = /^(park|playground|garden|recreation_ground|nature_reserve|dog_park)$/;
const MIN_YETIS = 5;
const MAX_YETIS = 10;
/** Skip another spot this close once five Yetis are already placed. */
const SPREAD_METERS = 250;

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

function yetiTarget(tileLat: number, tileLon: number, hour: number, available: number): number {
  if (available <= 0) return 0;
  const roll = seededRandom(tileLat * 1000 + tileLon * 1000 + hour + 17);
  const wanted = MIN_YETIS + Math.floor(roll * (MAX_YETIS - MIN_YETIS + 1));
  return Math.min(wanted, available);
}

function farthestIndex(chosen: PublicSpot[], pool: PublicSpot[], salt: number): number {
  let best = 0;
  let bestScore = -1;
  for (let index = 0; index < pool.length; index += 1) {
    const spot = pool[index];
    const nearest = chosen.reduce(
      (min, placed) => Math.min(min, getDistanceMeters(placed, spot)),
      Number.POSITIVE_INFINITY,
    );
    const score = nearest + seededRandom(salt + index);
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  }
  return best;
}

/** Five to ten public places for the hour, with a park kept in the set and the rest spaced apart. */
export function selectPublicSpawns(
  spots: PublicSpot[],
  tileLat: number,
  tileLon: number,
  hour: number,
): YetiSpawn[] {
  const count = yetiTarget(tileLat, tileLon, hour, spots.length);
  const salt = tileLat * 1000 + tileLon * 1000 + hour;
  const parks = spots.filter((spot) => spot.parkOsmId !== undefined);
  const pool = spots.slice();
  const chosen: PublicSpot[] = [];
  if (parks.length > 0) {
    const park = parks[Math.floor(seededRandom(salt + 3) * parks.length)];
    chosen.push(park);
    const removeAt = pool.indexOf(park);
    if (removeAt >= 0) pool.splice(removeAt, 1);
  }
  while (chosen.length < count && pool.length > 0) {
    const index = farthestIndex(chosen, pool, salt + chosen.length * 100);
    const nearest =
      chosen.length === 0
        ? Number.POSITIVE_INFINITY
        : chosen.reduce((min, placed) => Math.min(min, getDistanceMeters(placed, pool[index])), Number.POSITIVE_INFINITY);
    if (nearest < SPREAD_METERS && chosen.length >= MIN_YETIS) break;
    chosen.push(pool.splice(index, 1)[0]);
  }

  return chosen.map((spot, index) => {
    const lat = Number(spot.lat.toFixed(6));
    const lon = Number(spot.lon.toFixed(6));
    const spawn = placeMystic(lat, lon, hour, index, spot.label, true);
    return spot.parkOsmId === undefined ? spawn : { ...spawn, parkOsmId: spot.parkOsmId };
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

export function spawnAtPlayer(player: Coordinates, hour = hourBucket()): YetiSpawn {
  return placeMystic(player.lat, player.lon, hour, 0, "Test mode", true);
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
    hour,
    index,
    placeLabel,
    isPublicVerified,
  };
}

function samePoint(a: [number, number], b: [number, number]): boolean {
  return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
}

function toRing(points: OsmPoint[]): [number, number][] {
  return points.map((point) => [point.lon, point.lat]);
}

/** Join split OpenStreetMap way pieces that share an endpoint into closed outlines. */
export function chainLines(lines: [number, number][][]): [number, number][][] {
  const pending = lines.filter((line) => line.length >= 2).map((line) => line.slice());
  const rings: [number, number][][] = [];
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) break;
    let joined = true;
    while (joined) {
      joined = false;
      for (let index = 0; index < pending.length; index += 1) {
        const line = pending[index];
        const start = current[0];
        const end = current[current.length - 1];
        const lineStart = line[0];
        const lineEnd = line[line.length - 1];
        if (samePoint(end, lineStart)) current.push(...line.slice(1));
        else if (samePoint(end, lineEnd)) current.push(...line.slice(0, -1).reverse());
        else if (samePoint(start, lineEnd)) current.unshift(...line.slice(0, -1));
        else if (samePoint(start, lineStart)) current.unshift(...line.slice(1).reverse());
        else continue;
        pending.splice(index, 1);
        joined = true;
        break;
      }
    }
    if (current.length >= 4) rings.push(current);
  }
  return rings;
}

export function pointInRing(lon: number, lat: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const [xi, yi] = ring[index];
    const [xj, yj] = ring[previous];
    const crosses = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

export function pointInRings(lon: number, lat: number, rings: [number, number][][]): boolean {
  const hits = rings.filter((ring) => pointInRing(lon, lat, ring)).length;
  return hits % 2 === 1;
}

export function parksWithYetis(
  spawns: Pick<YetiSpawn, "lat" | "lon" | "parkOsmId">[],
  parks: ParkArea[],
): ParkArea[] {
  return parks.filter((park) =>
    spawns.some(
      (spawn) => spawn.parkOsmId === park.osmId || pointInRings(spawn.lon, spawn.lat, park.rings),
    ),
  );
}

function parkRings(element: OsmElement): [number, number][][] {
  if (!element.tags?.leisure || !PARK_LEISURE.test(element.tags.leisure)) return [];
  if (element.geometry && element.geometry.length >= 4) return [toRing(element.geometry)];
  const lines = (element.members ?? [])
    .map((member) => (member.geometry ? toRing(member.geometry) : []))
    .filter((line) => line.length >= 2);
  return chainLines(lines);
}

export interface OsmArea {
  spots: PublicSpot[];
  parks: ParkArea[];
}

/** Past the tile edge, so parks a short walk away are still downloaded. */
export const SEARCH_MARGIN_DEGREES = 0.03;

export function searchBbox(tileLat: number, tileLon: number): string {
  const south = (tileLat - SEARCH_MARGIN_DEGREES).toFixed(4);
  const west = (tileLon - SEARCH_MARGIN_DEGREES).toFixed(4);
  const north = (tileLat + SEARCH_MARGIN_DEGREES).toFixed(4);
  const east = (tileLon + SEARCH_MARGIN_DEGREES).toFixed(4);
  return `${south},${west},${north},${east}`;
}

function elementPoint(element: OsmElement): OsmPoint | null {
  if (element.lat !== undefined && element.lon !== undefined) return { lat: element.lat, lon: element.lon };
  if (element.center) return element.center;
  const ring = parkRings(element)[0];
  if (!ring || ring.length === 0) return null;
  const lon = ring.reduce((sum, point) => sum + point[0], 0) / ring.length;
  const lat = ring.reduce((sum, point) => sum + point[1], 0) / ring.length;
  return { lat, lon };
}

const OVERPASS_TIMEOUT_MS = 12000;

async function overpassElements(query: string, fetchImpl: typeof fetch): Promise<OsmElement[]> {
  const attempts = OVERPASS_ENDPOINTS.map(async (endpoint) => {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      body: `data=${encodeURIComponent(query)}`,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(OVERPASS_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(String(response.status));
    const json = (await response.json()) as { elements?: OsmElement[] };
    const elements = json.elements ?? [];
    if (elements.length === 0) throw new Error("empty");
    return elements;
  });
  try {
    return await Promise.any(attempts);
  } catch {
    return [];
  }
}

export async function fetchPublicOsmSpots(
  tileLat: number,
  tileLon: number,
  cache: SpotCache = browserCache(),
  fetchImpl: typeof fetch = fetch,
): Promise<OsmArea> {
  const cacheKey = `goyetis_osm_v4_${tileLat.toFixed(2)}_${tileLon.toFixed(2)}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    const parsed = JSON.parse(cached) as { timestamp: number; spots: PublicSpot[]; parks?: ParkArea[] };
    if (Date.now() - parsed.timestamp < CACHE_MS) {
      return { spots: parsed.spots, parks: parsed.parks ?? [] };
    }
  }

  const bbox = searchBbox(tileLat, tileLon);
  const elements = await overpassElements(
    `
    [out:json][timeout:12];
    (
      node["leisure"~"^(park|playground|garden|recreation_ground|nature_reserve|dog_park)$"]["access"!~"private|no"](${bbox});
      way["leisure"~"^(park|playground|garden|recreation_ground|nature_reserve|dog_park)$"]["access"!~"private|no"](${bbox});
      relation["leisure"~"^(park|playground|garden|recreation_ground|nature_reserve|dog_park)$"]["access"!~"private|no"](${bbox});
      node["amenity"~"^(cafe|library|fountain)$"]["access"!~"private|no"](${bbox});
      way["amenity"~"^(cafe|library|fountain)$"]["access"!~"private|no"](${bbox});
      node["tourism"~"^(artwork|viewpoint|museum)$"]["access"!~"private|no"](${bbox});
      way["tourism"~"^(artwork|viewpoint|museum)$"]["access"!~"private|no"](${bbox});
    );
    out geom;
    `,
    fetchImpl,
  );
  const seen = new Set<string>();
  const merged = elements.filter((element) => {
    const key = `${element.type ?? "x"}:${element.id ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const spots = merged
    .map((element): PublicSpot | null => {
      const point = elementPoint(element);
      if (!point) return null;
      const leisure = element.tags?.leisure;
      const isPark = leisure !== undefined && PARK_LEISURE.test(leisure);
      const label = element.tags?.name || leisure || element.tags?.amenity || element.tags?.tourism || "Public place";
      return {
        lat: point.lat,
        lon: point.lon,
        label,
        osmId: element.id,
        parkOsmId: isPark ? element.id : undefined,
      };
    })
    .filter((spot): spot is PublicSpot => spot !== null);
  const parks = merged
    .map((element): ParkArea | null => {
      if (element.id === undefined) return null;
      const rings = parkRings(element).filter((ring) => ring.length >= 4);
      if (rings.length === 0) return null;
      return { osmId: element.id, rings };
    })
    .filter((park): park is ParkArea => park !== null);

  if (spots.length > 0 || parks.length > 0) {
    try {
      cache.set(cacheKey, JSON.stringify({ timestamp: Date.now(), spots, parks }));
    } catch {
      // A full park outline can exceed the browser's storage quota. The map still draws it this session.
    }
  }
  return { spots, parks };
}

export async function getHourlyPublicYetis(
  player: Coordinates,
  now = Date.now(),
  cache?: SpotCache,
): Promise<{ spawns: YetiSpawn[]; parks: ParkArea[] }> {
  const tileLat = Math.round(player.lat * 100) / 100;
  const tileLon = Math.round(player.lon * 100) / 100;
  const hour = hourBucket(now);
  const { spots, parks } = await fetchPublicOsmSpots(tileLat, tileLon, cache);
  const hourly =
    spots.length > 0 ? selectPublicSpawns(spots, tileLat, tileLon, hour) : fallbackSpawns(player, hour);
  const spawns = ensureNearbyYeti(hourly, spots, parks, player, hour);
  return { spawns, parks: parksWithYetis(spawns, parks) };
}

const NEARBY_METERS = 400;
const PARK_REACH_METERS = 800;

function closestPointOnRing(player: Coordinates, ring: [number, number][]): Coordinates {
  const metersPerLat = 111_320;
  const metersPerLon = Math.max(1, 111_320 * Math.cos((player.lat * Math.PI) / 180));
  const px = player.lon * metersPerLon;
  const py = player.lat * metersPerLat;
  let best = Number.POSITIVE_INFINITY;
  let bestPoint = { lon: ring[0][0], lat: ring[0][1] };
  for (let index = 0; index < ring.length - 1; index += 1) {
    const ax = ring[index][0] * metersPerLon;
    const ay = ring[index][1] * metersPerLat;
    const bx = ring[index + 1][0] * metersPerLon;
    const by = ring[index + 1][1] * metersPerLat;
    const dx = bx - ax;
    const dy = by - ay;
    const length = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length));
    const x = ax + t * dx;
    const y = ay + t * dy;
    const distance = (x - px) ** 2 + (y - py) ** 2;
    if (distance < best) {
      best = distance;
      bestPoint = { lon: x / metersPerLon, lat: y / metersPerLat };
    }
  }
  return bestPoint;
}

function distanceToPark(player: Coordinates, park: ParkArea): number {
  if (pointInRings(player.lon, player.lat, park.rings)) return 0;
  return Math.min(
    ...park.rings.map((ring) => getDistanceMeters(player, closestPointOnRing(player, ring))),
  );
}

function stepToward(from: Coordinates, to: Coordinates, meters: number): Coordinates {
  const distance = getDistanceMeters(from, to);
  if (distance < 1) return { ...to };
  const t = Math.min(1, meters / distance);
  return {
    lat: from.lat + (to.lat - from.lat) * t,
    lon: from.lon + (to.lon - from.lon) * t,
  };
}

function pointOnNearSide(player: Coordinates, park: ParkArea): Coordinates {
  const ring = park.rings.reduce((largest, next) => (next.length > largest.length ? next : largest));
  const centroid = ring.reduce(
    (sum, [lon, lat]) => ({ lon: sum.lon + lon / ring.length, lat: sum.lat + lat / ring.length }),
    { lon: 0, lat: 0 },
  );
  if (pointInRings(player.lon, player.lat, park.rings)) {
    const towardEdge = stepToward(player, closestPointOnRing(player, ring), 80);
    if (pointInRings(towardEdge.lon, towardEdge.lat, park.rings)) return towardEdge;
  }
  const boundary = closestPointOnRing(player, ring);
  for (const meters of [60, 100, 160, 240]) {
    const candidate = stepToward(boundary, centroid, meters);
    if (pointInRings(candidate.lon, candidate.lat, park.rings)) return candidate;
  }
  if (pointInRings(centroid.lon, centroid.lat, park.rings)) return centroid;
  return { lon: ring[0][0], lat: ring[0][1] };
}

function withSpawn(
  spawns: YetiSpawn[],
  extra: YetiSpawn,
  player: Coordinates,
  park: ParkArea | null,
): YetiSpawn[] {
  if (spawns.some((spawn) => getDistanceMeters(spawn, extra) < 40)) return spawns;
  const next = [...spawns, extra];
  while (next.length > MAX_YETIS) {
    let farthest = -1;
    for (let index = 0; index < next.length; index += 1) {
      if (next[index] === extra) continue;
      if (park && pointInRings(next[index].lon, next[index].lat, park.rings)) continue;
      if (farthest < 0 || getDistanceMeters(next[index], player) > getDistanceMeters(next[farthest], player)) {
        farthest = index;
      }
    }
    if (farthest < 0) break;
    next.splice(farthest, 1);
  }
  return next;
}

/** One to three Yetis can share a park. The hour picks how many, and there is always at least one. */
export function yetisForPark(hour: number, parkId: number, places: number): number {
  if (places <= 1) return 1;
  const roll = seededRandom(hour * 13 + parkId);
  return 1 + Math.floor(roll * Math.min(3, places));
}

/** Keep the hourly set, and make sure the nearest park has its Yetis for this hour. */
export function ensureNearbyYeti(
  spawns: YetiSpawn[],
  spots: PublicSpot[],
  parks: ParkArea[],
  player: Coordinates,
  hour: number,
): YetiSpawn[] {
  let next = spawns;
  const park = parks.reduce<ParkArea | null>((nearest, candidate) => {
    if (!nearest) return candidate;
    return distanceToPark(player, candidate) < distanceToPark(player, nearest) ? candidate : nearest;
  }, null);

  if (park && distanceToPark(player, park) <= PARK_REACH_METERS) {
    const insideSpots = spots
      .filter((spot) => pointInRings(spot.lon, spot.lat, park.rings))
      .sort((a, b) => getDistanceMeters(player, a) - getDistanceMeters(player, b));
    const nearSide = pointOnNearSide(player, park);
    const candidates = [...insideSpots];
    if (candidates.every((spot) => getDistanceMeters(spot, nearSide) >= 40)) {
      const label = spots.find((spot) => spot.osmId === park.osmId)?.label || "Park";
      candidates.unshift({ lat: nearSide.lat, lon: nearSide.lon, label });
    }
    const minCount = yetisForPark(hour, park.osmId, Math.max(candidates.length, 1));
    for (const candidate of candidates) {
      const inPark = next.filter((spawn) => pointInRings(spawn.lon, spawn.lat, park.rings)).length;
      if (inPark >= minCount) break;
      if (next.some((spawn) => getDistanceMeters(spawn, candidate) < 40)) continue;
      const lat = Number(candidate.lat.toFixed(6));
      const lon = Number(candidate.lon.toFixed(6));
      const spawn = {
        ...placeMystic(lat, lon, hour, next.length + 20, candidate.label, true),
        parkOsmId: park.osmId,
      };
      next = withSpawn(next, spawn, player, park);
    }
  }

  if (next.every((spawn) => getDistanceMeters(player, spawn) > NEARBY_METERS)) {
    const spot = spots.reduce<PublicSpot | null>((nearest, candidate) => {
      if (!nearest) return candidate;
      return getDistanceMeters(player, candidate) < getDistanceMeters(player, nearest) ? candidate : nearest;
    }, null);
    const extra = spot
      ? placeMystic(Number(spot.lat.toFixed(6)), Number(spot.lon.toFixed(6)), hour, next.length + 20, spot.label, true)
      : fallbackSpawns(player, hour)[0];
    const tagged = spot?.parkOsmId === undefined ? extra : { ...extra, parkOsmId: spot.parkOsmId };
    next = withSpawn(next, tagged, player, park);
  }

  const parkSpot = spots.reduce<PublicSpot | null>((nearest, candidate) => {
    if (candidate.parkOsmId === undefined) return nearest;
    if (!nearest) return candidate;
    return getDistanceMeters(player, candidate) < getDistanceMeters(player, nearest) ? candidate : nearest;
  }, null);
  if (
    parkSpot?.parkOsmId !== undefined &&
    getDistanceMeters(player, parkSpot) <= PARK_REACH_METERS &&
    next.every(
      (spawn) => spawn.parkOsmId !== parkSpot.parkOsmId && getDistanceMeters(spawn, parkSpot) >= 40,
    )
  ) {
    const placed = {
      ...placeMystic(
        Number(parkSpot.lat.toFixed(6)),
        Number(parkSpot.lon.toFixed(6)),
        hour,
        next.length + 30,
        parkSpot.label,
        true,
      ),
      parkOsmId: parkSpot.parkOsmId,
    };
    next = withSpawn(next, placed, player, park);
  }

  return next;
}
