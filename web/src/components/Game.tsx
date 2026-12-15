"use client";

import { useConnectWallet, useDisconnectWallet, useSuiClientContext, useWallets } from "@mysten/dapp-kit";
import { useEffect, useMemo, useState } from "react";
import { CollectionDrawer } from "./CollectionDrawer";
import { ErrorNote } from "./ErrorNote";
import { BrandWord, YetiArt } from "./YetiArt";
import { ArCamera } from "./ArCamera";
import { MapCanvas } from "./MapCanvas";
import { SpawnSheet } from "./SpawnSheet";
import { usePlayerLocation } from "../hooks/usePlayerLocation";
import { usePreparedProof } from "../hooks/usePreparedProof";
import { generateProximityProof } from "../lib/zk/prover";
import { useSpawns } from "../hooks/useSpawns";
import { useWakeLock } from "../hooks/useWakeLock";
import { getDistanceMeters, formatFeet, isRoughAccuracy } from "../lib/geo/distance";
import { loadOwnedPhotos, type OwnedPhoto } from "../lib/sui/collection";
import { NetworkSwitch } from "./NetworkSwitch";
import { getActiveNetwork } from "../lib/sui/activeNetwork";
import { SUI_TYPE, type PayChoice } from "../lib/sui/coinValue";
import { loadPayChoices } from "../lib/sui/prices";
import { getSuiClient } from "../lib/sui/client";
import { contractConfigured, shortAddress, storageFeeMist } from "../lib/sui/config";
import { useGameSession } from "../lib/sui/session";
import { buildCatchTransaction, type StoragePayment } from "../lib/sui/transactions";
import { uploadCleanSnapshot } from "../lib/walrus/snapshot";
import { CATCH_RADIUS_METERS } from "../lib/zk/encode";
import { preloadProver } from "../lib/zk/prover";
import { TEST_YETI_AT_PLAYER } from "../lib/spawns/testMode";
import type { YetiSpawn } from "../lib/spawns/types";

type CatchState = "idle" | "photo" | "minting" | "caught";

