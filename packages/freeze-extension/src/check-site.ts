import { compareAuthority, compareToPin, type CheckProblem } from "../../freeze/src/check.ts";
import type { FreezePin } from "../../freeze/src/pin.ts";
import { verifyRelease, type SignedRelease } from "../../freeze/src/release-core.ts";
import { endpointsFor, loadName, loadSite, type NameLink } from "../../freeze/src/site.ts";
import type { ChainResource } from "../../freeze/src/site.ts";
import type { CheckResult, CheckStatus, KeyWatch, PinWatch } from "./model.ts";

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

export async function checkKey(watch: KeyWatch, fetchImpl: typeof fetch = fetch): Promise<CheckResult> {
  try {
    const origin = `https://${watch.pageHost}`;
    const response = await fetchImpl(new URL("/release.json", origin), { cache: "no-store" });
    if (!response.ok) {
      return result(watch.id, "mismatch", `The site returned ${response.status} for release.json.`, []);
    }
    const parsed: unknown = await response.json();
    if (!isSignedRelease(parsed) || !verifyRelease(parsed, watch.publicKey)) {
      return result(watch.id, "mismatch", "release.json is not signed by the saved public key.", []);
    }
    for (const file of parsed.files) {
      const fileResponse = await fetchImpl(new URL(file.path, `${origin}/`), { cache: "no-store" });
      if (!fileResponse.ok) {
        return result(watch.id, "mismatch", `${file.path} returned ${fileResponse.status}.`, []);
      }
      const hash = await sha256Hex(await fileResponse.arrayBuffer());
      if (hash !== file.sha256.toLowerCase()) {
        return result(watch.id, "mismatch", `${file.path} does not match the signed SHA-256.`, []);
      }
    }
    return result(watch.id, "match", "The files match a list signed by the saved public key.", []);
  } catch (error) {
    return errorResult(watch.id, error);
  }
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

function result(watchId: string, status: CheckStatus, summary: string, problems: CheckProblem[]): CheckResult {
  return { watchId, status, summary, problems, checkedAt: new Date().toISOString() };
}

function errorResult(watchId: string, error: unknown): CheckResult {
  const message = error instanceof Error ? error.message : "The check failed.";
  return result(watchId, "error", message, []);
}
