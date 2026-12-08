"use client";

import { useEffect, useRef, useState } from "react";
import type { Coordinates } from "../lib/geo/distance";
import type { YetiSpawn } from "../lib/spawns/types";
import { generateProximityProof, type SuiProofPayload } from "../lib/zk/prover";

export type ProofStatus = "idle" | "preparing" | "ready" | "error";

export function usePreparedProof(
  player: Coordinates | null,
  spawn: YetiSpawn | null,
  inRange: boolean,
) {
  const [status, setStatus] = useState<ProofStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const cache = useRef<{ key: string; payload: SuiProofPayload } | null>(null);
  const inflight = useRef<{ key: string; promise: Promise<SuiProofPayload> } | null>(null);
  const playerRef = useRef(player);
  const spawnRef = useRef(spawn);
  playerRef.current = player;
  spawnRef.current = spawn;

  const key =
    player && spawn && inRange
      ? `${spawn.id}:${player.lat.toFixed(4)}:${player.lon.toFixed(4)}`
      : "";

  useEffect(() => {
    const playerNow = playerRef.current;
    const spawnNow = spawnRef.current;
    if (!key || !playerNow || !spawnNow) {
      setStatus("idle");
      setError(null);
      return;
    }
    if (cache.current?.key === key) {
      setStatus("ready");
      return;
    }
    let cancelled = false;
    setStatus("preparing");
    setError(null);
    const promise = generateProximityProof(playerNow, spawnNow);
    inflight.current = { key, promise };
    promise
      .then((payload) => {
        if (cancelled) return;
        cache.current = { key, payload };
        setStatus("ready");
      })
      .catch((err: unknown) => {
        if (inflight.current?.promise === promise) inflight.current = null;
        if (cancelled) return;
        setStatus("error");
        setError(err instanceof Error ? err.message : "Could not prepare the proof");
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  async function ensureProof(): Promise<SuiProofPayload> {
    if (!player || !spawn) throw new Error("Get closer to a Yeti first");
    const currentKey = `${spawn.id}:${player.lat.toFixed(4)}:${player.lon.toFixed(4)}`;
    if (cache.current?.key === currentKey) return cache.current.payload;
    if (inflight.current?.key === currentKey) {
      try {
        return await inflight.current.promise;
      } catch {
        if (inflight.current?.key === currentKey) inflight.current = null;
      }
    }
    setStatus("preparing");
    const payload = await generateProximityProof(player, spawn);
    cache.current = { key: currentKey, payload };
    setStatus("ready");
    return payload;
  }

  return { status, error, ensureProof };
}
