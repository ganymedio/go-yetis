import { describe, expect, it } from "vitest";
import { selectPublicSpawns } from "./publicSpawner";
import type { PublicSpot } from "./types";

const spots: PublicSpot[] = [
  { lat: 40.781, lon: -73.966, label: "Park" },
  { lat: 40.782, lon: -73.965, label: "Cafe" },
  { lat: 40.78, lon: -73.967, label: "Path" },
  { lat: 40.783, lon: -73.964, label: "Fountain" },
];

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
});
