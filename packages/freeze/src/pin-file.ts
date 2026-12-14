import { readFile } from "node:fs/promises";
import { parsePin, type FreezePin } from "./pin.ts";

export async function readPin(path: string): Promise<FreezePin> {
  return parsePin(await readFile(path, "utf8"), path);
}
