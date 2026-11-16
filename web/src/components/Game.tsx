"use client";

import { useConnectWallet, useDisconnectWallet, useWallets } from "@mysten/dapp-kit";
import { useEffect, useMemo, useState } from "react";
import { CollectionDrawer } from "./CollectionDrawer";
import { ArCamera } from "./ArCamera";
import { MapCanvas } from "./MapCanvas";
import { SpawnSheet } from "./SpawnSheet";
import { usePlayerLocation } from "../hooks/usePlayerLocation";
import { usePreparedProof } from "../hooks/usePreparedProof";
import { useSpawns } from "../hooks/useSpawns";
import { useWakeLock } from "../hooks/useWakeLock";
import { DEMO_LOCATIONS } from "../lib/geo/demoLocations";
import { getDistanceMeters } from "../lib/geo/distance";
import { loadOwnedYetis, type OwnedYeti } from "../lib/sui/collection";
import { contractConfigured, shortAddress } from "../lib/sui/config";
import { useGameSession } from "../lib/sui/session";
import { buildCatchTransaction } from "../lib/sui/transactions";
import { uploadCleanSnapshot } from "../lib/walrus/snapshot";
import { CATCH_RADIUS_METERS } from "../lib/zk/encode";
import { preloadProver } from "../lib/zk/prover";
import type { YetiSpawn } from "../lib/spawns/types";

type CatchState = "idle" | "photo" | "minting" | "caught";

