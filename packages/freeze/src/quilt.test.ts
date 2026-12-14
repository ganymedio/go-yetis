import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { compareLocal, describeChanges } from "./check.ts";
import { compareWalrus } from "./walrus-check.ts";
import { blobIdFromU256, contentHashFromU256, quiltPatchId } from "./quilt.ts";
import { loadSiteResources, resourceFromFields, siteObjectIdFromText, type ChainResource } from "./site.ts";

const BLOB = "jkZ5UWT2SPN46czhU-brz4JmQlc-bJlD14MiBzldouU";

function u256(bytes: Buffer): string {
  let value = 0n;
  for (let index = bytes.length - 1; index >= 0; index -= 1) {
    value = (value << 8n) + BigInt(bytes[index]);
  }
  return value.toString();
}

describe("quilt patch ids", () => {
  it("rebuilds the public blob id and the patch id from the on-chain integers", () => {
    const padded = Buffer.from(BLOB.replaceAll("-", "+").replaceAll("_", "/"), "base64");
    expect(blobIdFromU256(u256(padded.subarray(0, 32)))).toBe(BLOB);
    expect(quiltPatchId(BLOB, "0x0101000200")).toBe(`${BLOB}BAQACAA`);
  });

  it("stores the file sha256 as the on-chain content hash", () => {
    const bytes = Buffer.from("<p>Go Yetis</p>");
    const hash = createHash("sha256").update(bytes).digest();
    expect(contentHashFromU256(u256(hash))).toBe(hash.toString("hex"));
  });
});

describe("site resources", () => {
  const hash = createHash("sha256").update("page").digest();
  const blobBytes = Buffer.alloc(32, 7);

  it("reads a quilt resource from a Sui dynamic field", () => {
    const resource = resourceFromFields({
      name: { fields: { path: "/index.html" } },
      value: {
        fields: {
          path: "/index.html",
          blob_id: u256(blobBytes),
          blob_hash: u256(hash),
          headers: {
            fields: {
              contents: [
                { fields: { key: "x-wal-quilt-patch-internal-id", value: "0x0101000200" } },
              ],
            },
          },
        },
      },
    });
    expect(resource?.path).toBe("/index.html");
    expect(resource?.contentHash).toBe(hash.toString("hex"));
    expect(resource?.quiltPatchId).toBe(`${resource?.blobId}BAQACAA`);
  });

  it("reads resources from the site object and skips the routes field", async () => {
    const fetchImpl = async () =>
      Response.json({
        data: {
          object: {
            owner: { __typename: "AddressOwner", address: { address: "0xabc" } },
            asMoveObject: {
              dynamicFields: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    value: {
                      __typename: "MoveValue",
                      type: { repr: "0x1::site::Routes" },
                      json: { contents: [] },
                    },
                  },
                  {
                    value: {
                      __typename: "MoveValue",
                      type: { repr: "0x1::site::Resource" },
                      json: {
                        path: "/index.html",
                        blob_id: u256(blobBytes),
                        blob_hash: u256(hash),
                        headers: { contents: [] },
                      },
                    },
                  },
                ],
              },
            },
          },
        },
      });
    const resources = await loadSiteResources("0xsite", "testnet", fetchImpl);
    expect(resources.map((resource) => resource.path)).toEqual(["/index.html"]);
    expect(resources[0]?.quiltPatchId).toBeNull();
  });

  it("reads the site object id saved by the site builder", () => {
    expect(siteObjectIdFromText('{"objectId":"0xabc"}', "ws-resources.json")).toBe("0xabc");
    expect(siteObjectIdFromText('{"object_id":"0xDEF"}', "ws-resources.json")).toBe("0xdef");
    expect(() => siteObjectIdFromText("{}", "ws-resources.json")).toThrow(/no site object id/);
  });
});

describe("checking a site", () => {
  const page: ChainResource = {
    path: "/index.html",
    blobId: BLOB,
    quiltPatchId: `${BLOB}BAQACAA`,
    contentHash: createHash("sha256").update("page").digest("hex"),
  };

  it("accepts Walrus bytes that hash to the site object", () => {
    expect(compareWalrus(page, new TextEncoder().encode("page"))).toBeNull();
    expect(compareWalrus(page, new TextEncoder().encode("other"))?.problem).toBe(
      "Walrus bytes do not match the site object",
    );
  });

  it("compares a local build by path and reports a replaced file", () => {
    const problems = compareLocal(
      [page],
      new Map([
        ["index.html", "different"],
        ["extra.js", "abc"],
      ]),
    );
    expect(problems.map((problem) => problem.problem)).toEqual([
      "not on the site object",
      "local file does not match the site object",
    ]);
  });

  it("names the file whose Walrus id moved", () => {
    const next = { ...page, quiltPatchId: `${BLOB}BAgADAA`, contentHash: "ff" };
    expect(describeChanges([page], [next])).toEqual([
      `index.html changed from ${page.quiltPatchId} to ${next.quiltPatchId}`,
    ]);
    expect(describeChanges([page], [page])).toEqual([]);
  });
});
