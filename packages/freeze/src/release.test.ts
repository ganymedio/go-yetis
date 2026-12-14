import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ed25519 } from "@noble/curves/ed25519";
import { describe, expect, it } from "vitest";
import { bytesToHex, signRelease, verifyRelease, writeSignedRelease } from "./release.ts";

const SECRET = new Uint8Array(32).map((_, index) => index + 1);

describe("a signed release", () => {
  it("accepts the file list that was signed and rejects a changed hash", () => {
    const files = [
      { path: "index.html", sha256: "aa" },
      { path: "assets/app.js", sha256: "bb" },
    ];
    const release = signRelease(files, SECRET);
    const publicKey = bytesToHex(ed25519.getPublicKey(SECRET));
    expect(release.publicKey).toBe(publicKey);
    expect(verifyRelease(release, publicKey)).toBe(true);
    const swapped = {
      ...release,
      files: release.files.map((file) => (file.path === "index.html" ? { ...file, sha256: "cc" } : file)),
    };
    expect(verifyRelease(swapped, publicKey)).toBe(false);
    expect(verifyRelease({ ...release, publicKey: "ab".repeat(32) }, publicKey)).toBe(false);
  });

  it("writes release.json for a directory and leaves that file out of the signed list", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "freeze-release-"));
    const site = path.join(root, "site");
    await mkdir(site);
    await writeFile(path.join(site, "index.html"), "<p>Go Yetis</p>");
    const keyFile = path.join(root, "key.hex");
    const publicFile = path.join(root, "public.hex");
    await writeFile(keyFile, bytesToHex(SECRET));
    await writeFile(publicFile, bytesToHex(ed25519.getPublicKey(SECRET)));
    const release = await writeSignedRelease(site, keyFile, publicFile);
    expect(release.files.map((file) => file.path)).toEqual(["index.html"]);
    const written = JSON.parse(await readFile(path.join(site, "release.json"), "utf8"));
    expect(verifyRelease(written, release.publicKey)).toBe(true);
    const again = await writeSignedRelease(site, keyFile, publicFile);
    expect(again.signature).toBe(release.signature);
  });
});
