import { describe, expect, it } from "vitest";
import { getDistanceMeters } from "../geo/distance";
import {
  chainLines,
  ensureNearbyYeti,
  fetchPublicOsmSpots,
  parksWithYetis,
  pointInRing,
  searchBbox,
  selectPublicSpawns,
} from "./publicSpawner";
import type { ParkArea, PublicSpot, YetiSpawn } from "./types";

const spots: PublicSpot[] = [
  { lat: 40.781, lon: -73.966, label: "Park" },
  { lat: 40.782, lon: -73.965, label: "Cafe" },
  { lat: 40.78, lon: -73.967, label: "Path" },
  { lat: 40.783, lon: -73.964, label: "Fountain" },
];

describe("searchBbox", () => {
  it("includes a park that sits just past the one-kilometer tile", () => {
    const [south, , north] = searchBbox(42.4, -72.53).split(",").map(Number);
    expect(south).toBeLessThan(42.395);
    expect(north).toBeGreaterThan(42.412);
  });
});

describe("fetchPublicOsmSpots", () => {
  it("keeps the park when the other places request fails", async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      if (calls > 1) throw new Error("places unavailable");
      return new Response(
        JSON.stringify({
          elements: [
            {
              type: "way",
              id: 7,
              tags: { leisure: "park", name: "Mill River Recreation Area" },
              center: { lat: 42.412, lon: -72.527 },
              geometry: [
                { lon: -72.529, lat: 42.411 },
                { lon: -72.525, lat: 42.411 },
                { lon: -72.525, lat: 42.414 },
                { lon: -72.529, lat: 42.414 },
                { lon: -72.529, lat: 42.411 },
              ],
            },
          ],
        }),
      );
    };
    const area = await fetchPublicOsmSpots(42.4, -72.53, { get: () => null, set: () => undefined }, fetchImpl);
    expect(area.parks.map((park) => park.osmId)).toEqual([7]);
    expect(area.spots[0]?.label).toBe("Mill River Recreation Area");
    expect(area.spots[0]?.parkOsmId).toBe(7);
  });
});

describe("selectPublicSpawns", () => {
  it("picks the same public places for the same hour", () => {
    const first = selectPublicSpawns(spots, 40.78, -73.97, 10);
    const second = selectPublicSpawns(spots, 40.78, -73.97, 10);
    expect(first.map((spawn) => spawn.id)).toEqual(second.map((spawn) => spawn.id));
    expect(first.every((spawn) => spawn.isPublicVerified)).toBe(true);
    expect(new Set(first.map((spawn) => spawn.id)).size).toBe(first.length);
    expect(first.every((spawn) => spawn.name.startsWith("Mystic Yeti #"))).toBe(true);
    expect(first.every((spawn) => spawn.mysticNumber >= 1 && spawn.mysticNumber <= 5555)).toBe(true);
    expect(new Set(first.map((spawn) => spawn.mysticNumber)).size).toBe(first.length);
  });

  it("keeps the park id on a Yeti placed in that park", () => {
    const parkSpots = spots.map((spot) => ({ ...spot, parkOsmId: 42 }));
    const spawned = selectPublicSpawns(parkSpots, 40.78, -73.97, 10);
    expect(spawned.every((spawn) => spawn.parkOsmId === 42)).toBe(true);
  });

  it("places five to ten Yetis and keeps them out of one park cluster", () => {
    const places: PublicSpot[] = [
      { lat: 42.412, lon: -72.527, label: "Mill River", parkOsmId: 1 },
      { lat: 42.4121, lon: -72.5271, label: "North Garden", parkOsmId: 2 },
      { lat: 42.4122, lon: -72.5269, label: "South Garden", parkOsmId: 3 },
      { lat: 42.398, lon: -72.52, label: "Puffers Pond", parkOsmId: 4 },
      { lat: 42.39, lon: -72.54, label: "Brandywine", parkOsmId: 5 },
      { lat: 42.42, lon: -72.51, label: "Orchard", parkOsmId: 6 },
      { lat: 42.405, lon: -72.5, label: "Cole", parkOsmId: 7 },
      { lat: 42.43, lon: -72.545, label: "Wildwood", parkOsmId: 8 },
      { lat: 42.385, lon: -72.505, label: "Eastman", parkOsmId: 9 },
      { lat: 42.418, lon: -72.49, label: "Parsons", parkOsmId: 10 },
      { lat: 42.4, lon: -72.555, label: "Podick", parkOsmId: 11 },
    ];
    const spawned = selectPublicSpawns(places, 42.41, -72.53, 10);
    expect(spawned.length).toBeGreaterThanOrEqual(5);
    expect(spawned.length).toBeLessThanOrEqual(10);
    expect(spawned.some((spawn) => spawn.parkOsmId !== undefined)).toBe(true);
    for (let left = 0; left < spawned.length; left += 1) {
      for (let right = left + 1; right < spawned.length; right += 1) {
        expect(getDistanceMeters(spawned[left], spawned[right])).toBeGreaterThanOrEqual(250);
      }
    }
  });
});

