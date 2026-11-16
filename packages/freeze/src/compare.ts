import { assertSafePath, sha256, type FreezeManifest } from "./manifest.ts";

export interface Mismatch {
  path: string;
  problem: string;
}

export function compareFiles(
  manifest: FreezeManifest,
  live: ReadonlyMap<string, Uint8Array | null>,
): Mismatch[] {
  const problems: Mismatch[] = [];
  for (const file of manifest.files) {
    assertSafePath(file.path);
    const bytes = live.get(file.path);
    if (bytes == null) {
      problems.push({ path: file.path, problem: "missing from the site" });
      continue;
    }
    if (bytes.length !== file.size || sha256(bytes) !== file.sha256) {
      problems.push({ path: file.path, problem: "contents differ" });
    }
  }
  return problems;
}
