import { compareAuthority, compareToPin, type CheckProblem } from "../../freeze/src/check.ts";
import type { FreezePin } from "../../freeze/src/pin.ts";
import { verifyRelease, type SignedRelease } from "../../freeze/src/release-core.ts";
import { endpointsFor, loadName, loadSite, type ChainResource, type NameLink } from "../../freeze/src/site.ts";
import type { CheckResult, CheckStatus, KeyWatch, PinWatch, ReleaseRecord } from "./model.ts";

export function judgePin(
  pin: FreezePin,
  owner: string,
  name: NameLink | null,
  resources: ChainResource[],
): { status: CheckStatus; summary: string; problems: CheckProblem[] } {
  const problems = [...compareAuthority(name, owner, pin), ...compareToPin(resources, pin)];
  if (problems.length === 0) {
    return { status: "match", summary: "The live blob ids match the pin.", problems };
  }
  const first = problems[0];
  return {
    status: "mismatch",
    summary: first ? `${first.path}: ${first.problem}` : "The live site does not match the pin.",
    problems,
  };
}

export async function checkPin(watch: PinWatch, fetchImpl: typeof fetch = fetch): Promise<CheckResult> {
  try {
    const endpoints = endpointsFor(watch.pin.network);
    const site = await loadSite(watch.pin.objectId, endpoints.graphql, fetchImpl);
    const name = watch.pin.name ? await loadName(watch.pin.name, endpoints.graphql, fetchImpl) : null;
    const judged = judgePin(watch.pin, site.owner, name, site.resources);
    return { watchId: watch.id, checkedAt: new Date().toISOString(), ...judged };
  } catch (error) {
    return errorResult(watch.id, error);
  }
}

export async function checkKey(
  watch: KeyWatch,
  fetchImpl: typeof fetch = fetch,
  onProgress?: (text: string) => void,
): Promise<CheckResult> {
  try {
    onProgress?.("Reading the signed file list.");
    const siteTask = watch.siteObjectId && watch.network
      ? loadSite(watch.siteObjectId, endpointsFor(watch.network).graphql, fetchImpl).then(
          (site) => ({ site, error: null as string | null }),
          (error: unknown) => ({ site: null, error: error instanceof Error ? error.message : "The site object could not be read." }),
        )
      : null;
    const origin = `https://${watch.pageHost}`;
    const response = await fetchImpl(new URL("/release.json", origin), { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    if (!response.ok) {
      return result(watch.id, "mismatch", `The site returned ${response.status} for its signed file list.`, []);
    }
    const parsed: unknown = await response.json();
    if (!isSignedRelease(parsed)) {
      return result(watch.id, "mismatch", "The site did not return a signed file list.", []);
    }
    const record: ReleaseRecord = {
      publisherKey: watch.publicKey,
      releaseKey: parsed.publicKey,
      signature: parsed.signature,
      files: parsed.files.map((file) => ({ path: file.path, sha256: file.sha256.toLowerCase(), computed: null })),
    };
    if (!verifyRelease(parsed, watch.publicKey)) {
      await attachChain(watch, record, siteTask);
      return result(watch.id, "mismatch", "This file list was not signed by the publisher key in this extension.", [], record);
    }
    const total = record.files.length;
    let done = 0;
    let failure: CheckResult | null = null;
    const abort = new AbortController();
    try {
      await mapPool(record.files, 6, async (file) => {
        if (failure || abort.signal.aborted) return;
        const fileResponse = await fetchImpl(new URL(file.path, `${origin}/`), {
          cache: "no-store",
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(20_000)]),
        });
        if (!fileResponse.ok) {
          failure = result(watch.id, "mismatch", `${file.path} returned ${fileResponse.status}.`, [], record);
          abort.abort();
          return;
        }
        file.computed = await sha256Hex(await fileResponse.arrayBuffer());
        done += 1;
        onProgress?.(`Checked ${done} out of ${total} files.`);
        if (file.computed !== file.sha256) {
          failure = result(watch.id, "mismatch", `${file.path} does not match the signed SHA-256.`, [], record);
          abort.abort();
        }
      });
    } catch (error) {
      if (failure) return failure;
      if (error instanceof Error && error.name === "AbortError") {
        return result(watch.id, "error", "The check was interrupted.", [], record);
      }
      throw error;
    }
    const chainProblem = await attachChain(watch, record, siteTask);
    if (failure) return failure;
    if (chainProblem) return result(watch.id, "mismatch", chainProblem, [], record);
    return result(watch.id, "match", `${total} files match the signed list.`, [], record);
  } catch (error) {
    return errorResult(watch.id, error);
  }
}

async function mapPool<T>(items: readonly T[], limit: number, run: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const index = next;
      next += 1;
      const item = items[index];
      if (item !== undefined) await run(item);
    }
  }
  const workers = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
}

async function attachChain(
  watch: KeyWatch,
  record: ReleaseRecord,
  siteTask: Promise<{ site: { resources: ChainResource[] } | null; error: string | null }> | null,
): Promise<string | null> {
  if (!watch.siteObjectId || !watch.network || !siteTask) return null;
  record.siteObjectId = watch.siteObjectId;
  record.network = watch.network;
  const loaded = await siteTask;
  if (!loaded.site) return loaded.error ?? "The site object could not be read.";
  const byPath = new Map(loaded.site.resources.map((resource) => [resource.path.replace(/^\/+/, ""), resource]));
  const problems: string[] = [];
  for (const file of record.files) {
    const resource = byPath.get(file.path.replace(/^\/+/, ""));
    if (!resource) {
      problems.push(`${file.path} is not on the site object.`);
      continue;
    }
    file.blobId = resource.blobId;
    file.quiltPatchId = resource.quiltPatchId;
    file.contentHash = resource.contentHash;
    if (file.computed && file.computed !== resource.contentHash) {
      problems.push(`${file.path} does not match the SHA-256 on the site object.`);
    }
  }
  return problems[0] ?? null;
}

function isSignedRelease(value: unknown): value is SignedRelease {
  if (!value || typeof value !== "object") return false;
  const release = value as Partial<SignedRelease>;
  return (
    release.version === 1 &&
    typeof release.publicKey === "string" &&
    typeof release.signature === "string" &&
    Array.isArray(release.files)
  );
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function result(
  watchId: string,
  status: CheckStatus,
  summary: string,
  problems: CheckProblem[],
  record?: ReleaseRecord,
): CheckResult {
  return { watchId, status, summary, problems, checkedAt: new Date().toISOString(), record };
}

function errorResult(watchId: string, error: unknown): CheckResult {
  const message = error instanceof Error ? error.message : "The check failed.";
  return result(watchId, "error", message, []);
}
