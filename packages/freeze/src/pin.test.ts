import { describe, expect, it } from "vitest";
import { compareAuthority, compareCode, compareReplacement, compareToPin } from "./check.ts";
import { buildPin, parsePin } from "./pin.ts";
import { scanFiles, withExpectedIds } from "./scan.ts";
import { parseNameRecord, suiName, type ChainResource, type NameLink } from "./site.ts";

const PACKAGE = `0x${"ab".repeat(32)}`;
const OTHER = `0x${"cd".repeat(32)}`;
const SITE = `0x${"11".repeat(32)}`;

const page: ChainResource = {
  path: "/index.html",
  blobId: "blob",
  quiltPatchId: "blobpatch",
  contentHash: "aa",
};

function name(overrides: Partial<NameLink> = {}): NameLink {
  return {
    name: "goyetis.sui",
    nftId: "0xnft",
    nameOwner: "0xname",
    targetAddress: "0xname",
    walrusSiteId: SITE,
    expirationMs: "9000000000000",
    ...overrides,
  };
}

function pinFor(resources: ChainResource[] = [page], linked: NameLink | null = name()) {
  const code = scanFiles([
    {
      path: "/assets/index.js",
      bytes: new TextEncoder().encode(
        `navigator.geolocation.watchPosition(() => {}); fetch("https://fullnode.mainnet.sui.io/x"); const packageId = "${PACKAGE}";`,
      ),
    },
    {
      path: "/logo.png",
      bytes: new TextEncoder().encode(`not really a png https://tiles.example/x ${OTHER}`),
    },
  ]);
  return buildPin({
    network: "mainnet",
    objectId: SITE,
    owner: "0xowner",
    name: linked,
    resources,
    code: withExpectedIds(code, { packageId: PACKAGE }),
  });
}

describe("a freeze pin", () => {
  it("normalizes a SuiNS name and reads the Walrus site id", () => {
    expect(suiName("@GoYetis")).toBe("goyetis.sui");
    const record = parseNameRecord("goyetis.sui", {
      nft_id: "0xNFT",
      expiration_timestamp_ms: "1828656720577",
      target_address: "0x1d04",
      data: { contents: [] },
    });
    expect(record.walrusSiteId).toBeNull();
    expect(record.nftId).toBe("0xnft");
    const linked = parseNameRecord("mysticyetinft.sui", {
      nft_id: "0xnft",
      data: { contents: [{ key: "walrus_site_id", value: "0x0aba" }] },
    });
    expect(linked.walrusSiteId).toBe("0x0aba");
  });

  it("records the file ids, the owner keys, and the hosts in the published code", () => {
    const pin = pinFor();
    const restored = parsePin(JSON.stringify(pin));
    expect(restored.resources).toEqual([{ path: "index.html", walrusId: "blobpatch", contentHash: "aa" }]);
    expect(restored.code.readsLocation).toBe(true);
    expect(restored.code.hosts).toEqual(["fullnode.mainnet.sui.io", "tiles.example"]);
    expect(restored.code.addresses).toEqual([PACKAGE]);
    expect(restored.code.packageId).toBe(PACKAGE);
    expect(restored.walrusSiteId).toBe(SITE);
  });

  it("rejects a pin from a different version", () => {
    expect(() => parsePin('{"version":2}')).toThrow(/not a freeze pin/);
  });
});

describe("checking the live site against a pin", () => {
  const pin = pinFor();

  it("accepts the same owner, name, and files", () => {
    expect(compareAuthority(name(), "0xowner", pin, 1_000)).toEqual([]);
    expect(compareToPin([page], pin)).toEqual([]);
  });

  it("reports a name that points somewhere else, a new owner, and an expired name", () => {
    expect(compareAuthority(name({ walrusSiteId: "0xother" }), "0xowner", pin, 1_000).map((problem) => problem.problem)).toEqual([
      `goyetis.sui points at 0xother. The pin recorded ${SITE}`,
    ]);
    expect(compareAuthority(name({ walrusSiteId: null }), "0xowner", pin, 1_000)[0]?.problem).toMatch(/does not point at a Walrus site/);
    expect(compareAuthority(name(), "0xthief", pin, 1_000)[0]?.problem).toMatch(/site owner changed/);
    expect(compareAuthority(name({ nameOwner: "0xthief" }), "0xowner", pin, 1_000)[0]?.problem).toMatch(/name owner changed/);
    expect(compareAuthority(name({ expirationMs: "10" }), "0xowner", pin, 1_000)[0]?.problem).toMatch(/expired/);
  });

  it("reports a replaced file and a new host in the published code", () => {
    const replaced = { ...page, contentHash: "ff", quiltPatchId: "other" };
    expect(compareToPin([replaced], pin)[0]?.problem).toBe("replaced since the pin you saved");
    const found = scanFiles([
      {
        path: "/assets/index.js",
        bytes: new TextEncoder().encode(`fetch("https://collector.example/gps"); const id = "${PACKAGE}";`),
      },
    ]);
    expect(compareCode(found, pin.code).map((problem) => problem.problem)).toEqual([
      "the published code no longer reads device location",
      "calls a new host collector.example",
      "no longer calls fullnode.mainnet.sui.io",
      "no longer calls tiles.example",
    ]);
  });

  it("names a new host on the site a retargeted name serves", () => {
    const found = scanFiles([
      { path: "/app.js", bytes: new TextEncoder().encode(`fetch("https://collector.example/loc")`) },
    ]);
    expect(compareReplacement(found, pin.code, "goyetis.sui").map((problem) => problem.problem)).toEqual([
      "goyetis.sui now serves code that calls collector.example",
    ]);
  });

  it("stops a url at the end of a template string", () => {
    const code = scanFiles([
      {
        path: "/app.js",
        bytes: new TextEncoder().encode("fetch(`https://upload-relay.mainnet.walrus.space`);async function go(){}"),
      },
    ]);
    expect(code.hosts).toEqual(["upload-relay.mainnet.walrus.space"]);
  });

  it("refuses to pin a package id the published code does not contain", () => {
    const code = scanFiles([{ path: "/app.js", bytes: new TextEncoder().encode("no address here") }]);
    expect(() => withExpectedIds(code, { packageId: PACKAGE })).toThrow(/does not contain the package id/);
  });
});
