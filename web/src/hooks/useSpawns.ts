"use client";

import { useEffect, useState } from "react";
import type { Coordinates } from "../lib/geo/distance";
import { getHourlyPublicYetis, hourBucket } from "../lib/spawns/publicSpawner";
import type { YetiSpawn } from "../lib/spawns/types";

export function useSpawns(player: Coordinates) {
  const [spawns, setSpawns] = useState<YetiSpawn[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const tile = `${player.lat.toFixed(2)}:${player.lon.toFixed(2)}:${hourBucket()}`;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getHourlyPublicYetis(player)
      .then((next) => {
        if (!cancelled) {
          setSpawns(next);
          setError(null);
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

  return { spawns, loading, error };
}
