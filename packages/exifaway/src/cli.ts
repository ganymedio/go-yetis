#!/usr/bin/env tsx
import { readFile } from "node:fs/promises";
import { jpegContainsExif } from "./jpeg.ts";
import { resolveSuiNetwork } from "./networks.ts";
import { verifyPhotoObject, verifyTransaction } from "./suiCheck.ts";

function usage(): never {
  console.error(`Usage:
  exifaway file <photo.jpg>
  exifaway photo <object-id> [--network testnet|mainnet]
  exifaway tx <transaction-digest> [--network testnet|mainnet]`);
  process.exit(1);
}

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value) usage();
  return value;
}

const [command, target, ...rest] = process.argv.slice(2);
if (!command || !target) usage();

const network = resolveSuiNetwork(option(rest, "--network"));

if (command === "file") {
  const bytes = new Uint8Array(await readFile(target));
  if (jpegContainsExif(bytes)) {
    console.error("This file still has an EXIF segment.");
    console.error("This check did not use Sui. To verify a minted photo, pass its object id to `exifaway photo`.");
    process.exit(1);
  }
  console.log("This file has no EXIF segment.");
  console.log("This check did not use Sui. To verify a minted photo, pass its object id to `exifaway photo`.");
} else if (command === "photo") {
  const report = await verifyPhotoObject(network, target);
  for (const line of report.lines) console.log(line);
  if (!report.ok) process.exit(1);
} else if (command === "tx") {
  const report = await verifyTransaction(network, target);
  for (const line of report.lines) console.log(line);
  if (!report.ok) process.exit(1);
} else {
  usage();
}
