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
