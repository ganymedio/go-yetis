"use client";

import { useCallback, useEffect, useState } from "react";
import { DEFAULT_DEMO, type DemoLocation } from "../lib/geo/demoLocations";
import type { Coordinates } from "../lib/geo/distance";

export type LocationMode = "gps" | "sim";

function prefersGps(): boolean {
  return window.matchMedia("(pointer: coarse)").matches;
}

export function usePlayerLocation() {
  const [mode, setMode] = useState<LocationMode>("sim");
  const [coords, setCoords] = useState<Coordinates>(DEFAULT_DEMO.coordinates);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [following, setFollowing] = useState(true);

  useEffect(() => {
    if (prefersGps()) setMode("gps");
  }, []);

  useEffect(() => {
    if (mode !== "gps") return;
    if (!("geolocation" in navigator)) {
      setGpsError("This browser has no GPS. Use the walk simulator.");
      setMode("sim");
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        setGpsError(null);
        setAccuracy(position.coords.accuracy);
        setCoords({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
        });
      },
      (error) => {
        setGpsError(error.message);
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 12000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [mode]);

  const walkBy = useCallback((dLat: number, dLon: number) => {
    setMode("sim");
    setCoords((current) => ({
      lat: Number((current.lat + dLat).toFixed(6)),
      lon: Number((current.lon + dLon).toFixed(6)),
    }));
  }, []);

  const jumpTo = useCallback((next: Coordinates) => {
    setMode("sim");
    setCoords(next);
    setFollowing(true);
  }, []);

  const placeAt = useCallback((place: DemoLocation) => {
    jumpTo(place.coordinates);
  }, [jumpTo]);

  return {
    mode,
    setMode,
    coords,
    accuracy,
    gpsError,
    following,
    setFollowing,
    walkBy,
    jumpTo,
    placeAt,
  };
}
