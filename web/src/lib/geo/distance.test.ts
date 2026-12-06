import { describe, expect, it } from "vitest";
import { formatFeet, getDistanceMeters } from "./distance";

describe("getDistanceMeters", () => {
  it("measures about 111.2km for one degree of longitude at the equator", () => {
    const meters = getDistanceMeters({ lat: 0, lon: 0 }, { lat: 0, lon: 1 });
    expect(meters).toBeGreaterThan(111_000);
    expect(meters).toBeLessThan(112_000);
  });

  it("is under 30 meters for a short walk north", () => {
    const meters = getDistanceMeters({ lat: 40.7812, lon: -73.9665 }, { lat: 40.7814, lon: -73.9665 });
    expect(meters).toBeGreaterThan(20);
    expect(meters).toBeLessThan(30);
  });
});

describe("formatFeet", () => {
  it("turns a meter distance into whole feet", () => {
    expect(formatFeet(30)).toBe("98 ft");
    expect(formatFeet(146)).toBe("479 ft");
  });
});
