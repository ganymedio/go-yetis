import { contractConfigured, suiConfig } from "./config";
import { getSuiClient } from "./client";

export interface OwnedYeti {
  objectId: string;
  name: string;
  rarity: string;
  walrusBlobId: string;
  spawnId: string;
  level: number;
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function loadOwnedYetis(address: string): Promise<OwnedYeti[]> {
  if (!contractConfigured()) return [];
  const page = await getSuiClient().getOwnedObjects({
    owner: address,
    filter: { StructType: `${suiConfig.packageId}::go_yetis::CapturedYeti` },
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
        walrusBlobId: readString(fields.walrus_blob_id),
        spawnId: readString(fields.spawn_id),
        level: Number(fields.level ?? 1),
      },
    ];
  });
}
