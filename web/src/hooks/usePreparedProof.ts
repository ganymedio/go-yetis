"use client";

import { useEffect, useState } from "react";
import type { Coordinates } from "../lib/geo/distance";
import type { YetiSpawn } from "../lib/spawns/types";
import { preloadProver } from "../lib/zk/prover";

export type ProofStatus = "idle" | "preparing" | "ready" | "error";

export function usePreparedProof(
  player: Coordinates | null,
  spawn: YetiSpawn | null,
  inRange: boolean,
) {
  const [status, setStatus] = useState<ProofStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const key = player && spawn && inRange ? String(spawn.id) : "";

  useEffect(() => {
    if (!key) {
      setStatus("idle");
      setError(null);
      return;
    }
    setStatus("preparing");
    setError(null);
    preloadProver();
    setStatus("ready");
  }, [key]);

  return { status, error };
}
