import { describe, expect, it } from "vitest";
import { headingFromOrientation, pitchFromBeta, projectYeti } from "./project";

const view = { viewWidth: 400, viewHeight: 800 };

describe("projectYeti", () => {
  const player = { lat: 40, lon: -74 };
  const spawn = { lat: 40.0003, lon: -74 };

  it("puts a Yeti due north in the middle when the camera looks north", () => {
    const placed = projectYeti({
      player,
      spawn,
      headingDeg: 0,
      pitchDeg: -3,
      ...view,
    });
    expect(placed.visible).toBe(true);
    expect(placed.centerX).toBeCloseTo(200, 0);
    expect(placed.footY).toBeGreaterThan(placed.headY);
    expect(placed.distanceM).toBeGreaterThan(30);
  });

  it("hides the Yeti when the camera looks the other way", () => {
    const placed = projectYeti({
      player,
      spawn,
      headingDeg: 180,
      pitchDeg: -3,
      ...view,
    });
    expect(placed.visible).toBe(false);
    expect(Math.abs(placed.relativeBearingDeg)).toBeGreaterThan(90);
  });

  it("draws a closer Yeti taller than a farther one", () => {
    const near = projectYeti({
      player,
      spawn: { lat: 40.00005, lon: -74 },
      headingDeg: 0,
      pitchDeg: -20,
      ...view,
    });
    const far = projectYeti({
      player,
      spawn,
      headingDeg: 0,
      pitchDeg: -20,
      ...view,
    });
    expect(near.footY - near.headY).toBeGreaterThan(far.footY - far.headY);
  });
});

describe("phone orientation", () => {
  it("reads an iPhone compass heading", () => {
    expect(headingFromOrientation({ webkitCompassHeading: 270 })).toBe(270);
  });

  it("reads an absolute Android heading", () => {
    expect(headingFromOrientation({ absolute: true, alpha: 90 })).toBe(270);
  });

  it("treats an upright phone as looking at the horizon", () => {
    expect(pitchFromBeta(90)).toBe(0);
    expect(pitchFromBeta(120)).toBeLessThan(0);
  });
});
