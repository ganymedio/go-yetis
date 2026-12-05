import { blake2b256, dryRun, jpegContainsExif, MAX_PHOTO_BYTES } from "exifaway";
import { getSuiClient } from "../sui/client";
import { contractConfigured, suiConfig } from "../sui/config";
import { uploadToWalrus } from "./client";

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
    let maxDim = 1024;
    let quality = 0.85;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const bytes = await encodeJpeg(bitmap, maxDim, quality);
      if (bytes.length <= MAX_PHOTO_BYTES && !jpegContainsExif(bytes)) return bytes;
      quality = Math.round((quality - 0.1) * 100) / 100;
      if (quality < 0.45) {
        quality = 0.7;
        maxDim = Math.max(320, Math.round(maxDim * 0.75));
      }
    }
  } finally {
    bitmap.close();
  }
  throw new Error("The photo could not be made small enough for Sui to check it.");
}

async function suiMustAcceptPhoto(bytes: Uint8Array, digest: Uint8Array): Promise<void> {
  if (!contractConfigured()) {
    throw new Error("Set NEXT_PUBLIC_PACKAGE_ID and NEXT_PUBLIC_REGISTRY_ID after publishing the contract.");
  }
  const vm = await dryRun(getSuiClient(), suiConfig.packageId, bytes, digest);
  if (!vm.clean) {
    throw new Error("Sui rejected the photo because it still has camera metadata. It was not uploaded.");
  }
}

export async function uploadCleanSnapshot(file: Blob): Promise<{ blobId: string; digest: Uint8Array; bytes: Uint8Array }> {
  const bytes = await photoBytesForMint(file);
  const digest = blake2b256(bytes);
  await suiMustAcceptPhoto(bytes, digest);
  const blobId = await uploadToWalrus(new Blob([Uint8Array.from(bytes)], { type: "image/jpeg" }));
  return { blobId, digest, bytes };
}
