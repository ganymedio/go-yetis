import { getActiveNetwork } from "./activeNetwork";
import { contractConfigured, packageFor } from "./config";
import { getSuiClient } from "./client";

export interface OwnedPhoto {
  objectId: string;
  name: string;
  rarity: string;
  character: string;
  walrusBlobId: string;
  mysticNumber: string;
  mysticObjectId: string;
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function loadOwnedPhotos(address: string): Promise<OwnedPhoto[]> {
  const network = getActiveNetwork();
  if (!contractConfigured(network)) return [];
  const ids = packageFor(network);
  const page = await getSuiClient().getOwnedObjects({
    owner: address,
    filter: { StructType: `${ids.packageId}::go_yetis::YetiPhoto` },
    options: { showContent: true },
  });

  return page.data.flatMap((item) => {
    const content = item.data?.content;
    if (!content || content.dataType !== "moveObject") return [];
    const fields = content.fields as Record<string, unknown>;
    return [
      {
        objectId: item.data?.objectId ?? "",
        name: readString(fields.name),
        rarity: readString(fields.rarity),
        character: readString(fields.character),
        walrusBlobId: readString(fields.walrus_blob_id),
        mysticNumber: readString(fields.mystic_number),
        mysticObjectId: readString(fields.mystic_object),
      },
    ];
  });
}
