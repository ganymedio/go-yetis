"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { loadMysticArt } from "../lib/mystic/collection";
import {
  headingFromOrientation,
  pitchFromBeta,
  projectYeti,
  wrapDegrees,
} from "../lib/ar/project";
import { formatFeet, getDistanceMeters, type Coordinates } from "../lib/geo/distance";
import { TEST_YETI_AT_PLAYER } from "../lib/spawns/testMode";
import type { YetiSpawn } from "../lib/spawns/types";

type CameraFacing = "environment" | "user";

const COLOR_FILTERS = [
  { id: "off", label: "Off", css: "none" },
  { id: "warm", label: "Warm", css: "sepia(0.35) saturate(1.25) hue-rotate(-8deg)" },
  { id: "sepia", label: "Sepia", css: "sepia(0.85) saturate(0.8) contrast(0.95)" },
  { id: "cool", label: "Cool", css: "saturate(0.85) hue-rotate(18deg) brightness(1.03)" },
  { id: "fade", label: "Fade", css: "contrast(0.88) saturate(0.7) brightness(1.08)" },
  { id: "pop", label: "Pop", css: "contrast(1.18) saturate(1.25)" },
  { id: "mono", label: "Mono", css: "grayscale(1) contrast(1.05)" },
  { id: "bright", label: "Bright", css: "brightness(1.18) saturate(0.95)" },
] as const;

type ColorFilterId = (typeof COLOR_FILTERS)[number]["id"];

function colorFilterCss(id: ColorFilterId): string {
  return COLOR_FILTERS.find((filter) => filter.id === id)?.css ?? "none";
}

const BLENDS = [
  { id: "off", label: "Off" },
  { id: "soft", label: "Soft" },
  { id: "low", label: "Low" },
  { id: "grain", label: "Grain" },
] as const;

type BlendId = (typeof BLENDS)[number]["id"];

function sizedCanvas(slot: { current: HTMLCanvasElement | null }, size: number): HTMLCanvasElement {
  let canvas = slot.current;
  if (!canvas) {
    canvas = document.createElement("canvas");
    slot.current = canvas;
  }
  const pixels = Math.max(1, Math.round(size));
  if (canvas.width !== pixels || canvas.height !== pixels) {
    canvas.width = pixels;
    canvas.height = pixels;
  }
  return canvas;
}

function grainAmount(x: number, y: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return (value - Math.floor(value) - 0.5) * 42;
}

function addStableGrain(context: CanvasRenderingContext2D, width: number, height: number) {
  const image = context.getImageData(0, 0, width, height);
  const pixels = image.data;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      if (pixels[index + 3] < 8) continue;
      const amount = grainAmount(x, y);
      pixels[index] = Math.max(0, Math.min(255, pixels[index] + amount));
      pixels[index + 1] = Math.max(0, Math.min(255, pixels[index + 1] + amount));
      pixels[index + 2] = Math.max(0, Math.min(255, pixels[index + 2] + amount));
    }
  }
  context.putImageData(image, 0, 0);
}

function prepareYeti(
  art: CanvasImageSource,
  size: number,
  colorCss: string,
  blend: BlendId,
  fullSlot: { current: HTMLCanvasElement | null },
  smallSlot: { current: HTMLCanvasElement | null },
): HTMLCanvasElement {
  const reduced = blend === "low" || blend === "grain";
  const sourceSize = reduced ? Math.max(64, Math.round(size / 4)) : size;
  const source = sizedCanvas(reduced ? smallSlot : fullSlot, sourceSize);
  const sourceContext = source.getContext("2d");
  if (!sourceContext) return source;
  sourceContext.clearRect(0, 0, source.width, source.height);
  sourceContext.imageSmoothingEnabled = true;
  sourceContext.imageSmoothingQuality = "high";
  const blur =
    blend === "soft" ? `blur(${Math.max(1.5, size * 0.006)}px)` : reduced ? "blur(0.4px)" : "";
  const grade = blend === "off" ? "" : "contrast(0.9) saturate(0.88)";
  const filter = [colorCss === "none" ? "" : colorCss, grade, blur].filter(Boolean).join(" ");
  sourceContext.filter = filter || "none";
  sourceContext.drawImage(art, 0, 0, source.width, source.height);
  sourceContext.filter = "none";
  if (blend === "grain") addStableGrain(sourceContext, source.width, source.height);
  if (!reduced) return source;
  const full = sizedCanvas(fullSlot, size);
  const fullContext = full.getContext("2d");
  if (!fullContext) return source;
  fullContext.clearRect(0, 0, full.width, full.height);
  fullContext.imageSmoothingEnabled = true;
  fullContext.imageSmoothingQuality = "high";
  fullContext.drawImage(source, 0, 0, full.width, full.height);
  return full;
}

