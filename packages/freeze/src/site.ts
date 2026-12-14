import { readFile } from "node:fs/promises";
import { blobIdFromU256, contentHashFromU256, quiltPatchId } from "./quilt.ts";

export type SuiNetworkName = "testnet" | "mainnet";

const NETWORKS: Record<SuiNetworkName, { graphql: string; aggregator: string }> = {
  testnet: {
    graphql: "https://graphql.testnet.sui.io/graphql",
    aggregator: "https://aggregator.walrus-testnet.walrus.space",
  },
  mainnet: {
    graphql: "https://graphql.mainnet.sui.io/graphql",
    aggregator: "https://aggregator.walrus-mainnet.walrus.space",
  },
};

const QUILT_PATCH_HEADER = "x-wal-quilt-patch-internal-id";

const SITE_QUERY = `query Site($id: SuiAddress!, $after: String) {
  object(address: $id) {
    owner {
      __typename
      ... on AddressOwner { address { address } }
      ... on ConsensusAddressOwner { address { address } }
      ... on ObjectOwner { address { address } }
      ... on Shared { initialSharedVersion }
    }
    asMoveObject {
      dynamicFields(first: 50, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes {
          value {
            __typename
            ... on MoveValue { json type { repr } }
            ... on MoveObject { contents { json type { repr } } }
          }
        }
      }
    }
  }
}`;

const NAME_QUERY = `query Name($name: String!) {
  nameRecord(name: $name) {
    domain
    contents { json }
  }
}`;

const OWNER_QUERY = `query Owner($id: SuiAddress!) {
  object(address: $id) {
    owner {
      __typename
      ... on AddressOwner { address { address } }
      ... on ConsensusAddressOwner { address { address } }
      ... on ObjectOwner { address { address } }
      ... on Shared { initialSharedVersion }
    }
  }
}`;

export interface ChainResource {
  path: string;
  blobId: string;
  quiltPatchId: string | null;
  /** sha256 of the file bytes, committed on the site object. */
  contentHash: string;
}

export interface NameLink {
  name: string;
  nftId: string | null;
  nameOwner: string | null;
  targetAddress: string | null;
  walrusSiteId: string | null;
  expirationMs: string | null;
}

export interface SiteSnapshot {
  owner: string;
  resources: ChainResource[];
}

export function walrusId(resource: ChainResource): string {
  return resource.quiltPatchId ?? resource.blobId;
}

export function suiName(input: string): string {
  const bare = input.trim().replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9-]+(\.sui)?$/.test(bare) || bare === "sui" || bare === ".sui") {
    throw new Error(`SuiNS name is not valid: ${input}`);
  }
  return bare.endsWith(".sui") ? bare : `${bare}.sui`;
}

