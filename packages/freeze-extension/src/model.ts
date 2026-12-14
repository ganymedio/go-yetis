import type { FreezePin } from "../../freeze/src/pin.ts";

export type CheckStatus = "match" | "mismatch" | "error";

export interface Problem {
  path: string;
  problem: string;
}

export interface PinWatch {
  id: string;
  mode: "pin";
  label: string;
  pageHost: string;
  pin: FreezePin;
}

export interface KeyWatch {
  id: string;
  mode: "key";
  label: string;
  pageHost: string;
  publicKey: string;
  siteObjectId?: string;
  network?: "mainnet" | "testnet";
}

export type Watch = PinWatch | KeyWatch;

export interface ReleaseFileRecord {
  path: string;
  sha256: string;
  computed: string | null;
  blobId?: string | null;
  quiltPatchId?: string | null;
  contentHash?: string | null;
}

export interface ReleaseRecord {
  publisherKey: string;
  releaseKey: string;
  signature: string;
  siteObjectId?: string;
  network?: "mainnet" | "testnet";
  chainNote?: string;
  files: ReleaseFileRecord[];
}

export interface CheckResult {
  watchId: string;
  status: CheckStatus;
  checkedAt: string;
  summary: string;
  problems: Problem[];
  record?: ReleaseRecord;
}

export function portalHostFromName(name: string): string {
  const bare = name.trim().replace(/^@/, "").toLowerCase().replace(/\.sui$/, "");
  return `${bare}.wal.app`;
}

export function pageHostFromInput(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) throw new Error("Enter the site host, such as goyetis.wal.app");
  const withScheme = /^https?:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
  const url = new URL(withScheme);
  if (!url.hostname.includes(".")) throw new Error("Enter a host such as goyetis.wal.app");
  return url.hostname;
}

export function isWatch(value: unknown): value is Watch {
  if (!value || typeof value !== "object") return false;
  const watch = value as Partial<Watch>;
  if (typeof watch.id !== "string" || typeof watch.label !== "string" || typeof watch.pageHost !== "string") return false;
  if (watch.mode === "pin") return Boolean((watch as PinWatch).pin);
  if (watch.mode === "key") return typeof (watch as KeyWatch).publicKey === "string";
  return false;
}
