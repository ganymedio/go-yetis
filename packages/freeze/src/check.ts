import { sha256 } from "./manifest.ts";
import { buildManifest } from "./manifest.ts";
import type { FreezePin } from "./pin.ts";
import type { CodeReview } from "./scan.ts";
import { walrusId, type ChainResource, type NameLink } from "./site.ts";

export interface CheckProblem {
  path: string;
  problem: string;
}

export function sitePath(path: string): string {
  return path.replace(/^\/+/, "");
}

export function describeChanges(before: ChainResource[], after: ChainResource[]): string[] {
  const previous = new Map(before.map((resource) => [sitePath(resource.path), resource]));
  const next = new Map(after.map((resource) => [sitePath(resource.path), resource]));
  const lines: string[] = [];
  for (const [path, resource] of next) {
    const older = previous.get(path);
    if (!older) {
      lines.push(`${path} added ${walrusId(resource)}`);
      continue;
    }
    if (older.contentHash !== resource.contentHash || walrusId(older) !== walrusId(resource)) {
      lines.push(`${path} changed from ${walrusId(older)} to ${walrusId(resource)}`);
    }
  }
  for (const [path, resource] of previous) {
    if (!next.has(path)) lines.push(`${path} removed (was ${walrusId(resource)})`);
  }
  return lines;
}

export async function localHashes(root: string): Promise<Map<string, string>> {
  const manifest = await buildManifest(root);
  return new Map(manifest.files.map((file) => [sitePath(file.path), file.sha256]));
}

export function compareLocal(resources: ChainResource[], files: ReadonlyMap<string, string>): CheckProblem[] {
  const problems: CheckProblem[] = [];
  const seen = new Set<string>();
  for (const resource of resources) {
    const path = sitePath(resource.path);
    seen.add(path);
    const hash = files.get(path);
    if (hash === undefined) {
      problems.push({ path, problem: "missing from the local build" });
    } else if (hash !== resource.contentHash) {
      problems.push({ path, problem: "local file does not match the site object" });
    }
  }
  for (const path of files.keys()) {
    if (!seen.has(path)) problems.push({ path, problem: "not on the site object" });
  }
  problems.sort((left, right) => left.path.localeCompare(right.path));
  return problems;
}

export function compareWalrus(resource: ChainResource, bytes: Uint8Array | null): CheckProblem | null {
  const path = sitePath(resource.path);
  if (bytes == null) return { path, problem: "missing from Walrus" };
  if (sha256(bytes) !== resource.contentHash) return { path, problem: "Walrus bytes do not match the site object" };
  return null;
}

export function compareToPin(resources: ChainResource[], pin: FreezePin): CheckProblem[] {
  const live = new Map(resources.map((resource) => [sitePath(resource.path), resource]));
  const pinned = new Map(pin.resources.map((resource) => [resource.path, resource]));
  const problems: CheckProblem[] = [];
  for (const [path, resource] of live) {
    const expected = pinned.get(path);
    if (!expected) {
      problems.push({ path, problem: "added since the pin you saved" });
      continue;
    }
    if (expected.contentHash !== resource.contentHash || expected.walrusId !== walrusId(resource)) {
      problems.push({ path, problem: "replaced since the pin you saved" });
    }
  }
  for (const path of pinned.keys()) {
    if (!live.has(path)) problems.push({ path, problem: "removed since the pin you saved" });
  }
  problems.sort((left, right) => left.path.localeCompare(right.path));
  return problems;
}

export function compareAuthority(live: NameLink | null, owner: string, pin: FreezePin, now = Date.now()): CheckProblem[] {
  const problems: CheckProblem[] = [];
  if (owner !== pin.owner) {
    problems.push({
      path: "owner",
      problem: `the site owner changed from ${pin.owner} to ${owner}. That key can replace the published files`,
    });
  }
  if (!pin.name) return problems;
  if (!live) {
    problems.push({ path: "name", problem: `${pin.name} is not registered, so it can be pointed at other code` });
    return problems;
  }
  if (live.nameOwner !== pin.nameOwner) {
    problems.push({
      path: "name",
      problem: `the name owner changed from ${pin.nameOwner ?? "unknown"} to ${live.nameOwner ?? "unknown"}. That key can point ${pin.name} at a different site`,
    });
  }
  if (live.expirationMs && /^\d+$/.test(live.expirationMs) && BigInt(live.expirationMs) <= BigInt(now)) {
    problems.push({
      path: "name",
      problem: `${pin.name} is expired, so someone else can register it and point it at different code`,
    });
  }
  const pointed = live.walrusSiteId;
  if (pointed !== pin.objectId) {
    problems.push({
      path: "name",
      problem: pointed
        ? `${pin.name} points at ${pointed}. The pin recorded ${pin.objectId}`
        : `${pin.name} does not point at a Walrus site, so wal.app is not serving the pinned code`,
    });
  }
  return problems;
}

/** What a different site object, the one the name now points at, adds beyond the pin. */
export function compareReplacement(found: CodeReview, expected: CodeReview, name: string): CheckProblem[] {
  const problems: CheckProblem[] = [];
  if (found.readsLocation && !expected.readsLocation) {
    problems.push({ path: "name", problem: `${name} now serves code that reads device location` });
  }
  for (const host of found.hosts) {
    if (!expected.hosts.includes(host)) problems.push({ path: "name", problem: `${name} now serves code that calls ${host}` });
  }
  for (const address of found.addresses) {
    if (!expected.addresses.includes(address)) {
      problems.push({ path: "name", problem: `${name} now serves code that contains ${address}` });
    }
  }
  return problems;
}

export function compareCode(found: CodeReview, expected: CodeReview): CheckProblem[] {
  const problems: CheckProblem[] = [];
  if (found.readsLocation && !expected.readsLocation) {
    problems.push({ path: "code", problem: "the published code now reads device location" });
  }
  if (!found.readsLocation && expected.readsLocation) {
    problems.push({ path: "code", problem: "the published code no longer reads device location" });
  }
  for (const host of found.hosts) {
    if (!expected.hosts.includes(host)) problems.push({ path: "code", problem: `calls a new host ${host}` });
  }
  for (const host of expected.hosts) {
    if (!found.hosts.includes(host)) problems.push({ path: "code", problem: `no longer calls ${host}` });
  }
  for (const address of found.addresses) {
    if (!expected.addresses.includes(address)) problems.push({ path: "code", problem: `contains a new address ${address}` });
  }
  for (const address of expected.addresses) {
    if (!found.addresses.includes(address)) problems.push({ path: "code", problem: `no longer contains ${address}` });
  }
  for (const [label, id] of [
    ["package", expected.packageId],
    ["registry", expected.registryId],
    ["treasury", expected.treasury],
  ] as const) {
    if (id && !found.addresses.includes(id)) {
      problems.push({ path: "code", problem: `does not contain the ${label} id ${id}` });
    }
  }
  return problems;
}
