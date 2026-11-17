"use client";

import { useEffect, useState } from "react";
import type { Coordinates } from "../lib/geo/distance";
import { loadMysticYetis } from "../lib/mystic/collection";
import { getHourlyPublicYetis, hourBucket } from "../lib/spawns/publicSpawner";
import type { YetiSpawn } from "../lib/spawns/types";

export function useSpawns(player: Coordinates | null) {
  const [spawns, setSpawns] = useState<YetiSpawn[]>([]);
  const [loading, setLoading] = useState(player !== null);
  const [error, setError] = useState<string | null>(null);
  const tile = player ? `${player.lat.toFixed(2)}:${player.lon.toFixed(2)}:${hourBucket()}` : "";

  useEffect(() => {
    if (!player) {
      setSpawns([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getHourlyPublicYetis(player)
      .then(async (next) => {
        let detailed = next;
        try {
          const records = await loadMysticYetis(next.map((spawn) => spawn.mysticNumber));
          detailed = next.map((spawn) => {
            const record = records.get(spawn.mysticNumber);
            if (!record) return spawn;
            return {
              ...spawn,
              name: record.name,
              character: record.character,
              rarity: record.rarity,
              imageUrl: record.imageUrl,
              mysticObjectId: record.objectId,
              detailsLoaded: true,
            };
          });
        } catch (err: unknown) {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : "Could not load the Mystic Yetis");
          }
        }
        if (!cancelled) setSpawns(detailed);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load spawns");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tile]);

  return { spawns, loading, error };
}
