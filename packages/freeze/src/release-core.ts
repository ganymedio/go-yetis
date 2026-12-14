import { ed25519 } from "@noble/curves/ed25519";

export interface ReleaseFileEntry {
  path: string;
  sha256: string;
}

/** The file published with the site. The signature covers `version` and `files` only. */
export interface SignedRelease {
  version: 1;
  publicKey: string;
  files: ReleaseFileEntry[];
  signature: string;
}

export function releasePayload(files: readonly ReleaseFileEntry[]): Uint8Array {
  const body = {
    version: 1 as const,
    files: [...files]
      .map((file) => ({ path: file.path.replace(/^\/+/, ""), sha256: file.sha256.toLowerCase() }))
      .sort((left, right) => left.path.localeCompare(right.path)),
  };
  return new TextEncoder().encode(JSON.stringify(body));
}

export function signRelease(files: readonly ReleaseFileEntry[], secretKey: Uint8Array): SignedRelease {
  if (secretKey.length !== 32) throw new Error("Release key must be 32 bytes");
  const publicKey = bytesToHex(ed25519.getPublicKey(secretKey));
  const signature = bytesToHex(ed25519.sign(releasePayload(files), secretKey));
  const payload = JSON.parse(new TextDecoder().decode(releasePayload(files))) as { files: ReleaseFileEntry[] };
  return { version: 1, publicKey, files: payload.files, signature };
}

export function verifyRelease(release: SignedRelease, expectedPublicKey: string): boolean {
  const expected = expectedPublicKey.trim().toLowerCase();
  if (release.version !== 1 || release.publicKey.toLowerCase() !== expected) return false;
  if (!Array.isArray(release.files)) return false;
  try {
    return ed25519.verify(hexToBytes(release.signature), releasePayload(release.files), hexToBytes(expected));
  } catch {
    return false;
  }
}

export function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase().replace(/\s+/g, "");
  if (!/^[0-9a-f]+$/.test(clean) || clean.length % 2 !== 0) throw new Error("Expected hex");
  const bytes = new Uint8Array(clean.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(clean.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}
