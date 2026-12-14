import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { ed25519 } from "@noble/curves/ed25519";
import { buildManifest } from "./manifest.ts";
import { bytesToHex, hexToBytes, signRelease, type SignedRelease } from "./release-core.ts";

export const RELEASE_FILE = "release.json";
export { bytesToHex, hexToBytes, releasePayload, signRelease, verifyRelease } from "./release-core.ts";
export type { ReleaseFileEntry, SignedRelease } from "./release-core.ts";

export async function writeSignedRelease(root: string, keyFile: string, publicFile: string): Promise<SignedRelease> {
  const secretKey = hexToBytes(await readFile(keyFile, "utf8"));
  const expected = (await readFile(publicFile, "utf8")).trim().toLowerCase();
  const derived = bytesToHex(ed25519.getPublicKey(secretKey));
  if (derived !== expected) {
    throw new Error("The release key does not match web/release-public.txt");
  }
  const manifest = await buildManifest(root);
  const files = manifest.files.filter((file) => file.path !== RELEASE_FILE);
  const release = signRelease(files, secretKey);
  await writeFile(path.join(root, RELEASE_FILE), `${JSON.stringify(release, null, 2)}\n`);
  return release;
}
