"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { mysticArtSrc } from "../lib/mystic/collection";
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
  const placeRef = useRef({ cx: 0, footY: 0, size: 0, ready: false, custom: false });
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ distance: number; size: number } | null>(null);
  const [facing, setFacing] = useState<CameraFacing>("environment");
  playerRef.current = player;
  spawnRef.current = spawn;
  errorRef.current = onError;

  useEffect(() => {
    artRef.current = null;
    placeRef.current = { cx: 0, footY: 0, size: 0, ready: false, custom: false };
    const image = new Image();
    image.onload = () => {
      artRef.current = image;
    };
    image.src = mysticArtSrc(spawn.mysticNumber);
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
      if (!video || !canvas || video.readyState < 2) return;
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (width === 0 || height === 0) return;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const context = canvas.getContext("2d");
      if (!context) return;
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
      const left = place.cx - place.size / 2;
      const top = place.footY - place.size;
      const radius = (place.size * 4) / 72;
      context.save();
      context.beginPath();
      context.roundRect(left, top, place.size, place.size, radius);
      context.clip();
      context.drawImage(art, left, top, place.size, place.size);
      context.restore();
      show(
        TEST_YETI_AT_PLAYER
          ? `${spawnRef.current.name} · drag and pinch`
          : `${spawnRef.current.name} · ${formatFeet(getDistanceMeters(playerRef.current, spawnRef.current))}`,
        true,
      );
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  function canvasPoint(event: ReactPointerEvent<HTMLDivElement>): { x: number; y: number } | null {
    const canvas = canvasRef.current;
    if (!canvas?.width || !canvas.height) return null;
    const rect = event.currentTarget.getBoundingClientRect();
    const scale = Math.max(rect.width / canvas.width, rect.height / canvas.height);
    const offsetX = (canvas.width * scale - rect.width) / 2;
    const offsetY = (canvas.height * scale - rect.height) / 2;
    return {
      x: (event.clientX - rect.left + offsetX) / scale,
      y: (event.clientY - rect.top + offsetY) / scale,
    };
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const point = canvasPoint(event);
    if (!point) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, point);
    placeRef.current.custom = true;
    if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()];
      pinchRef.current = {
        distance: Math.hypot(a.x - b.x, a.y - b.y),
        size: placeRef.current.size,
      };
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const point = canvasPoint(event);
    const previous = pointersRef.current.get(event.pointerId);
    if (!point || !previous) return;
    pointersRef.current.set(event.pointerId, point);
    const place = placeRef.current;
    const canvas = canvasRef.current;
    if (pointersRef.current.size === 1) {
      place.cx += point.x - previous.x;
      place.footY += point.y - previous.y;
      return;
    }
    const pinch = pinchRef.current;
    if (!pinch || pinch.distance <= 0 || !canvas) return;
    const [a, b] = [...pointersRef.current.values()];
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    place.size = Math.min(canvas.height * 1.6, Math.max(80, pinch.size * (distance / pinch.distance)));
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
    const photo = document.createElement("canvas");
    photo.width = frame.width;
    photo.height = frame.height;
    const context = photo.getContext("2d");
    if (!context) {
      frame.close();
      return;
    }
    context.drawImage(frame, 0, 0);
    context.drawImage(overlay, 0, 0, photo.width, photo.height);
    frame.close();
    photo.toBlob((blob) => {
      if (blob) onCapture(blob);
    }, "image/jpeg", 0.85);
  }

  return (
    <section className="ar-camera" aria-label="Camera view of the Yeti">
      <video ref={videoRef} autoPlay playsInline muted />
      <canvas ref={canvasRef} />
      <div
        className="ar-gesture"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      />
      <div className="ar-bar">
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
