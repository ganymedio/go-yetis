"use client";

import { useEffect, useRef, useState } from "react";
import { drawYeti, drawYetiImage } from "../lib/ar/drawYeti";
import { mysticImageSrc } from "../lib/mystic/collection";
import {
  headingFromOrientation,
  pitchFromBeta,
  projectYeti,
  wrapDegrees,
} from "../lib/ar/project";
import { formatFeet, type Coordinates } from "../lib/geo/distance";
import type { YetiSpawn } from "../lib/spawns/types";

interface ArCameraProps {
  stream: MediaStream;
  player: Coordinates;
  spawn: YetiSpawn;
  onCapture: (photo: Blob) => void;
  onClose: () => void;
}

export function ArCamera({ stream, player, spawn, onCapture, onClose }: ArCameraProps) {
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
  playerRef.current = player;
  spawnRef.current = spawn;

  useEffect(() => {
    const url = spawn.imageUrl ? mysticImageSrc(spawn.imageUrl) : "";
    artRef.current = null;
    if (!url) return;
    const image = new Image();
    image.onload = () => {
      artRef.current = image;
    };
    image.src = url;
  }, [spawn.imageUrl]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    void video.play().catch(() => setStatus("The camera did not start."));
    return () => {
      stream.getTracks().forEach((track) => track.stop());
    };
  }, [stream]);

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
      context.drawImage(video, 0, 0, width, height);

      const heading = headingRef.current;
      const pitch = pitchRef.current;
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
      const yetiHeight = placed.footY - placed.headY;
      const art = artRef.current;
      if (art) drawYetiImage(context, art, placed.centerX, placed.footY, yetiHeight);
      else drawYeti(context, placed.centerX, placed.footY, yetiHeight, spawnRef.current.rarity);
      show(`${spawnRef.current.name} · ${formatFeet(placed.distanceM)}`, true);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  function capture() {
    const canvas = canvasRef.current;
    if (!canvas || !canCapture) return;
    canvas.toBlob((blob) => {
      if (blob) onCapture(blob);
    }, "image/jpeg", 0.85);
  }

  return (
    <section className="ar-camera" aria-label="Camera view of the Yeti">
      <video ref={videoRef} playsInline muted />
      <canvas ref={canvasRef} />
      <div className="ar-bar">
        <button type="button" className="chip" onClick={onClose}>
          Close
        </button>
        <p>{status}</p>
        <button type="button" className="catch" onClick={capture} disabled={!canCapture}>
          Take photo
        </button>
      </div>
    </section>
  );
}
