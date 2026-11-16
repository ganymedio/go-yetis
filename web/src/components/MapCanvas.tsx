"use client";

import { useEffect, useRef } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { CATCH_RADIUS_METERS } from "../lib/zk/encode";
import { circleRing } from "../lib/geo/circle";
import type { Coordinates } from "../lib/geo/distance";
import type { YetiSpawn } from "../lib/spawns/types";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

interface MapCanvasProps {
  player: Coordinates;
  spawns: YetiSpawn[];
  selectedId: number | null;
  simulator: boolean;
  following: boolean;
  onWalkTo: (coords: Coordinates) => void;
  onSelect: (spawn: YetiSpawn) => void;
  onUserDrag: () => void;
}

export function MapCanvas({
  player,
  spawns,
  selectedId,
  simulator,
  following,
  onWalkTo,
  onSelect,
  onUserDrag,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const playerMarker = useRef<Marker | null>(null);
  const spawnMarkers = useRef<Marker[]>([]);
  const callbacks = useRef({ onWalkTo, onSelect, onUserDrag, simulator });
  callbacks.current = { onWalkTo, onSelect, onUserDrag, simulator };

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;
    let cancelled = false;

    void import("maplibre-gl").then((maplibregl) => {
      if (cancelled || !containerRef.current) return;
      const map = new maplibregl.Map({
        container,
        style: STYLE_URL,
        center: [player.lon, player.lat],
        zoom: 16.4,
        pitch: 40,
      });
      map.on("click", (event) => {
        if (!callbacks.current.simulator) return;
        const target = event.originalEvent.target as HTMLElement | null;
        if (target?.closest(".yeti-marker")) return;
        callbacks.current.onWalkTo({ lat: event.lngLat.lat, lon: event.lngLat.lng });
      });
      map.on("dragstart", () => callbacks.current.onUserDrag());
      map.on("load", () => {
        map.addSource("catch-radius", {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: { type: "Polygon", coordinates: [circleRing(player, CATCH_RADIUS_METERS)] },
          },
        });
        map.addLayer({
          id: "catch-radius-fill",
          type: "fill",
          source: "catch-radius",
          paint: { "fill-color": "#7ee7ff", "fill-opacity": 0.16 },
        });
        map.addLayer({
          id: "catch-radius-line",
          type: "line",
          source: "catch-radius",
          paint: { "line-color": "#7ee7ff", "line-width": 2 },
        });
      });
      mapRef.current = map;
    });

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // The map is created once. Later effects move it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource("catch-radius") as { setData?: (data: GeoJSON.Feature) => void } | undefined;
    source?.setData?.({
      type: "Feature",
      properties: {},
      geometry: { type: "Polygon", coordinates: [circleRing(player, CATCH_RADIUS_METERS)] },
    });
    if (following) map.easeTo({ center: [player.lon, player.lat], duration: 450 });

    void import("maplibre-gl").then((maplibregl) => {
      if (!playerMarker.current) {
        const element = document.createElement("div");
        element.className = "player-marker";
        element.textContent = "You";
        playerMarker.current = new maplibregl.Marker({ element, anchor: "center" })
          .setLngLat([player.lon, player.lat])
          .addTo(map);
      } else {
        playerMarker.current.setLngLat([player.lon, player.lat]);
      }
    });
  }, [player, following]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let cancelled = false;
    void import("maplibre-gl").then((maplibregl) => {
      if (cancelled) return;
      spawnMarkers.current.forEach((marker) => marker.remove());
      spawnMarkers.current = spawns.map((spawn) => {
        const element = document.createElement("button");
        element.type = "button";
        element.className = `yeti-marker rarity-${spawn.rarity.toLowerCase()}${
          spawn.id === selectedId ? " is-selected" : ""
        }`;
        element.textContent = spawn.rarity === "Legendary" ? "★" : "Y";
        element.setAttribute("aria-label", spawn.name);
        element.onclick = (event) => {
          event.stopPropagation();
          callbacks.current.onSelect(spawn);
        };
        return new maplibregl.Marker({ element, anchor: "bottom" })
          .setLngLat([spawn.lon, spawn.lat])
          .addTo(map);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [spawns, selectedId]);

  return <div ref={containerRef} className="map-canvas" />;
}
