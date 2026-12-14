const TEXT_EXTENSION = /\.(html?|js|mjs|cjs|css|json|svg|txt|map|webmanifest)$/i;
const URL_TEXT = /\b(?:https?|wss?):\/\/[^\s"'<>)\\`]+/gi;
const ADDRESS_TEXT = /\b0x[0-9a-fA-F]{64}\b/g;
const LOCATION_TEXT = /geolocation|getCurrentPosition|watchPosition/;

export interface CodeReview {
  readsLocation: boolean;
  hosts: string[];
  addresses: string[];
  packageId: string | null;
  registryId: string | null;
  treasury: string | null;
}

export function emptyReview(): CodeReview {
  return { readsLocation: false, hosts: [], addresses: [], packageId: null, registryId: null, treasury: null };
}

export function isTextPath(path: string): boolean {
  return TEXT_EXTENSION.test(path.split("?")[0] ?? path);
}

/** Reads the published files for outbound hosts, contract addresses, and location use. */
export function scanFiles(files: ReadonlyArray<{ path: string; bytes: Uint8Array }>): CodeReview {
  const hosts = new Set<string>();
  const addresses = new Set<string>();
  let readsLocation = false;
  for (const file of files) {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(file.bytes);
    for (const host of hostsIn(text)) hosts.add(host);
    if (!isTextPath(file.path)) continue;
    if (LOCATION_TEXT.test(text)) readsLocation = true;
    for (const match of text.match(ADDRESS_TEXT) ?? []) addresses.add(match.toLowerCase());
  }
  return {
    readsLocation,
    hosts: [...hosts].sort(),
    addresses: [...addresses].sort(),
    packageId: null,
    registryId: null,
    treasury: null,
  };
}

export function withExpectedIds(review: CodeReview, expected: { packageId?: string; registryId?: string; treasury?: string }): CodeReview {
  const packageId = expectedId(expected.packageId);
  const registryId = expectedId(expected.registryId);
  const treasury = expectedId(expected.treasury);
  for (const [label, id] of [
    ["package", packageId],
    ["registry", registryId],
    ["treasury", treasury],
  ] as const) {
    if (id && !review.addresses.includes(id)) {
      throw new Error(`Published code does not contain the ${label} id ${id}`);
    }
  }
  return { ...review, packageId, registryId, treasury };
}

function expectedId(value: string | undefined): string | null {
  if (!value) return null;
  const id = value.toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(id)) throw new Error(`Expected a Sui address, got ${value}`);
  return id;
}

function hostsIn(text: string): string[] {
  const hosts: string[] = [];
  for (const match of text.match(URL_TEXT) ?? []) {
    const trimmed = match.replace(/[),.;]+$/g, "");
    try {
      const url = new URL(trimmed);
      const host = url.hostname.toLowerCase();
      if (/^[a-z0-9.-]+$/.test(host)) hosts.push(host);
    } catch {
      continue;
    }
  }
  return hosts;
}
