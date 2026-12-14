import { sitePath } from "./check.ts";
import { buildManifest } from "./manifest.ts";

export async function localHashes(root: string): Promise<Map<string, string>> {
  const manifest = await buildManifest(root);
  return new Map(manifest.files.map((file) => [sitePath(file.path), file.sha256]));
}
