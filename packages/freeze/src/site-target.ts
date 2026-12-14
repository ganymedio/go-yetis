import { readFile } from "node:fs/promises";
import { siteObjectIdFromText } from "./site.ts";

export async function readSiteTarget(target: string): Promise<string> {
  if (/^0x[0-9a-fA-F]+$/.test(target)) return target.toLowerCase();
  return siteObjectIdFromText(await readFile(target, "utf8"), target);
}
