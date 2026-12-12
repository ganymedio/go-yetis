import { blake2b256, dryRun, jpegContainsExif, MAX_PHOTO_BYTES } from "exifaway";
import { getActiveNetwork } from "../sui/activeNetwork";
import { getSuiClient } from "../sui/client";
import { contractConfigured, packageFor } from "../sui/config";
import { uploadToWalrus, type WalrusPayer } from "./client";

async function encodeJpeg(bitmap: ImageBitmap, maxDim: number, quality: number): Promise<Uint8Array> {
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not read the photo");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), "image/jpeg", quality);
  });
  if (!blob) throw new Error("Could not encode the photo");
  return new Uint8Array(await blob.arrayBuffer());
}

/** Redraw the photo so camera EXIF, including GPS, is gone, and the file fits in a Sui transaction. */
export async function photoBytesForMint(file: Blob): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(file);
  try {
    let maxDim = 960;
    let quality = 0.8;
    for (let attempt = 0; attempt < 16; attempt += 1) {
      const bytes = await encodeJpeg(bitmap, maxDim, quality);
      if (bytes.length <= MAX_PHOTO_BYTES && !jpegContainsExif(bytes)) return bytes;
      quality = Math.round((quality - 0.08) * 100) / 100;
      if (quality < 0.4) {
        quality = 0.72;
        maxDim = Math.max(240, Math.round(maxDim * 0.75));
      }
    }
  } finally {
    bitmap.close();
  }
  throw new Error("The photo could not be made small enough for Sui to check it.");
}

async function suiMustAcceptPhoto(bytes: Uint8Array, digest: Uint8Array): Promise<void> {
  const network = getActiveNetwork();
  if (!contractConfigured(network)) {
    throw new Error(`Publish the ${network} contract and set its package and registry ids.`);
  }
  let vm: Awaited<ReturnType<typeof dryRun>>;
  try {
    vm = await dryRun(getSuiClient(), packageFor(network).packageId, bytes, digest);
  } catch (error) {
    if (error instanceof Error && error.message === "Failed to fetch") {
      throw new Error("Could not reach Sui to check the photo.");
    }
    throw error;
  }
  if (!vm.clean) {
    throw new Error("Sui rejected the photo because it still has camera metadata. It was not uploaded.");
  }
}

export async function uploadCleanSnapshot(
  file: Blob,
  payer: WalrusPayer,
): Promise<{ blobId: string; digest: Uint8Array; bytes: Uint8Array }> {
  const bytes = await photoBytesForMint(file);
  const digest = blake2b256(bytes);
  await suiMustAcceptPhoto(bytes, digest);
  const blobId = await uploadToWalrus(new Blob([Uint8Array.from(bytes)], { type: "image/jpeg" }), getActiveNetwork(), payer);
  return { blobId, digest, bytes };
}