export function siteObjectIdFromText(text: string, label: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${label} is not a site object id or ws-resources.json`);
  }
  const record = parsed as { objectId?: unknown; object_id?: unknown };
  const objectId = record.objectId ?? record.object_id;
  if (typeof objectId === "string" && /^0x[0-9a-fA-F]+$/.test(objectId)) return objectId.toLowerCase();
  throw new Error(`${label} has no site object id. Deploy the site, then run this again.`);
}

export async function readSiteTarget(target: string): Promise<string> {
  if (/^0x[0-9a-fA-F]+$/.test(target)) return target.toLowerCase();
  return siteObjectIdFromText(await readFile(target, "utf8"), target);
}

export function resourceFromFields(fields: Record<string, unknown>): ChainResource | null {
  const value = moveFields(fields.value) ?? fields;
  const path = typeof value.path === "string" ? value.path : moveString(fields.name);
  const blob = moveString(value.blob_id);
  const hash = moveString(value.blob_hash);
  if (!path || !blob || !hash) return null;
  const headers = headerMap(value.headers);
  const internal = headers.get(QUILT_PATCH_HEADER) ?? headers.get("x-quilt-patch-internal-id");
  const blobId = blobIdFromU256(blob);
  return {
    path,
    blobId,
    quiltPatchId: internal ? quiltPatchId(blobId, internal) : null,
    contentHash: contentHashFromU256(hash),
  };
}

export function ownerFromGraphQL(owner: { __typename?: string; address?: { address?: string } } | null | undefined): string {
  if (!owner) return "unknown";
  if (owner.__typename === "Shared") return "shared";
  if (owner.__typename === "Immutable") return "immutable";
  const address = owner.address?.address;
  if (typeof address === "string" && address.startsWith("0x")) return address.toLowerCase();
  return owner.__typename ?? "unknown";
}

export function parseNameRecord(name: string, json: unknown): Omit<NameLink, "nameOwner"> {
  const record = (json ?? {}) as {
    nft_id?: unknown;
    target_address?: unknown;
    expiration_timestamp_ms?: unknown;
    data?: { contents?: unknown };
  };
  const contents = Array.isArray(record.data?.contents) ? record.data.contents : [];
  let walrusSiteId: string | null = null;
  for (const entry of contents) {
    const item = entry as { key?: unknown; value?: unknown };
    if (item.key === "walrus_site_id" && typeof item.value === "string") walrusSiteId = item.value.toLowerCase();
  }
  const expiration = record.expiration_timestamp_ms;
  return {
    name,
    nftId: typeof record.nft_id === "string" ? record.nft_id.toLowerCase() : null,
    targetAddress: typeof record.target_address === "string" ? record.target_address.toLowerCase() : null,
    walrusSiteId,
    expirationMs: typeof expiration === "string" || typeof expiration === "number" ? String(expiration) : null,
  };
}

interface SiteFieldNode {
  value?: {
    __typename?: string;
    json?: unknown;
    type?: { repr?: string };
    contents?: { json?: unknown; type?: { repr?: string } };
  } | null;
}

interface SitePage {
  object: {
    owner?: { __typename?: string; address?: { address?: string } } | null;
    asMoveObject?: {
      dynamicFields?: {
        pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
        nodes?: SiteFieldNode[];
      } | null;
    } | null;
  } | null;
}

export async function loadSite(
  objectId: string,
  graphql: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SiteSnapshot> {
  const resources: ChainResource[] = [];
  let owner = "unknown";
  let cursor: string | null = null;
  for (let page = 0; page < 200; page += 1) {
    const data: SitePage = await graphqlQuery<SitePage>(graphql, SITE_QUERY, { id: objectId, after: cursor }, fetchImpl);
    if (!data.object) throw new Error(`No Sui object ${objectId}`);
    if (page === 0) owner = ownerFromGraphQL(data.object.owner);
    const connection = data.object.asMoveObject?.dynamicFields;
    for (const node of connection?.nodes ?? []) {
      const value = node.value;
      const repr = value?.type?.repr ?? value?.contents?.type?.repr ?? "";
      const json = value?.json ?? value?.contents?.json;
      if (!/::site::Resource$/.test(repr) || !json || typeof json !== "object") continue;
      const resource = resourceFromFields(json as Record<string, unknown>);
      if (resource) resources.push(resource);
    }
    if (!connection?.pageInfo?.hasNextPage || !connection.pageInfo.endCursor) break;
    cursor = connection.pageInfo.endCursor;
  }
  resources.sort((left, right) => left.path.localeCompare(right.path));
  return { owner, resources };
}

export async function loadSiteResources(
  objectId: string,
  network: SuiNetworkName,
  fetchImpl: typeof fetch = fetch,
): Promise<ChainResource[]> {
  const site = await loadSite(objectId, NETWORKS[network].graphql, fetchImpl);
  return site.resources;
}

export async function loadName(name: string, graphql: string, fetchImpl: typeof fetch = fetch): Promise<NameLink | null> {
  const normalized = suiName(name);
  const data = await graphqlQuery<{ nameRecord: { domain?: string; contents?: { json?: unknown } } | null }>(
    graphql,
    NAME_QUERY,
    { name: normalized },
    fetchImpl,
  );
  if (!data.nameRecord) return null;
  const parsed = parseNameRecord(normalized, data.nameRecord.contents?.json);
  let nameOwner: string | null = null;
  if (parsed.nftId) {
    const ownerData = await graphqlQuery<{ object: { owner?: { __typename?: string; address?: { address?: string } } } | null }>(
      graphql,
      OWNER_QUERY,
      { id: parsed.nftId },
      fetchImpl,
    );
    nameOwner = ownerFromGraphQL(ownerData.object?.owner);
  }
  return { ...parsed, nameOwner };
}

export function networkFromArgs(value: string | undefined): SuiNetworkName {
  if (value === undefined || value === "") return "testnet";
  if (value === "testnet" || value === "mainnet") return value;
  throw new Error("Sui network must be testnet or mainnet");
}

export function endpointsFor(network: SuiNetworkName, graphql?: string, aggregator?: string): { graphql: string; aggregator: string } {
  return {
    graphql: graphql || NETWORKS[network].graphql,
    aggregator: aggregator || NETWORKS[network].aggregator,
  };
}

export function aggregatorFor(network: SuiNetworkName): string {
  return NETWORKS[network].aggregator;
}

function moveFields(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  const record = value as { fields?: Record<string, unknown> };
  return record.fields ?? (value as Record<string, unknown>);
}

function moveString(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number") return String(value);
  const fields = moveFields(value);
  if (!fields) return null;
  if (typeof fields.path === "string") return fields.path;
  return null;
}

function headerMap(value: unknown): Map<string, string> {
  const fields = moveFields(value);
  const contents = fields?.contents;
  const headers = new Map<string, string>();
  if (!Array.isArray(contents)) return headers;
  for (const entry of contents) {
    const item = moveFields(entry);
    if (!item || typeof item.key !== "string" || typeof item.value !== "string") continue;
    headers.set(item.key.toLowerCase(), item.value);
  }
  return headers;
}

async function graphqlQuery<T>(
  graphql: string,
  query: string,
  variables: Record<string, unknown>,
  fetchImpl: typeof fetch,
): Promise<T> {
  const response = await fetchImpl(graphql, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!response.ok) throw new Error(`Sui GraphQL failed (${response.status})`);
  const body = (await response.json()) as { data?: T; errors?: Array<{ message?: string }> };
  if (body.errors?.length) throw new Error(body.errors[0]?.message ?? "Sui GraphQL failed");
  if (body.data === undefined) throw new Error("Sui GraphQL returned no data");
  return body.data;
}