export function Game() {
  const location = usePlayerLocation();
  const player = location.coords;
  const { spawns, parks, loading, error: spawnError } = useSpawns(player);
  const session = useGameSession();
  const wallets = useWallets();
  const { mutate: connect } = useConnectWallet();
  const { mutate: disconnect } = useDisconnectWallet();

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [caughtIds, setCaughtIds] = useState<number[]>([]);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoBlobId, setPhotoBlobId] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [catchState, setCatchState] = useState<CatchState>("idle");
  const [catchError, setCatchError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [txDigest, setTxDigest] = useState<string | null>(null);
  const [walletOpen, setWalletOpen] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [collectionOpen, setCollectionOpen] = useState(false);
  const [owned, setOwned] = useState<OwnedPhoto[]>([]);
  const [ownedLoading, setOwnedLoading] = useState(false);
  const [collectionError, setCollectionError] = useState<string | null>(null);
  const [payChoices, setPayChoices] = useState<PayChoice[]>([]);
  const [payChoice, setPayChoice] = useState<string | null>(null);
  const [updateBlocked, setUpdateBlocked] = useState(false);
  const { network } = useSuiClientContext();
  const activeNetwork = network === "mainnet" ? "mainnet" : "testnet";
  const payRequired = storageFeeMist(activeNetwork) > 0n;

  useWakeLock(true);

  useEffect(() => {
    if (!photo) {
      setPhotoUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    preloadProver();
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "blocked") setUpdateBlocked(true);
      if (event.data?.type === "ok") setUpdateBlocked(false);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    navigator.serviceWorker.ready
      .then((registration) => {
        registration.active?.postMessage({ type: "status" });
        registration.active?.postMessage({ type: "check" });
      })
      .catch(() => undefined);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);

  const ranked = useMemo(
    () =>
      spawns
        .map((spawn) => ({
          ...spawn,
          distance: player ? getDistanceMeters(player, spawn) : Number.POSITIVE_INFINITY,
        }))
        .sort((a, b) => a.distance - b.distance),
    [player, spawns],
  );
  const nearby = ranked.filter((spawn) => !caughtIds.includes(spawn.id));
  const selected = ranked.find((spawn) => spawn.id === selectedId) ?? null;
  const roughLocation = isRoughAccuracy(location.accuracy);
  const inRange = selected !== null && player !== null && !roughLocation && selected.distance <= CATCH_RADIUS_METERS;
  const proof = usePreparedProof(player, selected, inRange);

  useEffect(() => {
    if (!collectionOpen || !session.address) return;
    let cancelled = false;
    setOwnedLoading(true);
    setCollectionError(null);
    loadOwnedPhotos(session.address)
      .then((yetis) => {
        if (!cancelled) setOwned(yetis);
      })
      .catch((error: unknown) => {
        if (!cancelled) setCollectionError(error instanceof Error ? error.message : "Could not load photos.");
      })
      .finally(() => {
        if (!cancelled) setOwnedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [collectionOpen, session.address, txDigest, activeNetwork]);

  useEffect(() => {
    const fee = storageFeeMist(activeNetwork);
    if (!session.address || fee <= 0n) {
      setPayChoices([]);
      setPayChoice(null);
      return;
    }
    let cancelled = false;
    getSuiClient()
      .getAllBalances({ owner: session.address })
      .then(async (balances) => {
        const options = await loadPayChoices(fee, balances);
        if (cancelled) return;
        setPayChoices(options);
        setPayChoice((current) => (current && options.some((option) => option.coinType === current) ? current : options[0]?.coinType ?? null));
      })
      .catch(() => {
        if (!cancelled) setPayChoices([]);
      });
    return () => {
      cancelled = true;
    };
  }, [session.address, activeNetwork]);

  function selectSpawn(spawn: YetiSpawn) {
    setSelectedId(spawn.id);
    setCatchState("idle");
    setCatchError(null);
    setNote(null);
    setTxDigest(null);
    setPhoto(null);
    setPhotoBlobId(null);
    setCameraOpen(false);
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
    setCameraOpen(true);
  }

  function slushBrowseHref(): string | null {
    if (typeof window === "undefined" || window.location.protocol !== "https:") return null;
    const page = window.location.href.split("#")[0];
    // One path segment. An unencoded https:// is split at the slashes, so Slush only keeps "Ht".
    return `https://my.slush.app/browse/${encodeURIComponent(page)}`;
  }

  function connectWallet(wallet: (typeof wallets)[number]) {
    setWalletError(null);
    connect(
      { wallet },
      {
        onSuccess: () => setWalletOpen(false),
        onError: (error) => {
          const message = error instanceof Error ? error.message : "The wallet did not open.";
          setWalletError(
            message.toLowerCase().includes("window")
              ? "Slush could not open its window. Allow popups for this site, or use Open in Slush."
              : message,
          );
        },
      },
    );
  }

  async function storagePayment(): Promise<StoragePayment | null> {
    const fee = storageFeeMist(getActiveNetwork());
    if (fee <= 0n) return null;
    const choice = payChoices.find((option) => option.coinType === payChoice);
    if (!choice || !session.address) throw new Error("Choose a coin that covers the photo fee.");
    const coins = await getSuiClient().getCoins({ owner: session.address, coinType: choice.coinType });
    const coin = coins.data.find((item) => BigInt(item.balance) >= BigInt(choice.amount));
    if (!coin && choice.coinType !== SUI_TYPE) {
      throw new Error("That coin is not in a spendable object yet.");
    }
    return { coinType: choice.coinType, coinId: coin?.coinObjectId ?? null, amount: choice.amount };
  }

  async function catchYeti() {
    if (!selected) return;
    if (!session.address) {
      setWalletOpen(true);
      setCatchError("Connect a wallet, then mint the photo again.");
      return;
    }
    if (!photo) {
      setCatchError("Take the photo before minting it.");
      return;
    }
    if (!selected.detailsLoaded || !selected.mysticObjectId) {
      setCatchError("This Yeti's mainnet record has not loaded yet.");
      return;
    }
    if (!player) {
      setCatchError("The location reading is not ready yet.");
      return;
    }
    setCatchError(null);
    setNote(null);
    try {
      setCatchState("photo");
      const uploaded = await uploadCleanSnapshot(photo, { address: session.address, submit: session.submit });
      const payload = await generateProximityProof(player, selected, uploaded.digest);
      setPhotoBlobId(uploaded.blobId);
      setCatchState("minting");
      const payment = await storagePayment();
      const tx = buildCatchTransaction(payload, selected, uploaded.blobId, uploaded.digest, uploaded.bytes, payment);
      const digest = await session.submit(tx);
      setTxDigest(digest);
      setCatchState("caught");
      setCaughtIds((current) => [...current, selected.id]);
    } catch (error) {
      setCatchState("idle");
      setCatchError(error instanceof Error ? error.message : "The photo was not minted");
    }
  }

  async function sharePhoto() {
    if (!photo || !selected) return;
    const file = new File([photo], `mystic-yeti-${selected.mysticNumber}.jpg`, { type: "image/jpeg" });
    const text = `I found ${selected.name} in the real world. #MysticYetis`;
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: selected.name, text, files: [file] });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: selected.name, text });
        return;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setCatchError(error instanceof Error ? error.message : "Could not open the share sheet");
      return;
    }
    const url = URL.createObjectURL(photo);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (!player) {
    return (
      <main className="game gate">
        <div className="gate-card">
          <YetiArt className="gate-yeti" cycle />
          <BrandWord />
          <h1>Location is required</h1>
          <p>Yetis are near you. Choose Precise.</p>
          <p>We never receive your GPS coordinates.</p>
          {updateBlocked ? (
            <p className="error">An update was blocked because it wasn't signed. This is still the last signed version.</p>
          ) : null}
          {location.gpsError ? <p className="error">{location.gpsError}</p> : null}
            <NetworkSwitch />
          <button type="button" className="catch" onClick={() => location.requestGps()}>
            Use my location
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="game playfield">
      <div className="hud">
        <header className="topbar">
          <div className="brand">
            <img className="brand-face" src="/yeti-faces/calm.png" alt="" />
            <div>
              <BrandWord />
              <p className="sub">
                {player && location.accuracy
                  ? `GPS ±${formatFeet(location.accuracy)}`
                  : "Finding you"}
              </p>
            </div>
          </div>
          <NetworkSwitch />
          <div className="top-actions">
            <button type="button" className="chip" onClick={() => location.stopLocation()}>
              Stop GPS
            </button>
            <button type="button" className="chip" onClick={() => setCollectionOpen(true)}>
              Photos
            </button>
            <button type="button" className="chip" onClick={() => setWalletOpen((open) => !open)}>
              {session.address ? shortAddress(session.address) : "Wallet"}
            </button>
          </div>
        </header>

        {TEST_YETI_AT_PLAYER ? (
          <p className="banner">Test mode. One Yeti is on your location. Turn this off in testMode.ts.</p>
        ) : null}
        {updateBlocked ? (
          <p className="banner">An update was blocked because it wasn't signed. This is still the last signed version.</p>
        ) : null}
        {location.gpsError ? <p className="banner">{location.gpsError}</p> : null}
        {roughLocation ? (
          <p className="banner">
            This location is too rough to walk up to a Yeti. Turn on Precise Location for this site.
            Approximate is usually miles off, and the catch is 98 ft.
          </p>
        ) : null}
        {spawnError ? <p className="banner">{spawnError}</p> : null}
        {!contractConfigured(activeNetwork) ? (
          <p className="banner">
            <span className="pixel-name">{activeNetwork}</span>
            Map and proofs work now. Publishing the Sui contract mints the photo on {activeNetwork}.
          </p>
        ) : null}

        {walletOpen ? (
          <div className="wallet-panel">
            {slushBrowseHref() ? (
              <a href={slushBrowseHref() ?? undefined}>Open in Slush</a>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setWalletError("Slush on a phone will not load http://localhost. Open the https tunnel address, then tap Open in Slush.")
                }
              >
                Open in Slush
              </button>
            )}
            {wallets.map((wallet) => (
              <button key={wallet.name} type="button" onClick={() => connectWallet(wallet)}>
                {wallet.name}
              </button>
            ))}
            {walletError ? <ErrorNote message={walletError} context="wallet" /> : null}
            {session.address ? (
              <button type="button" onClick={() => disconnect()}>
                Disconnect
              </button>
            ) : null}
            <p>On a phone, Open in Slush loads this page inside the Slush app. Connect and mint there. Slush has no link that signs in the app and returns to this browser.</p>
          </div>
        ) : null}
      </div>

      <div className="stage">
        <MapCanvas
          player={player}
          spawns={nearby}
          parks={parks}
          selectedId={selectedId}
          following={location.following}
          onSelect={selectSpawn}
          onUserDrag={() => location.setFollowing(false)}
        />
        {!location.following ? (
          <button type="button" className="recenter" onClick={() => location.setFollowing(true)}>
            Recenter
          </button>
        ) : null}
      </div>

      <SpawnSheet
        spawns={nearby}
        selected={selected}
        loading={loading}
        proofStatus={proof.status}
        proofError={proof.error}
        catchError={catchError}
        catchState={catchState}
        txDigest={txDigest}
        photoName={photo ? "ready" : null}
        photoUrl={photoUrl}
        photoBlobId={photoBlobId}
        roughLocation={roughLocation}
        onLook={() => void lookAtYeti()}
        onShare={() => void sharePhoto()}
        note={note}
        onSelect={selectSpawn}
        onClose={() => setSelectedId(null)}
        onCatch={() => void catchYeti()}
        payRequired={payRequired}
        payChoices={payChoices}
        payChoice={payChoice}
        onPayChoice={setPayChoice}
      />

      {cameraOpen && selected && player ? (
        <ArCamera
          player={player}
          spawn={selected}
          onCapture={(blob) => {
            setPhoto(blob);
            setCameraOpen(false);
          }}
          onError={(message) => {
            setCatchError(message);
            setCameraOpen(false);
          }}
          onClose={() => setCameraOpen(false)}
        />
      ) : null}

      <CollectionDrawer
        open={collectionOpen}
        photos={owned}
        loading={ownedLoading}
        error={collectionError}
        onClose={() => setCollectionOpen(false)}
      />
    </main>
  );
}
