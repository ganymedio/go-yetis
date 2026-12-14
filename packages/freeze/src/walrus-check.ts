import { sitePath, type CheckProblem } from "./check.ts";
import { sha256 } from "./manifest.ts";
import type { ChainResource } from "./site.ts";

export function compareWalrus(resource: ChainResource, bytes: Uint8Array | null): CheckProblem | null {
  const path = sitePath(resource.path);
  if (bytes == null) return { path, problem: "missing from Walrus" };
  if (sha256(bytes) !== resource.contentHash) return { path, problem: "Walrus bytes do not match the site object" };
  return null;
}
