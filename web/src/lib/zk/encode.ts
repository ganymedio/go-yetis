import { COS_BANDS } from "./cosTable";

/** ~30m in microdegrees. 270^2. One scaled unit is about 0.111m of latitude. */
export const MAX_DIST_SQ = 72900n;
export const CATCH_RADIUS_METERS = 30;
export const COORD_SCALE = 1_000_000;

export function scaleLatitude(lat: number): bigint {
  return BigInt(Math.round((lat + 90) * COORD_SCALE));
}

export function scaleLongitude(lon: number): bigint {
  return BigInt(Math.round((lon + 180) * COORD_SCALE));
}

/** Cosine band for the same scaled latitude the contract reads from the proof. */
export function cosineForScaledLatitude(spawnLat: bigint): number {
  const band = Number(spawnLat / BigInt(COORD_SCALE));
  if (band < 0 || band >= COS_BANDS.length) {
    throw new Error("Spawn latitude is outside the world");
  }
  return COS_BANDS[band];
}

export function fieldToLe32(value: bigint): Uint8Array {
  if (value < 0n) throw new Error("Field element must be non-negative");
  const out = new Uint8Array(32);
  let rest = value;
  for (let i = 0; i < 32; i += 1) {
    out[i] = Number(rest & 0xffn);
    rest >>= 8n;
  }
  return out;
}

export function concatBytes(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
