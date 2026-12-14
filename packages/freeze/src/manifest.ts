import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const SKIP = new Set(["node_modules", ".git", ".next", ".DS_Store", "ws-resources.json"]);

export interface FrozenFile {
  path: string;
  sha256: string;
  size: number;
}

export interface FreezeManifest {
  version: 1;
  files: FrozenFile[];
}

export function assertSafePath(filePath: string): void {
  const parts = filePath.split("/");
  if (
    filePath === "" ||
    filePath.startsWith("/") ||
    parts.some((part) => part === "" || part === "." || part === "..")
  ) {
    throw new Error(`Unsafe path in freeze manifest: ${filePath}`);
  }
}

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function buildManifest(root: string): Promise<FreezeManifest> {
  const files: FrozenFile[] = [];

  async function walk(current: string): Promise<void> {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (SKIP.has(entry.name)) continue;
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(absolute);
        continue;
      }
      if (!entry.isFile()) continue;
      const relative = path.relative(root, absolute).split(path.sep).join("/");
      assertSafePath(relative);
      const data = await readFile(absolute);
      files.push({ path: relative, sha256: sha256(data), size: data.length });
    }
  }

  await walk(root);
  files.sort((left, right) => left.path.localeCompare(right.path));
  return { version: 1, files };
}

export function canonicalManifest(manifest: FreezeManifest): string {
  return `${JSON.stringify(manifest)}\n`;
}

export function manifestSha256(manifest: FreezeManifest): string {
  return sha256(new TextEncoder().encode(canonicalManifest(manifest)));
}
