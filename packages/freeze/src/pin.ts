import { readFile } from "node:fs/promises";
import type { CodeReview } from "./scan.ts";
import { emptyReview } from "./scan.ts";
import { walrusId, type ChainResource, type NameLink, type SuiNetworkName } from "./site.ts";

export interface PinnedResource {
  path: string;
  walrusId: string;
  contentHash: string;
}

/**
 * The file a person keeps. Later checks compare the live name, the owner keys,
 * and the Walrus bytes with this copy. The website and the portal are not asked.
 */
export interface FreezePin {
  version: 1;
  network: SuiNetworkName;
  name: string | null;
  objectId: string;
  owner: string;
  nameOwner: string | null;
  walrusSiteId: string | null;
  nameExpiresAt: string | null;
  resources: PinnedResource[];
  code: CodeReview;
}

export function buildPin(input: {
  network: SuiNetworkName;
  objectId: string;
  owner: string;
  name: NameLink | null;
  resources: ChainResource[];
  code: CodeReview;
}): FreezePin {
  return {
    version: 1,
    network: input.network,
    name: input.name?.name ?? null,
    objectId: input.objectId.toLowerCase(),
    owner: input.owner,
    nameOwner: input.name?.nameOwner ?? null,
    walrusSiteId: input.name?.walrusSiteId ?? null,
    nameExpiresAt: input.name?.expirationMs ?? null,
    resources: input.resources
      .map((resource) => ({
        path: resource.path.replace(/^\/+/, ""),
        walrusId: walrusId(resource),
        contentHash: resource.contentHash,
      }))
      .sort((left, right) => left.path.localeCompare(right.path)),
    code: {
      readsLocation: input.code.readsLocation,
      hosts: [...input.code.hosts].sort(),
      addresses: [...input.code.addresses].sort(),
      packageId: input.code.packageId,
      registryId: input.code.registryId,
      treasury: input.code.treasury,
    },
  };
}

export function serializePin(pin: FreezePin): string {
  return `${JSON.stringify(pin, null, 2)}\n`;
}

export function parsePin(text: string, label = "pin"): FreezePin {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${label} is not a freeze pin`);
  }
  const pin = parsed as Partial<FreezePin>;
  if (pin.version !== 1) throw new Error(`${label} is not a freeze pin`);
  if (pin.network !== "testnet" && pin.network !== "mainnet") throw new Error(`${label} has no Sui network`);
  if (typeof pin.objectId !== "string" || !/^0x[0-9a-fA-F]+$/.test(pin.objectId)) {
    throw new Error(`${label} has no site object id`);
  }
  if (typeof pin.owner !== "string" || !Array.isArray(pin.resources)) throw new Error(`${label} is not a freeze pin`);
  const code = pin.code ?? emptyReview();
  if (!Array.isArray(code.hosts) || !Array.isArray(code.addresses) || typeof code.readsLocation !== "boolean") {
    throw new Error(`${label} has no code review`);
  }
  return {
    version: 1,
    network: pin.network,
    name: typeof pin.name === "string" ? pin.name : null,
    objectId: pin.objectId.toLowerCase(),
    owner: pin.owner,
    nameOwner: typeof pin.nameOwner === "string" ? pin.nameOwner : null,
    walrusSiteId: typeof pin.walrusSiteId === "string" ? pin.walrusSiteId.toLowerCase() : null,
    nameExpiresAt: typeof pin.nameExpiresAt === "string" ? pin.nameExpiresAt : null,
    resources: pin.resources.map((resource) => {
      const item = resource as Partial<PinnedResource>;
      if (typeof item.path !== "string" || typeof item.walrusId !== "string" || typeof item.contentHash !== "string") {
        throw new Error(`${label} has a file entry that is not a path, Walrus id, and hash`);
      }
      return { path: item.path.replace(/^\/+/, ""), walrusId: item.walrusId, contentHash: item.contentHash };
    }),
    code: {
      readsLocation: code.readsLocation,
      hosts: code.hosts.map((host) => String(host).toLowerCase()).sort(),
      addresses: code.addresses.map((address) => String(address).toLowerCase()).sort(),
      packageId: typeof code.packageId === "string" ? code.packageId.toLowerCase() : null,
      registryId: typeof code.registryId === "string" ? code.registryId.toLowerCase() : null,
      treasury: typeof code.treasury === "string" ? code.treasury.toLowerCase() : null,
    },
  };
}

export async function readPin(path: string): Promise<FreezePin> {
  return parsePin(await readFile(path, "utf8"), path);
}
