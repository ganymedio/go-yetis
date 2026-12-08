import { blake2b } from "@noble/hashes/blake2b";

/** Sui's `sui::hash::blake2b256`. */
export function blake2b256(bytes: Uint8Array): Uint8Array {
  return blake2b(bytes, { dkLen: 32 });
}

/** True when a JPEG still has an APP1 segment, which is where EXIF and GPS live. */
export function jpegContainsExif(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) return false;
    const marker = bytes[offset + 1];
    if (marker === 0xd9 || marker === 0xda) return false;
    if (marker === 0xe1) return true;
    const length = (bytes[offset + 2] << 8) + bytes[offset + 3];
    if (length < 2 || offset + 2 + length > bytes.length) return false;
    offset += 2 + length;
  }
  return false;
}

/** The prefix `jpeg_has_app1` reads, stopping at the first APP1, SOS, or EOI marker. */
export function jpegScanPrefix(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) return bytes;
    const marker = bytes[offset + 1];
    if (marker === 0xd9 || marker === 0xda || marker === 0xe1) return bytes.slice(0, offset + 2);
    const length = (bytes[offset + 2] << 8) + bytes[offset + 3];
    if (length < 2 || offset + 2 + length > bytes.length) return bytes;
    offset += 2 + length;
  }
  return bytes;
}

export const FULL_FILE_DRY_RUN_LIMIT = 96 * 1024;

/** Sui rejects one transaction argument larger than 16,384 bytes. The JPEG is one argument, plus a short length prefix. */
export const MAX_PHOTO_BYTES = 15 * 1024;
