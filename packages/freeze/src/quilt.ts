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
  const internal = Buffer.from(hex, "hex");
  const blob = Buffer.from(standardBase64(blobId), "base64");
  const buffer = Buffer.alloc(37);
  blob.copy(buffer, 0, 0, Math.min(blob.length, 32));
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  view.setUint8(32, internal[0]);
  view.setUint16(33, internal.readUInt16LE(1), true);
  view.setUint16(35, internal.readUInt16LE(3), true);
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

function base64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64").replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