export function Game() {
  const location = usePlayerLocation();
  const { spawns, loading } = useSpawns(location.coords);
  const session = useGameSession();
  const wallets = useWallets();
  const { mutate: connect } = useConnectWallet();
  const { mutate: disconnect } = useDisconnectWallet();

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [caughtIds, setCaughtIds] = useState<number[]>([]);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [catchState, setCatchState] = useState<CatchState>("idle");
  const [catchError, setCatchError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [txDigest, setTxDigest] = useState<string | null>(null);
  const [walletOpen, setWalletOpen] = useState(false);
  const [collectionOpen, setCollectionOpen] = useState(false);
  const [owned, setOwned] = useState<OwnedYeti[]>([]);
  const [ownedLoading, setOwnedLoading] = useState(false);
  const [guestBusy, setGuestBusy] = useState(false);

  useWakeLock(true);

  useEffect(() => {
    preloadProver();
  }, []);

  useEffect(() => {
    if (location.mode !== "sim") return;
    const onKey = (event: KeyboardEvent) => {
      const step = 0.00011;
      if (event.key === "ArrowUp") location.walkBy(step, 0);
      if (event.key === "ArrowDown") location.walkBy(-step, 0);
      if (event.key === "ArrowLeft") location.walkBy(0, -step);
      if (event.key === "ArrowRight") location.walkBy(0, step);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [location]);

  const nearby = useMemo(
    () =>
      spawns
        .filter((spawn) => !caughtIds.includes(spawn.id))
        .map((spawn) => ({
          ...spawn,
          distance: getDistanceMeters(location.coords, spawn),
        }))
        .sort((a, b) => a.distance - b.distance),
    [caughtIds, location.coords, spawns],
  );
  const selected = nearby.find((spawn) => spawn.id === selectedId) ?? null;
  const inRange = selected !== null && selected.distance <= CATCH_RADIUS_METERS;
  const proof = usePreparedProof(location.coords, selected, inRange);

  useEffect(() => {
    if (!collectionOpen || !session.address) return;
    let cancelled = false;
    setOwnedLoading(true);
    loadOwnedYetis(session.address)
      .then((yetis) => {
        if (!cancelled) setOwned(yetis);
      })
      .finally(() => {
        if (!cancelled) setOwnedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [collectionOpen, session.address, txDigest]);

  function selectSpawn(spawn: YetiSpawn) {
    setSelectedId(spawn.id);
    setCatchState("idle");
    setCatchError(null);
    setNote(null);
    setTxDigest(null);
    setPhoto(null);
    setCameraStream(null);
    location.setFollowing(false);
  }

  async function lookAtYeti() {
    setCatchError(null);
    const motion = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<string>;
    };
    if (motion.requestPermission) {
      const result = await motion.requestPermission();
      if (result !== "granted") {
        setCatchError("The compass is needed to keep the Yeti on its real spot.");
        return;
      }
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCatchError("This browser has no camera.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      });
      setCameraStream(stream);
    } catch {
      setCatchError("The camera permission is needed to see the Yeti at its spot.");
    }
  }

  async function useDemoWallet() {
    setGuestBusy(true);
    setCatchError(null);
    try {
      await session.prepareGuest();
      setWalletOpen(false);
    } catch (error) {
      setCatchError(error instanceof Error ? error.message : "Could not fund the demo wallet");
    } finally {
      setGuestBusy(false);
    }
  }

  async function catchYeti() {
    if (!selected) return;
    if (!session.address) {
      setWalletOpen(true);
      setCatchError("Choose a demo wallet or connect one, then tap catch again.");
      return;
    }
    setCatchError(null);
    setNote(null);
    try {
      const payload = await proof.ensureProof();
      let blobId = "";
      if (photo) {
        setCatchState("photo");
        try {
          blobId = await uploadCleanSnapshot(photo);
        } catch {
          setNote("The photo did not upload. The catch still goes through.");
        }
      }
      setCatchState("minting");
      const tx = buildCatchTransaction(payload, selected, blobId);
      const digest = await session.submit(tx);
      setTxDigest(digest);
      setCatchState("caught");
      setCaughtIds((current) => [...current, selected.id]);
    } catch (error) {
      setCatchState("idle");
      setCatchError(error instanceof Error ? error.message : "Catch failed");
    }
  }

  return (
    <main className="game">
      <header className="topbar">
        <div>
          <p className="mark">Go Yetis</p>
          <p className="sub">
            {location.mode === "gps"
              ? location.accuracy
                ? `GPS ±${Math.round(location.accuracy)} m`
                : "Finding you"
              : "Walk simulator"}
          </p>
        </div>
        <div className="top-actions">
          <button
            type="button"
            className={location.mode === "sim" ? "chip is-on" : "chip"}
            onClick={() => location.setMode(location.mode === "gps" ? "sim" : "gps")}
          >
            {location.mode === "gps" ? "Use simulator" : "Use my location"}
          </button>
          <button type="button" className="chip" onClick={() => setCollectionOpen(true)}>
            Yetis
          </button>
          <button type="button" className="chip" onClick={() => setWalletOpen((open) => !open)}>
            {session.address ? shortAddress(session.address) : "Wallet"}
          </button>
        </div>
      </header>

      {location.gpsError && location.mode === "gps" ? (
        <p className="banner">{location.gpsError}. You can switch to the walk simulator.</p>
      ) : null}
      {!contractConfigured() ? (
        <p className="banner">
          Map and proofs work now. Publishing the Sui contract turns catches into Yeti NFTs.
        </p>
      ) : null}

      {walletOpen ? (
        <div className="wallet-panel">
          <button type="button" onClick={() => void useDemoWallet()} disabled={guestBusy}>
            {guestBusy ? "Funding demo wallet…" : "Use a demo wallet"}
          </button>
          {wallets.map((wallet) => (
            <button
              key={wallet.name}
              type="button"
              onClick={() => {
                connect({ wallet });
                setWalletOpen(false);
              }}
            >
              {wallet.name}
            </button>
          ))}
          {session.kind === "wallet" ? (
            <button type="button" onClick={() => disconnect()}>
              Disconnect
            </button>
          ) : null}
          {session.status ? <p>{session.status}</p> : null}
          {wallets.length === 0 ? (
            <p>No wallet extension on this phone. The demo wallet can sign catches.</p>
          ) : null}
        </div>
      ) : null}

      <MapCanvas
        player={location.coords}
        spawns={nearby}
        selectedId={selectedId}
        simulator={location.mode === "sim"}
        following={location.following}
        onWalkTo={location.jumpTo}
        onSelect={selectSpawn}
        onUserDrag={() => location.setFollowing(false)}
      />

      {!location.following ? (
        <button type="button" className="recenter" onClick={() => location.setFollowing(true)}>
          Recenter
        </button>
      ) : null}

      <SpawnSheet
        spawns={nearby}
        selected={selected}
        loading={loading}
        simulator={location.mode === "sim"}
        proofStatus={proof.status}
        proofError={proof.error}
        catchError={catchError}
        catchState={catchState}
        txDigest={txDigest}
        photoName={photo ? "ready" : null}
        onLook={() => void lookAtYeti()}
        note={note}
        onSelect={selectSpawn}
        onClose={() => setSelectedId(null)}
        onCatch={() => void catchYeti()}
        onWalk={location.walkBy}
        onPlace={(id) => {
          const place = DEMO_LOCATIONS.find((item) => item.id === id);
          if (place) location.placeAt(place);
        }}
      />

      {cameraStream && selected ? (
        <ArCamera
          stream={cameraStream}
          player={location.coords}
          spawn={selected}
          onCapture={(blob) => {
            setPhoto(blob);
            setCameraStream(null);
          }}
          onClose={() => setCameraStream(null)}
        />
      ) : null}

      <CollectionDrawer
        open={collectionOpen}
        yetis={owned}
        loading={ownedLoading}
        onClose={() => setCollectionOpen(false)}
      />
    </main>
  );
}
