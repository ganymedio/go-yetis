/** Walrus stores a blob id on chain as a u256. The public id is those 32 bytes, little-endian, in URL-safe base64. */
export function blobIdFromU256(value: string): string {
  return base64Url(u256Bytes(value));
}

/** The site object stores sha256(file) as a little-endian u256. */
export function contentHashFromU256(value: string): string {
  return [...u256Bytes(value)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * A quilt patch id is the quilt blob id plus the patch version and column range.
 * The site object stores that range in the `x-wal-quilt-patch-internal-id` header.
 */
export function quiltPatchId(blobId: string, internalId: string): string {
  const hex = internalId.replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{10}$/.test(hex)) {
    throw new Error(`Quilt patch header is not 5 bytes: ${internalId}`);
  }
  const internal = bytesFromHex(hex);
  const blob = bytesFromBase64(standardBase64(blobId));
  const buffer = new Uint8Array(37);
  buffer.set(blob.subarray(0, Math.min(blob.length, 32)));
  const view = new DataView(buffer.buffer);
  view.setUint8(32, internal[0] ?? 0);
  view.setUint16(33, readUint16LE(internal, 1), true);
  view.setUint16(35, readUint16LE(internal, 3), true);
  return base64Url(buffer).slice(0, 50);
}

function u256Bytes(value: string): Uint8Array {
  if (!/^\d+$/.test(value)) throw new Error(`Expected a u256 decimal, got ${value}`);
  let rest = BigInt(value);
  const bytes = new Uint8Array(32);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number(rest & 0xffn);
    rest >>= 8n;
  }
  if (rest !== 0n) throw new Error("u256 does not fit in 32 bytes");
  return bytes;
}

function standardBase64(value: string): string {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const pad = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return normalized + pad;
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) + (bytes[offset + 1] ?? 0) * 256;
}

function bytesFromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function bytesFromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