interface CameraGrabber {
  takePhoto?: () => Promise<Blob>;
  grabFrame?: () => Promise<ImageBitmap>;
}

type CameraGrabberCtor = new (track: MediaStreamTrack) => CameraGrabber;

interface ArCameraProps {
  player: Coordinates;
  spawn: YetiSpawn;
  onCapture: (photo: Blob) => void;
  onClose: () => void;
  onError: (message: string) => void;
}

export function ArCamera({ player, spawn, onCapture, onClose, onError }: ArCameraProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const headingRef = useRef<number | null>(null);
  const pitchRef = useRef<number | null>(null);
  const playerRef = useRef(player);
  const spawnRef = useRef(spawn);
  const [status, setStatus] = useState("Point the phone at the Yeti's spot.");
  const [canCapture, setCanCapture] = useState(false);
  const statusRef = useRef(status);
  const captureRef = useRef(false);
  const artRef = useRef<HTMLImageElement | null>(null);
  const errorRef = useRef(onError);
  const placeRef = useRef({ cx: 0, footY: 0, size: 0, rotation: 0, ready: false, custom: false });
  const pointersRef = useRef(new Map<number, { x: number; y: number; clientX: number; clientY: number }>());
  const pinchRef = useRef<
    | { kind: "yeti"; distance: number; size: number; angle: number }
    | {
        kind: "camera";
        distance: number;
        zoom: number;
        contentX: number;
        contentY: number;
      }
    | null
  >(null);
  const [cameraView, setCameraView] = useState({ zoom: 1, x: 0, y: 0 });
  const cameraViewRef = useRef(cameraView);
  cameraViewRef.current = cameraView;
  const [facing, setFacing] = useState<CameraFacing>("environment");
  const [yetiFilter, setYetiFilter] = useState<ColorFilterId>("off");
  const [photoFilter, setPhotoFilter] = useState<ColorFilterId>("off");
  const [blend, setBlend] = useState<BlendId>("off");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const yetiFilterRef = useRef(colorFilterCss("off"));
  const photoFilterRef = useRef(colorFilterCss("off"));
  const blendRef = useRef<BlendId>("off");
  const yetiFullRef = useRef<HTMLCanvasElement | null>(null);
  const yetiSmallRef = useRef<HTMLCanvasElement | null>(null);
  yetiFilterRef.current = colorFilterCss(yetiFilter);
  photoFilterRef.current = colorFilterCss(photoFilter);
  blendRef.current = blend;
  playerRef.current = player;
  spawnRef.current = spawn;
  errorRef.current = onError;

  useEffect(() => {
    let cancelled = false;
    artRef.current = null;
    placeRef.current = { cx: 0, footY: 0, size: 0, rotation: 0, ready: false, custom: false };
    void loadMysticArt(spawn.mysticNumber).then((art) => {
      if (cancelled) return;
      artRef.current = art.image;
      if (!art.official) {
        setStatus("The collection image cannot be copied into the photo, so the local Yeti is used.");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [spawn.mysticNumber]);

  useEffect(() => {
    let cancelled = false;
    let local: MediaStream | null = null;
    void (async () => {
      try {
        local = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
      } catch {
        if (!cancelled) errorRef.current("The camera permission is needed to see the Yeti at its spot.");
        return;
      }
      if (cancelled) {
        local.getTracks().forEach((track) => track.stop());
        return;
      }
      const video = videoRef.current;
      if (!video) {
        local.getTracks().forEach((track) => track.stop());
        return;
      }
      video.srcObject = local;
      video.muted = true;
      video.playsInline = true;
      void video.play().catch(() => setStatus("The camera did not start."));
    })();
    return () => {
      cancelled = true;
      local?.getTracks().forEach((track) => track.stop());
    };
  }, [facing]);

  useEffect(() => {
    const onOrientation = (event: DeviceOrientationEvent) => {
      const nextHeading = headingFromOrientation(event);
      const nextPitch = pitchFromBeta(event.beta);
      if (nextHeading != null) {
        const current = headingRef.current;
        headingRef.current =
          current == null ? nextHeading : (current + wrapDegrees(nextHeading - current) * 0.25 + 360) % 360;
      }
      if (nextPitch != null) {
        const current = pitchRef.current;
        pitchRef.current = current == null ? nextPitch : current + (nextPitch - current) * 0.25;
      }
    };
    window.addEventListener("deviceorientationabsolute", onOrientation as EventListener, true);
    window.addEventListener("deviceorientation", onOrientation, true);
    return () => {
      window.removeEventListener("deviceorientationabsolute", onOrientation as EventListener, true);
      window.removeEventListener("deviceorientation", onOrientation, true);
    };
  }, []);

  useEffect(() => {
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const viewBox = canvas?.parentElement?.getBoundingClientRect();
      if (!video || !canvas || !viewBox || video.readyState < 2) return;
      const width = viewBox.width;
      const height = viewBox.height;
      if (width < 2 || height < 2) return;
      const pixelRatio = window.devicePixelRatio || 1;
      const pixelWidth = Math.max(1, Math.round(width * pixelRatio));
      const pixelHeight = Math.max(1, Math.round(height * pixelRatio));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      const context = canvas.getContext("2d");
      if (!context) return;
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);

      const show = (nextStatus: string, nextCapture: boolean) => {
        if (statusRef.current !== nextStatus) {
          statusRef.current = nextStatus;
          setStatus(nextStatus);
        }
        if (captureRef.current !== nextCapture) {
          captureRef.current = nextCapture;
          setCanCapture(nextCapture);
        }
      };
      const place = placeRef.current;
      if (!place.ready) {
        place.cx = width / 2;
        place.footY = height * 0.72;
        place.size = height * 0.45;
        place.ready = true;
      }
      if (!place.custom && !TEST_YETI_AT_PLAYER) {
        const heading = headingRef.current;
        const pitch = pitchRef.current;
        if (heading == null || pitch == null) {
          show(
            "Waiting for the compass. The Yeti stays at its spot, so the phone has to report which way you are facing.",
            false,
          );
          return;
        }
        const placed = projectYeti({
          player: playerRef.current,
          spawn: spawnRef.current,
          headingDeg: heading,
          pitchDeg: pitch,
          viewWidth: width,
          viewHeight: height,
        });
        if (!placed.visible) {
          show("The Yeti is not in view. Turn toward its spot on the map.", false);
          return;
        }
        place.cx = placed.centerX;
        place.footY = placed.footY;
        place.size = placed.footY - placed.headY;
      }
      const art = artRef.current;
      if (!art) {
        show("Loading this Yeti's picture…", false);
        return;
      }
      const centerY = place.footY - place.size / 2;
      const radius = (place.size * 4) / 72;
      const prepared =
        blendRef.current === "off"
          ? null
          : prepareYeti(
              art,
              place.size * pixelRatio,
              yetiFilterRef.current,
              blendRef.current,
              yetiFullRef,
              yetiSmallRef,
            );
      context.save();
      context.translate(place.cx, centerY);
      context.rotate(place.rotation);
      context.filter = prepared ? "none" : yetiFilterRef.current;
      context.beginPath();
      context.roundRect(-place.size / 2, -place.size / 2, place.size, place.size, radius);
      context.clip();
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(prepared ?? art, -place.size / 2, -place.size / 2, place.size, place.size);
      context.restore();
      show(
        `${spawnRef.current.name} · ${formatFeet(getDistanceMeters(playerRef.current, spawnRef.current))}`,
        true,
      );
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  function canvasPoint(event: ReactPointerEvent<HTMLDivElement>): { x: number; y: number } | null {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  function pointOnYeti(x: number, y: number): boolean {
    const place = placeRef.current;
    const centerY = place.footY - place.size / 2;
    const dx = x - place.cx;
    const dy = y - centerY;
    const cos = Math.cos(-place.rotation);
    const sin = Math.sin(-place.rotation);
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;
    const half = place.size / 2;
    return localX >= -half && localX <= half && localY >= -half && localY <= half;
  }

  function fingerAngle(a: { x: number; y: number }, b: { x: number; y: number }): number {
    return Math.atan2(b.y - a.y, b.x - a.x);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const point = canvasPoint(event);
    if (!point) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, {
      ...point,
      clientX: event.clientX,
      clientY: event.clientY,
    });
    if (pointersRef.current.size !== 2) return;
    const [a, b] = [...pointersRef.current.values()];
    const onYeti = pointOnYeti(a.x, a.y) || pointOnYeti(b.x, b.y);
    if (onYeti) {
      placeRef.current.custom = true;
      pinchRef.current = {
        kind: "yeti",
        distance: Math.hypot(a.x - b.x, a.y - b.y),
        size: placeRef.current.size,
        angle: fingerAngle(a, b),
      };
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const midX = (a.clientX + b.clientX) / 2 - rect.left - rect.width / 2;
    const midY = (a.clientY + b.clientY) / 2 - rect.top - rect.height / 2;
    const view = cameraViewRef.current;
    pinchRef.current = {
      kind: "camera",
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      zoom: view.zoom,
      contentX: (midX - view.x) / view.zoom,
      contentY: (midY - view.y) / view.zoom,
    };
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const point = canvasPoint(event);
    const previous = pointersRef.current.get(event.pointerId);
    if (!point || !previous) return;
    const next = { ...point, clientX: event.clientX, clientY: event.clientY };
    pointersRef.current.set(event.pointerId, next);
    const place = placeRef.current;
    const canvas = canvasRef.current;
    if (pointersRef.current.size === 1) {
      place.custom = true;
      place.cx += next.x - previous.x;
      place.footY += next.y - previous.y;
      return;
    }
    const pinch = pinchRef.current;
    if (!pinch || pinch.distance <= 0 || !canvas) return;
    const [a, b] = [...pointersRef.current.values()];
    if (pinch.kind === "yeti") {
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const angle = fingerAngle(a, b);
      let turn = angle - pinch.angle;
      if (turn > Math.PI) turn -= Math.PI * 2;
      if (turn < -Math.PI) turn += Math.PI * 2;
      place.rotation += turn;
      pinch.angle = angle;
      place.size = Math.min(canvas.clientHeight * 1.6, Math.max(80, pinch.size * (distance / pinch.distance)));
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const midX = (a.clientX + b.clientX) / 2 - rect.left - rect.width / 2;
    const midY = (a.clientY + b.clientY) / 2 - rect.top - rect.height / 2;
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const zoom = Math.min(4, Math.max(1, pinch.zoom * (distance / pinch.distance)));
    const maxX = ((zoom - 1) * rect.width) / 2;
    const maxY = ((zoom - 1) * rect.height) / 2;
    const view = {
      zoom,
      x: Math.min(maxX, Math.max(-maxX, midX - pinch.contentX * zoom)),
      y: Math.min(maxY, Math.max(-maxY, midY - pinch.contentY * zoom)),
    };
    cameraViewRef.current = view;
    setCameraView(view);
  }

  function onPointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
  }

  async function cameraFrame(track: MediaStreamTrack, video: HTMLVideoElement): Promise<ImageBitmap | null> {
    const grabberCtor = (window as unknown as { ImageCapture?: CameraGrabberCtor }).ImageCapture;
    if (grabberCtor) {
      const grabber = new grabberCtor(track);
      try {
        if (grabber.takePhoto) {
          const blob = await grabber.takePhoto();
          return await createImageBitmap(blob);
        }
      } catch {
        // The still camera can be busy while the preview is running.
      }
      try {
        if (grabber.grabFrame) return await grabber.grabFrame();
      } catch {
        // Fall through to the video frame.
      }
    }
    try {
      return await createImageBitmap(video);
    } catch {
      return null;
    }
  }

  async function capture() {
    const video = videoRef.current;
    const overlay = canvasRef.current;
    const track = (video?.srcObject as MediaStream | null)?.getVideoTracks()[0];
    if (!video || !overlay || !track || !canCapture || video.readyState < 2) {
      setStatus("The camera has not produced a picture yet.");
      return;
    }
    const frame = await cameraFrame(track, video);
    if (!frame || frame.width === 0 || frame.height === 0) {
      setStatus("The camera has not produced a picture yet.");
      return;
    }
    const pixelRatio = window.devicePixelRatio || 1;
    const width = overlay.width / pixelRatio;
    const height = overlay.height / pixelRatio;
    if (width < 2 || height < 2) {
      frame.close();
      setStatus("The camera has not produced a picture yet.");
      return;
    }
    const photo = document.createElement("canvas");
    photo.width = overlay.width;
    photo.height = overlay.height;
    const context = photo.getContext("2d");
    if (!context) {
      frame.close();
      return;
    }
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    const view = cameraViewRef.current;
    const frameScale = Math.max(width / frame.width, height / frame.height);
    const frameWidth = frame.width * frameScale;
    const frameHeight = frame.height * frameScale;
    context.save();
    context.translate(width / 2 + view.x, height / 2 + view.y);
    context.scale(view.zoom, view.zoom);
    context.translate(-width / 2, -height / 2);
    context.filter = photoFilterRef.current;
    context.drawImage(frame, (width - frameWidth) / 2, (height - frameHeight) / 2, frameWidth, frameHeight);
    context.restore();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.drawImage(overlay, 0, 0);
    context.filter = "none";
    frame.close();
    photo.toBlob((blob) => {
      if (blob) onCapture(blob);
    }, "image/jpeg", 0.85);
  }

  return (
    <section className="ar-camera" aria-label="Camera view of the Yeti">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        style={{
          filter: photoFilterRef.current,
          transform: `translate(${cameraView.x}px, ${cameraView.y}px) scale(${cameraView.zoom})`,
          transformOrigin: "center center",
        }}
      />
      <canvas ref={canvasRef} style={{ filter: photoFilterRef.current }} />
      <div
        className="ar-gesture"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      />
      <div className="ar-bar">
        <button
          type="button"
          className="ar-filter-toggle"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((open) => !open)}
        >
          {filtersOpen ? "Hide filters" : "Filters"}
        </button>
        {filtersOpen ? (
          <>
            <FilterRow label="Yeti" items={COLOR_FILTERS} selected={yetiFilter} onSelect={setYetiFilter} />
            <FilterRow label="Photo" items={COLOR_FILTERS} selected={photoFilter} onSelect={setPhotoFilter} />
            <FilterRow label="Texture" items={BLENDS} selected={blend} onSelect={setBlend} />
          </>
        ) : null}
        <div className="ar-actions">
          <button type="button" className="chip" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="chip"
            onClick={() => setFacing((current) => (current === "environment" ? "user" : "environment"))}
          >
            {facing === "environment" ? "Selfie" : "Rear camera"}
          </button>
        </div>
        <p>{status}</p>
        <button type="button" className="catch" onClick={capture} disabled={!canCapture}>
          Take photo
        </button>
      </div>
    </section>
  );
}

function FilterRow<T extends string>({
  label,
  items,
  selected,
  onSelect,
}: {
  label: string;
  items: readonly { id: T; label: string; css?: string }[];
  selected: T;
  onSelect: (id: T) => void;
}) {
  return (
    <div className="ar-filters">
      <span>{label}</span>
      <div className="ar-filter-row">
        {items.map((filter) => (
          <button
            key={filter.id}
            type="button"
            className={filter.id === selected ? "ar-filter is-on" : "ar-filter"}
            aria-pressed={filter.id === selected}
            onClick={() => onSelect(filter.id)}
          >
            <span style={{ filter: filter.css ?? "none" }}>{filter.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
