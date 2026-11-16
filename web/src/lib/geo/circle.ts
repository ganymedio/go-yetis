import type { Coordinates } from "./distance";

/** A polygon MapLibre can draw. Longitude, then latitude. */
export function circleRing(center: Coordinates, radiusMeters: number, steps = 64): [number, number][] {
  const latRad = (center.lat * Math.PI) / 180;
  const metersPerLat = 111_320;
  const metersPerLon = Math.max(1, 111_320 * Math.cos(latRad));
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const theta = (i / steps) * Math.PI * 2;
    ring.push([
      center.lon + (radiusMeters * Math.cos(theta)) / metersPerLon,
      center.lat + (radiusMeters * Math.sin(theta)) / metersPerLat,
    ]);
  }
  return ring;
}
