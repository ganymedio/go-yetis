import { SuiClient } from "@mysten/sui/client";
import { Transaction } from "@mysten/sui/transactions";
import { blake2b256, FULL_FILE_DRY_RUN_LIMIT, jpegScanPrefix } from "./jpeg.ts";
import { bytesToHex, hexToBytes, judgeLocally } from "./judge.ts";
import { NETWORKS, type SuiNetworkName } from "./networks.ts";

const DRY_RUN_SENDER = "0x0000000000000000000000000000000000000000000000000000000000000002";

export interface PhotoRecord {
  objectId: string;
  packageId: string;
  walrusBlobId: string;
  digest: Uint8Array;
}

export interface VerificationReport {
  ok: boolean;
  lines: string[];
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function readDigest(value: unknown): Uint8Array {
  if (Array.isArray(value) && value.every((item) => typeof item === "number")) {
    return Uint8Array.from(value);
  }
  if (typeof value === "string" && value.startsWith("0x")) return hexToBytes(value);
  throw new Error("The photo object has no BLAKE2b-256 digest");
}

export function photoFromObject(objectId: string, content: { type?: string; fields?: Record<string, unknown> }): PhotoRecord {
  const type = content.type ?? "";
  const packageId = type.split("::")[0];
  if (!packageId?.startsWith("0x") || !type.endsWith("::go_yetis::YetiPhoto")) {
    throw new Error("That object is not a Go Yetis photo");
  }
  const fields = content.fields ?? {};
  return {
    objectId,
    packageId,
    walrusBlobId: readString(fields.walrus_blob_id),
    digest: readDigest(fields.jpeg_digest),
  };
}

export async function loadPhoto(client: SuiClient, objectId: string): Promise<PhotoRecord> {
  const response = await client.getObject({ id: objectId, options: { showContent: true } });
  const content = response.data?.content;
  if (!content || content.dataType !== "moveObject") throw new Error("Sui did not return that photo");
  return photoFromObject(objectId, {
    type: content.type,
    fields: content.fields as Record<string, unknown>,
  });
}

export async function photoIdFromTransaction(client: SuiClient, digest: string): Promise<string> {
  const tx = await client.getTransactionBlock({ digest, options: { showObjectChanges: true } });
  const created = tx.objectChanges?.find(
    (change) => change.type === "created" && change.objectType.endsWith("::go_yetis::YetiPhoto"),
  );
  if (!created || created.type !== "created") throw new Error("That transaction did not mint a photo");
  return created.objectId;
}

export async function downloadBlob(aggregator: string, blobId: string, fetchImpl: typeof fetch = fetch): Promise<Uint8Array> {
  const response = await fetchImpl(`${aggregator}/v1/blobs/${encodeURIComponent(blobId)}`);
  if (!response.ok) throw new Error(`Walrus did not return the photo (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

export async function dryRun(
  client: SuiClient,
  packageId: string,
  bytes: Uint8Array,
  digest: Uint8Array,
): Promise<{ mode: "full file" | "header"; clean: boolean; detail: string }> {
  const full = bytes.length <= FULL_FILE_DRY_RUN_LIMIT;
  const input = full ? bytes : jpegScanPrefix(bytes);
  const tx = new Transaction();
  tx.setSender(DRY_RUN_SENDER);
  if (full) {
    tx.moveCall({
      target: `${packageId}::go_yetis::assert_clean_committed`,
      arguments: [tx.pure.vector("u8", Array.from(input)), tx.pure.vector("u8", Array.from(digest))],
    });
  } else {
    tx.moveCall({
      target: `${packageId}::go_yetis::assert_no_app1`,
      arguments: [tx.pure.vector("u8", Array.from(input))],
    });
  }
  const result = await client.devInspectTransactionBlock({ sender: DRY_RUN_SENDER, transactionBlock: tx });
  const status = result.effects.status;
  if (status.status === "success") {
    return {
      mode: full ? "full file" : "header",
      clean: true,
      detail: full
        ? "Sui recomputed BLAKE2b-256 and found no EXIF segment."
        : "The photo is too large for one dry-run, so Sui scanned the header for an EXIF segment.",
    };
  }
  return { mode: full ? "full file" : "header", clean: false, detail: status.error ?? "Sui rejected the photo" };
}

export async function verifyPhotoObject(network: SuiNetworkName, objectId: string): Promise<VerificationReport> {
  const endpoints = NETWORKS[network];
  const client = new SuiClient({ url: endpoints.fullnode });
  const photo = await loadPhoto(client, objectId);
  const bytes = await downloadBlob(endpoints.aggregator, photo.walrusBlobId);
  return report(client, photo.packageId, bytes, photo.digest);
}

export async function verifyTransaction(network: SuiNetworkName, digest: string): Promise<VerificationReport> {
  const client = new SuiClient({ url: NETWORKS[network].fullnode });
  const objectId = await photoIdFromTransaction(client, digest);
  const photoReport = await verifyPhotoObject(network, objectId);
  return { ok: photoReport.ok, lines: [`Photo object ${objectId}`, ...photoReport.lines] };
}

async function report(client: SuiClient, packageId: string, bytes: Uint8Array, expected: Uint8Array): Promise<VerificationReport> {
  const local = judgeLocally(bytes, expected);
  const localDigest = bytesToHex(blake2b256(bytes));
  const lines = [
    `BLAKE2b-256 ${local.digestMatches ? "matches" : "does not match"} the photo object (${localDigest}).`,
    local.hasExif ? "The JPEG still has an EXIF segment." : "The JPEG has no EXIF segment.",
  ];
  try {
    const vm = await dryRun(client, packageId, bytes, expected);
    lines.push(vm.clean ? vm.detail : `Sui dry-run rejected the photo: ${vm.detail}`);
    return { ok: local.digestMatches && !local.hasExif && vm.clean, lines };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The dry-run failed";
    lines.push(`Sui did not run the check: ${message}`);
    return { ok: false, lines };
  }
}
