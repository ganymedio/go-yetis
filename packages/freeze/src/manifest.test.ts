import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { compareFiles } from "./compare.ts";
import { buildManifest, manifestSha256, sha256 } from "./manifest.ts";

async function site(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "freeze-"));
  await mkdir(path.join(root, "zk"));
  await writeFile(path.join(root, "index.html"), "<p>Go Yetis</p>");
  await writeFile(path.join(root, "zk", "note.txt"), "same");
  return root;
}

describe("freeze manifest", () => {
  it("hashes the same files to the same manifest", async () => {
    const first = await buildManifest(await site());
    const second = await buildManifest(await site());
    expect(manifestSha256(first)).toBe(manifestSha256(second));
    expect(first.files.map((file) => file.path)).toEqual(["index.html", "zk/note.txt"]);
  });

  it("changes the manifest when a file changes", async () => {
    const root = await site();
    const before = manifestSha256(await buildManifest(root));
    await writeFile(path.join(root, "index.html"), "<p>Changed</p>");
    expect(manifestSha256(await buildManifest(root))).not.toBe(before);
  });

  it("reports a missing file and a changed file", async () => {
    const manifest = await buildManifest(await site());
    const index = manifest.files.find((file) => file.path === "index.html");
    expect(index).toBeDefined();
    const problems = compareFiles(
      manifest,
      new Map([
        ["index.html", new TextEncoder().encode("<p>Changed</p>")],
        ["zk/note.txt", null],
      ]),
    );
    expect(problems).toEqual([
      { path: "index.html", problem: "contents differ" },
      { path: "zk/note.txt", problem: "missing from the site" },
    ]);
    expect(sha256(new TextEncoder().encode("<p>Go Yetis</p>"))).toBe(index?.sha256);
  });
});
