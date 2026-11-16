import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { serializeVerifyingKey, type SnarkVerifyingKey } from "../web/src/lib/zk/arkworks";

const keyPath = resolve("web/public/zk/verification_key.json");
const vk = JSON.parse(readFileSync(keyPath, "utf8")) as SnarkVerifyingKey;
const bytes = serializeVerifyingKey(vk);
const hex = `0x${Buffer.from(bytes).toString("hex")}`;
writeFileSync(resolve("contracts/verifying_key.hex"), `${hex}\n`);
console.log(`Wrote contracts/verifying_key.hex (${bytes.length} bytes)`);
console.log("Pass that hex to go_yetis::init_registry after publish.");
