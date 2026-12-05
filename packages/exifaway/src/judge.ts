import { blake2b256, jpegContainsExif } from "./jpeg.ts";

export interface LocalJudgment {
  digestMatches: boolean;
  hasExif: boolean;
}

export function judgeLocally(bytes: Uint8Array, expectedDigest: Uint8Array): LocalJudgment {
  const digest = blake2b256(bytes);
  const digestMatches =
    digest.length === expectedDigest.length && digest.every((byte, index) => byte === expectedDigest[index]);
  return { digestMatches, hasExif: jpegContainsExif(bytes) };
}

export function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function hexToBytes(hex: string): Uint8Array {
  const cleaned = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (cleaned.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(cleaned)) {
    throw new Error("Digest is not hex");
  }
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = Number.parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  return out;
}
