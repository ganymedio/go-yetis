import { describe, expect, it } from "vitest";
import { fetchWalrusBytes, walrusReadUrl } from "./walrus.ts";

const aggregator = "https://aggregator.walrus-mainnet.walrus.space/";
const blobId = "6XUOE-Q5-nAXHRifN6n9nomVDtHZQbGuAkW3PjlBuKo";
const patchId = `${blobId}BAQDQAA`;

describe("walrus reads", () => {
  it("reads a blob id from /v1/blobs", () => {
    expect(walrusReadUrl(aggregator, blobId, false)).toBe(
      `https://aggregator.walrus-mainnet.walrus.space/v1/blobs/${blobId}`,
    );
  });

  it("reads a quilt patch id from by-quilt-patch-id", () => {
    expect(walrusReadUrl(aggregator, patchId, true)).toBe(
      `https://aggregator.walrus-mainnet.walrus.space/v1/blobs/by-quilt-patch-id/${patchId}`,
    );
  });

  it("returns null when the aggregator has no blob", async () => {
    const fetchImpl = (async () => new Response(null, { status: 404 })) as typeof fetch;
    await expect(fetchWalrusBytes(aggregator, blobId, fetchImpl, false)).resolves.toBeNull();
  });
});
