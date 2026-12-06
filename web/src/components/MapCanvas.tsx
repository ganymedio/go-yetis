"use client";

import { useEffect, useRef } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { CATCH_RADIUS_METERS } from "../lib/zk/encode";
import { circleRing } from "../lib/geo/circle";
import type { Coordinates } from "../lib/geo/distance";
import type { ParkArea, YetiSpawn } from "../lib/spawns/types";
import { yetiMarkerMarkup } from "./YetiArt";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

interface MapCanvasProps {
  player: Coordinates;
  showPlayer?: boolean;
  spawns: YetiSpawn[];
  parks?: ParkArea[];
  selectedId: number | null;
  following: boolean;
  onSelect: (spawn: YetiSpawn) => void;
  onUserDrag: () => void;
}

export function MapCanvas({
  player,
  showPlayer = true,
  spawns,
  parks = [],
  selectedId,
  following,
  onSelect,
  onUserDrag,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const paintRing = useRef<(() => void) | null>(null);
  const parksRef = useRef(parks);
  const playerRef = useRef(player);
  const spawnMarkers = useRef<Marker[]>([]);
  const spawnsRef = useRef(spawns);
  const selectedIdRef = useRef(selectedId);
  const placeSpawns = useRef<((maplibregl: typeof import("maplibre-gl")) => void) | null>(null);
  const callbacks = useRef({ onSelect, onUserDrag });
  callbacks.current = { onSelect, onUserDrag };
  playerRef.current = player;
  parksRef.current = parks;
  spawnsRef.current = spawns;
  selectedIdRef.current = selectedId;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;
    let cancelled = false;

    const start = () => {
      if (cancelled || !containerRef.current || mapRef.current) return;
      if (containerRef.current.clientHeight < 2) {
        requestAnimationFrame(start);
        return;
      }
      void import("maplibre-gl").then((maplibregl) => {
        if (cancelled || !containerRef.current || mapRef.current) return;
        const map = new maplibregl.Map({
          container: containerRef.current,
          style: STYLE_URL,
          center: [player.lon, player.lat],
          zoom: 16.4,
          pitch: 40,
          attributionControl: false,
        });
        const resize = () => map.resize();
        map.on("load", resize);
        requestAnimationFrame(resize);
        map.on("dragstart", () => callbacks.current.onUserDrag());
        const observer = new ResizeObserver(resize);
        observer.observe(containerRef.current);
        map.once("remove", () => observer.disconnect());
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "catch-ring");
        svg.setAttribute("aria-hidden", "true");
        const parkGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
        svg.appendChild(parkGroup);
        const polygon = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
        svg.appendChild(polygon);
        containerRef.current.appendChild(svg);
        const paint = () => {
          const { width, height } = map.getContainer().getBoundingClientRect();
          if (width < 2 || height < 2) return;
          svg.setAttribute("width", String(width));
          svg.setAttribute("height", String(height));
          const project = (lon: number, lat: number) => {
            const point = map.project([lon, lat]);
            return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
          };
          const parks = parksRef.current;
          while (parkGroup.childElementCount > parks.length) parkGroup.lastChild?.remove();
          parks.forEach((park, index) => {
            let path = parkGroup.children[index] as SVGPathElement | undefined;
            if (!path) {
              path = document.createElementNS("http://www.w3.org/2000/svg", "path");
              path.setAttribute("class", "park-fill");
              path.setAttribute("fill-rule", "evenodd");
              parkGroup.appendChild(path);
            }
            const outline = park.rings
              .map((ring) => {
                const drawn = ring.map(([lon, lat], pointIndex) => {
                  const command = pointIndex === 0 ? "M" : "L";
                  return `${command}${project(lon, lat)}`;
                });
                return `${drawn.join(" ")} Z`;
              })
              .join(" ");
            path.setAttribute("d", outline);
          });
          const points = circleRing(playerRef.current, CATCH_RADIUS_METERS)
            .map(([lon, lat]) => project(lon, lat))
            .join(" ");
          polygon.setAttribute("points", points);
        };
        map.on("render", paint);
        map.on("load", paint);
        paintRing.current = paint;
        mapRef.current = map;
        const drawSpawns = (maplibregl: typeof import("maplibre-gl")) => {
          spawnMarkers.current.forEach((marker) => marker.remove());
          spawnMarkers.current = spawnsRef.current.map((spawn) => {
            const element = document.createElement("button");
            element.type = "button";
            element.className = `yeti-marker rarity-${spawn.rarity.toLowerCase()}${
              spawn.id === selectedIdRef.current ? " is-selected" : ""
            }`;
            const ids = spawnsRef.current.map((item) => item.id);
            element.innerHTML = yetiMarkerMarkup(spawn.id, ids);
            element.setAttribute("aria-label", spawn.name);
            element.onclick = (event) => {
              event.stopPropagation();
              callbacks.current.onSelect(spawn);
            };
            const marker = new maplibregl.Marker({ element, anchor: "bottom" }).setLngLat([
              spawn.lon,
              spawn.lat,
            ]);
            marker.addTo(map);
            element.style.zIndex = "5";
            return marker;
          });
        };
        placeSpawns.current = drawSpawns;
        drawSpawns(maplibregl);
      });
    };
    start();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      paintRing.current = null;
      placeSpawns.current = null;
    };
    // The map is created once. Later effects move it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (showPlayer && following) map.easeTo({ center: [player.lon, player.lat], duration: 450 });
    paintRing.current?.();
  }, [player, following, showPlayer, parks]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !placeSpawns.current) return;
    void import("maplibre-gl").then((maplibregl) => {
      if (mapRef.current !== map) return;
      placeSpawns.current?.(maplibregl);
    });
  }, [spawns, selectedId]);

  return <div ref={containerRef} className="map-canvas" />;
}
