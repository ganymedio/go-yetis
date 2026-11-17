import { uploadToWalrus } from "./client";
import { jpegContainsExif } from "./jpeg";

/** Redraw the photo so camera EXIF, including GPS, is not uploaded. */
export async function stripExif(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not read the photo");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const clean = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.85);
  });
  if (!clean) throw new Error("Could not encode the photo");
  return clean;
}

export async function uploadCleanSnapshot(file: Blob): Promise<string> {
  const clean = await stripExif(file);
  const bytes = new Uint8Array(await clean.arrayBuffer());
  if (jpegContainsExif(bytes)) {
    throw new Error("The photo still has camera metadata, so it was not uploaded.");
  }
  return uploadToWalrus(new Blob([bytes], { type: "image/jpeg" }));
}
