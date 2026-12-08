"use client";

import { useEffect, useState } from "react";
import type { Coordinates } from "../lib/geo/distance";
import { loadMysticYetis } from "../lib/mystic/collection";
import { getHourlyPublicYetis, hourBucket, spawnAtPlayer } from "../lib/spawns/publicSpawner";
import { TEST_YETI_AT_PLAYER } from "../lib/spawns/testMode";
import type { ParkArea, YetiSpawn } from "../lib/spawns/types";

export function useSpawns(player: Coordinates | null) {
  const [spawns, setSpawns] = useState<YetiSpawn[]>([]);
  const [parks, setParks] = useState<ParkArea[]>([]);
  const [loading, setLoading] = useState(player !== null);
  const [error, setError] = useState<string | null>(null);
  const tile = player ? `${player.lat.toFixed(2)}:${player.lon.toFixed(2)}:${hourBucket()}` : "";

  useEffect(() => {
    if (!player) {
      setSpawns([]);
      setParks([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    if (TEST_YETI_AT_PLAYER) {
      const next = [spawnAtPlayer(player)];
      setSpawns(next);
      setParks([]);
      setLoading(false);
      void loadMysticYetis(next.map((spawn) => spawn.mysticNumber))
        .then((records) => {
          if (cancelled) return;
          setSpawns((current) =>
            next.map((spawn) => {
              const live = current.find((item) => item.id === spawn.id);
              const placed = live ?? spawn;
              const record = records.get(spawn.mysticNumber);
              if (!record) return { ...spawn, lat: placed.lat, lon: placed.lon };
              return {
                ...spawn,
                lat: placed.lat,
                lon: placed.lon,
                name: record.name,
                character: record.character,
                rarity: record.rarity,
                imageUrl: record.imageUrl,
                mysticObjectId: record.objectId,
                detailsLoaded: true,
              };
            }),
          );
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the Mystic Yetis");
        });
      return () => {
        cancelled = true;
      };
    }
    getHourlyPublicYetis(player)
      .then(async ({ spawns: next, parks: nextParks }) => {
        if (cancelled) return;
        setSpawns(next);
        setParks(nextParks);
        setLoading(false);
        try {
          const records = await loadMysticYetis(next.map((spawn) => spawn.mysticNumber));
          if (cancelled) return;
          setSpawns(
            next.map((spawn) => {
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
            }),
          );
        } catch (err: unknown) {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : "Could not load the Mystic Yetis");
          }
        }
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

  // The tile above only changes about every kilometer. In test mode the Yeti
  // has to sit on the latest GPS fix, or a small drift puts it outside the catch.
  useEffect(() => {
    if (!TEST_YETI_AT_PLAYER || !player) return;
    setSpawns((current) => {
      if (current.length !== 1) return current;
      const spawn = current[0];
      if (spawn.lat === player.lat && spawn.lon === player.lon) return current;
      return [{ ...spawn, lat: player.lat, lon: player.lon }];
    });
  }, [player]);

  return { spawns, parks, loading, error };
}