describe("park outlines", () => {
  const park: ParkArea = {
    osmId: 7,
    rings: [
      [
        [-72.53, 42.406],
        [-72.528, 42.406],
        [-72.528, 42.408],
        [-72.53, 42.408],
      ],
    ],
  };

  it("joins a park that was split across two lines", () => {
    const rings = chainLines([
      [
        [0, 0],
        [1, 0],
      ],
      [
        [1, 0],
        [1, 1],
        [0, 0],
      ],
    ]);
    expect(rings).toHaveLength(1);
    expect(rings[0][0]).toEqual(rings[0][rings[0].length - 1]);
    expect(rings[0]).toHaveLength(4);
  });

  it("keeps a park that contains a Yeti and skips the others", () => {
    const elsewhere: ParkArea = {
      osmId: 8,
      rings: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      ],
    };
    expect(pointInRing(-72.529, 42.407, park.rings[0])).toBe(true);
    const highlighted = parksWithYetis([{ lat: 42.407, lon: -72.529 }], [park, elsewhere]);
    expect(highlighted.map((item) => item.osmId)).toEqual([7]);
  });
});

describe("ensureNearbyYeti", () => {
  const player = { lat: 42.407, lon: -72.532 };
  const park: ParkArea = {
    osmId: 7,
    rings: [
      [
        [-72.53, 42.406],
        [-72.528, 42.406],
        [-72.528, 42.408],
        [-72.53, 42.408],
      ],
    ],
  };
  const far: YetiSpawn = {
    id: 1,
    mysticNumber: 1,
    mysticObjectId: "0x1",
    name: "Mystic Yeti #1",
    character: "",
    rarity: "OG",
    imageUrl: "",
    detailsLoaded: false,
    lat: 42.42,
    lon: -72.55,
    hour: 10,
    index: 0,
    placeLabel: "Far path",
    isPublicVerified: true,
  };

  it("puts a Yeti inside the nearest park when the hourly picks are far away", () => {
    const spawned = ensureNearbyYeti([far], [], [park], player, 10);
    const nearby = spawned.find((spawn) => spawn.parkOsmId === 7);
    expect(nearby).toBeDefined();
    expect(pointInRing(nearby!.lon, nearby!.lat, park.rings[0])).toBe(true);
    expect(nearby!.lon).toBeGreaterThan(-72.53);
    expect(nearby!.lon).toBeLessThan(-72.528);
  });

  it("picks the same nearby Yeti for the same place and hour", () => {
    const first = ensureNearbyYeti([far], [], [park], player, 10);
    const second = ensureNearbyYeti([far], [], [park], player, 10);
    expect(first.map((spawn) => [spawn.lat, spawn.lon])).toEqual(second.map((spawn) => [spawn.lat, spawn.lon]));
  });

  it("leaves the set alone when a Yeti is already on the near side of that park", () => {
    const close = { ...far, lat: 42.407, lon: -72.5294, parkOsmId: 7 };
    const spawned = ensureNearbyYeti([close], [], [park], player, 10);
    expect(spawned).toHaveLength(1);
  });

  it("keeps every Yeti already standing in the park", () => {
    const west = { ...far, id: 1, lat: 42.4064, lon: -72.5296 };
    const east = { ...far, id: 2, lat: 42.4076, lon: -72.5284 };
    const spawned = ensureNearbyYeti([west, east], [], [park], player, 10);
    const inPark = spawned.filter((spawn) => pointInRing(spawn.lon, spawn.lat, park.rings[0]));
    expect(inPark.map((spawn) => spawn.id).sort()).toEqual([1, 2]);
  });

  it("puts a Yeti on the nearest park center within reach", () => {
    const parkSpot: PublicSpot = {
      lat: 42.412,
      lon: -72.527,
      label: "Mill River Recreation Area",
      osmId: 7,
      parkOsmId: 7,
    };
    const spawned = ensureNearbyYeti([far], [parkSpot], [], player, 10);
    expect(spawned.some((spawn) => spawn.parkOsmId === 7 && spawn.lat === 42.412)).toBe(true);
  });

  it("can place more than one Yeti in the park when several places are there", () => {
    const places: PublicSpot[] = [
      { lat: 42.4064, lon: -72.5296, label: "West lawn" },
      { lat: 42.4076, lon: -72.5284, label: "East lawn" },
      { lat: 42.4068, lon: -72.5288, label: "Playground" },
    ];
    const counts = Array.from({ length: 24 }, (_, hour) => {
      const spawned = ensureNearbyYeti([], places, [park], player, hour);
      return spawned.filter((spawn) => pointInRing(spawn.lon, spawn.lat, park.rings[0])).length;
    });
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...counts)).toBeGreaterThan(1);
    expect(Math.max(...counts)).toBeLessThanOrEqual(3);
  });
});
