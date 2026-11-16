#!/usr/bin/env tsx
import { compareFiles } from "./compare.ts";
import { assertSafePath, buildManifest, manifestSha256 } from "./manifest.ts";
import { downloadManifest, uploadManifest } from "./walrus.ts";

function usage(): never {
  console.error(`Usage:
  freeze hash <directory>
  freeze publish <directory> [--epochs 5] [--publisher URL]
  freeze verify <site-url> <blob-id> [--aggregator URL]`);
  process.exit(1);
}

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value) usage();
  return value;
}

async function fetchLiveFile(siteUrl: string, filePath: string): Promise<Uint8Array | null> {
  assertSafePath(filePath);
  const url = new URL(filePath, siteUrl.endsWith("/") ? siteUrl : `${siteUrl}/`);
  const response = await fetch(url);
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`${filePath} returned ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

const [command, target, extra, ...rest] = process.argv.slice(2);
const args = [extra, ...rest].filter((arg): arg is string => arg !== undefined);

if (command === "hash" && target) {
  const manifest = await buildManifest(target);
  console.log(manifestSha256(manifest));
  console.log(`${manifest.files.length} files`);
} else if (command === "publish" && target) {
  const epochs = Number(option(args, "--epochs") ?? 5);
  const manifest = await buildManifest(target);
  const blobId = await uploadManifest(manifest, {
    epochs,
    publisher: option(args, "--publisher"),
  });
  console.log(blobId);
  console.log(`manifest ${manifestSha256(manifest)}`);
  console.log(`${manifest.files.length} files, stored for ${epochs} epochs`);
} else if (command === "verify" && target && extra && !extra.startsWith("--")) {
  const manifest = await downloadManifest(extra, {
    aggregator: option(args, "--aggregator"),
  });
  const live = new Map<string, Uint8Array | null>();
  for (const file of manifest.files) {
    live.set(file.path, await fetchLiveFile(target, file.path));
  }
  const problems = compareFiles(manifest, live);
  if (problems.length === 0) {
    console.log(`Matches ${extra} (${manifest.files.length} files)`);
  } else {
    for (const problem of problems) {
      console.error(`${problem.path}: ${problem.problem}`);
    }
    process.exit(1);
  }
} else {
  usage();
}
