export interface Coordinates {
  lat: number;
  lon: number;
}

export function getDistanceMeters(a: Coordinates, b: Coordinates): number {
  const earth = 6_371_000;
  const phi1 = (a.lat * Math.PI) / 180;
  const phi2 = (b.lat * Math.PI) / 180;
  const dPhi = ((b.lat - a.lat) * Math.PI) / 180;
  const dLambda = ((b.lon - a.lon) * Math.PI) / 180;
  const h =
    Math.sin(dPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  return earth * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

const FEET_PER_METER = 3.28084;

export function formatFeet(meters: number): string {
  return `${Math.round(meters * FEET_PER_METER)} ft`;
}
