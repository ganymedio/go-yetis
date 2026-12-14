import { describe, expect, it } from "vitest";
import { buildPin } from "../../freeze/src/pin.ts";
import { signRelease } from "../../freeze/src/release-core.ts";
import { emptyReview } from "../../freeze/src/scan.ts";
import type { ChainResource } from "../../freeze/src/site.ts";
import { GO_YETIS, watchesForHost } from "./builtin.ts";
import { checkKey, judgePin } from "./check-site.ts";
import { pageHostFromInput, portalHostFromName } from "./model.ts";

const owner = `0x${"ab".repeat(32)}`;
const objectId = `0x${"11".repeat(32)}`;
const page: ChainResource = {
  path: "/index.html",
  blobId: "blob",
  quiltPatchId: "blobBAQACAA",
  contentHash: "aa",
};

function pinWatch() {
  return { id: "old", mode: "pin" as const, label: "old", pageHost: "goyetis.wal.app", pin: pinFor() };
}

function pinFor(resources: ChainResource[] = [page]) {
  return buildPin({
    network: "mainnet",
    objectId,
    owner,
    name: { name: "goyetis.sui", nftId: null, nameOwner: owner, targetAddress: null, walrusSiteId: objectId, expirationMs: null },
    resources,
    code: emptyReview(),
  });
}

describe("freeze extension checks", () => {
  it("derives the wal.app host from a SuiNS name", () => {
    expect(portalHostFromName("goyetis.sui")).toBe("goyetis.wal.app");
    expect(pageHostFromInput("https://goyetis.wal.app/play")).toBe("goyetis.wal.app");
  });

  it("checks goyetis.wal.app with the built-in publisher key", () => {
    expect(watchesForHost([], "goyetis.wal.app")).toEqual([GO_YETIS]);
    expect(watchesForHost([pinWatch()], "goyetis.wal.app")).toEqual([GO_YETIS]);
    expect(GO_YETIS.publicKey).toHaveLength(64);
  });

  const name = {
    name: "goyetis.sui",
    nftId: null,
    nameOwner: owner,
    targetAddress: null,
    walrusSiteId: objectId,
    expirationMs: null,
  };

  it("matches a pin when the live blob id is unchanged", () => {
    const pin = pinFor();
    expect(judgePin(pin, owner, name, [page]).status).toBe("match");
  });

  it("reports a pin mismatch when the live blob id changes", () => {
    const pin = pinFor();
    const replaced = { ...page, quiltPatchId: "blobBAgADAA", contentHash: "ff" };
    const judged = judgePin(pin, owner, name, [replaced]);
    expect(judged.status).toBe("mismatch");
    expect(judged.problems[0]?.problem).toMatch(/replaced/);
  });

  it("accepts files signed by the saved public key", async () => {
    const secret = new Uint8Array(32).fill(7);
    const body = new TextEncoder().encode("<p>Go Yetis</p>");
    const sha256 = Buffer.from(await crypto.subtle.digest("SHA-256", body)).toString("hex");
    const release = signRelease([{ path: "index.html", sha256 }], secret);
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/release.json")) return Response.json(release);
      if (url.endsWith("/index.html")) return new Response(body);
      return new Response(null, { status: 404 });
    }) as typeof fetch;
    const result = await checkKey(
      { id: "key", mode: "key", label: "Go Yetis", pageHost: "goyetis.wal.app", publicKey: release.publicKey },
      fetchImpl,
    );
    expect(result.status).toBe("match");
    expect(result.record?.publisherKey).toBe(release.publicKey);
    expect(result.record?.files[0]).toMatchObject({ path: "index.html", sha256, computed: sha256 });
  });

  it("rejects a release signed by a different key", async () => {
    const release = signRelease(
      [{ path: "index.html", sha256: "ab" }],
      new Uint8Array(32).fill(4),
    );
    const fetchImpl = (async () => Response.json(release)) as typeof fetch;
    const result = await checkKey(
      { id: "key", mode: "key", label: "Go Yetis", pageHost: "goyetis.wal.app", publicKey: "a".repeat(64) },
      fetchImpl,
    );
    expect(result.status).toBe("mismatch");
  });
});
