import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const keyFile = resolve(homedir(), ".config/go-yetis/release-key.hex");
if (!existsSync(keyFile)) {
  console.log("No release key at ~/.config/go-yetis/release-key.hex. This build is unsigned.");
  process.exit(0);
}

const result = spawnSync(
  "pnpm",
  [
    "--filter",
    "freeze",
    "freeze",
    "sign",
    resolve(repo, "web/out"),
    "--key",
    keyFile,
    "--public",
    resolve(repo, "web/release-public.txt"),
  ],
  { cwd: repo, stdio: "inherit" },
);
process.exit(result.status ?? 1);
