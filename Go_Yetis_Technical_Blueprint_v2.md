# Go Yetis — CLAY Hackathon Season 3 Complete Technical Blueprint (v2)

This file is the original design note. The running game is described in [README.md](README.md). Where they differ, the README is current.

The shipped loop is: precise location, a 98-foot catch, a photo of a mainnet Mystic Yeti, a Walrus upload of the redrawn JPEG (at most 15 KB, no EXIF), and a Sui `YetiPhoto` that stores the blob id. The browser reaches Sui over gRPC. Photos are fetched from the Walrus aggregator and shown as JPEGs. The site does not keep a copy. The mint reserves 0.05 SUI and can be paid from the wallet's address balance. There is no zkLogin guest wallet and no judge walk simulator. `TEST_YETI_AT_PLAYER` in `web/src/lib/spawns/testMode.ts` places one Yeti on the player until it is set to `false`.

**Overview:** *Go Yetis* is a true *Pokémon GO*-style, location-based Progressive Web App (PWA) built on **Sui** and **Walrus** for Lofi The Yeti's CLAY Hackathon Season 3. Players physically walk around their real-world neighborhood using live GPS to discover, catch, and collect Yetis spawned on verified public spaces—while zero-backend **Walrus Sites** hosting and client-side **Zero-Knowledge (ZK) proximity proofs** verified natively in **Sui Move** guarantee their GPS coordinates never leave their device.

---

## Part 1: Gameplay Loop, Safety & UI Design

### 1. Core Gameplay Loop (True *Pokémon GO* GPS Style)

Just like *Pokémon GO*, **Go Yetis requires active GPS/location permission while the browser tab is open** so the player's Yeti avatar can walk down real streets and approach nearby Yeti spawns.

| Phase | Live Player Flow (Mobile GPS Required) | Judge Demo Flow (Desktop / No GPS) |
| :--- | :--- | :--- |
| **1. Sign-In** | One-tap login via **Sui zkLogin** (Google/Apple) creating an ephemeral, unlinked wallet address. | Same zkLogin flow or instant **"Judge Demo"** guest wallet pre-funded on Sui Testnet. |
| **2. GPS & Public Map Load** | Player grants **"While Using the App"** + **Precise Location** permission. MapLibre GL renders an icy stylized map of their actual neighborhood streets. | Judge toggles **"Judge Walk Simulator"** to spawn at a demo location (e.g., Tokyo or NYC) without needing mobile GPS. |
| **3. Public-Space Yeti Spawns** | Browser queries a coarse **1.1 km × 1.1 km OpenStreetMap (OSM) tile** (hiding exact user location) to snap hourly Yeti spawns strictly onto public parks, footpaths, plazas, and cafes—never private property. | Same deterministic public-space Yeti spawns appear around the simulated map coordinates. |
| **4. Proximity Catch & ZK Proof** | Player physically walks within **30 meters** of a Yeti and taps it. The browser runs a **Circom/SnarkJS WASM prover** locally to prove `distance(player, spawn) <= 30m` without revealing `player_lat` or `player_lon`. | Judge clicks on the map or uses on-screen D-pad controls to "walk" within 30 meters of a Yeti, triggering the exact same client-side WASM ZK prover. |
| **5. Sui Move Verification & Mint** | Player submits the canonical Arkworks-serialized Groth16 ZK proof to the **Sui Move smart contract** (`sui::groth16`), which verifies the proof on-chain and mints the `CapturedYeti` NFT (plus optional EXIF-stripped **Walrus** AR snapshot). | Judge completes the catch and verifies the real on-chain Groth16 proof and Yeti NFT mint on Sui Testnet in under 15 seconds. |

### 2. Location Permission & Physical Safety Model

* **Mandatory While Playing:** Browser GPS (`navigator.geolocation.watchPosition` with `enableHighAccuracy: true`) must be enabled while the game tab is open so the avatar tracks sidewalk movement accurately.
* **No Background Tracking:** Because *Go Yetis* is a web app (PWA), mobile Safari and Chrome physically prevent it from reading GPS when the browser tab is closed or the phone is locked—enforcing strict *"While Using the App"* privacy automatically.
* **Anti-Trespassing Public Snapping:** Spawns are filtered strictly to public OpenStreetMap nodes/ways (`leisure=park`, `highway=footway`, `highway=pedestrian`, `amenity=cafe`, `tourism=artwork`) while explicitly excluding `landuse=residential`, `building=house`, and `access=private`. Additionally, the **30-meter catch radius** ensures players can always catch a Yeti from a public sidewalk without stepping onto restricted land.
* **Optional Camera Access:** Camera permissions are strictly optional for AR-style Yeti snapshots stored on Walrus; players can catch Yetis on a standard digital snowfield screen if they prefer not to use their camera.

---

## Part 2: Zero-Knowledge Location Proof Architecture

### 1. Mathematical Formulation (Dynamic Latitude Scaling)

Earlier naive fixed-latitude circuits introduce distance distortion at high latitudes (e.g., Oslo vs. Miami) because longitudinal distance shrinks by $\cos(\text{latitude})$. To make *Go Yetis* work accurately anywhere on Earth, we pass the integer-scaled cosine of the spawn's latitude (`cosLatScaled`) as a public input alongside the coordinates.

#### Fixed-Point Integer Conversion
1. Scale decimal degrees by $10^6$ (~0.111m resolution per unit) and shift so all coordinates are positive integers:
   $$\text{lat}_{\text{int}} = \lfloor (\text{lat} + 90) \times 10^6 \rfloor, \quad \text{lon}_{\text{int}} = \lfloor (\text{lon} + 180) \times 10^6 \rfloor$$
2. Compute the spawn's cosine factor scaled by $1000$:
   $$\text{cosLatScaled} = \lfloor \cos\left(\frac{\text{spawnLat}_{\text{deg}} \cdot \pi}{180}\right) \times 1000 \rfloor$$
3. Inside the circuit, compute scaled planar deltas:
   $$\Delta x = (\text{playerLon} - \text{spawnLon}) \times \text{cosLatScaled}, \quad \Delta y = (\text{playerLat} - \text{spawnLat}) \times 1000$$
4. Enforce the **30-meter catch radius** ($R_{\max} = 270\text{ units} \implies R_{\max}^2 = 72,900$):
   $$\Delta x^2 + \Delta y^2 \le \text{maxDistSq} \times 1,000,000$$

#### Public vs. Private Signals
* **Private Inputs (Stay 100% on the user's phone):**
  * `playerLat`: Player's scaled GPS latitude.
  * `playerLon`: Player's scaled GPS longitude.
  * `playerSalt`: Cryptographically random 128-bit secret salt (`crypto.getRandomValues`).
* **Public Inputs & Outputs (Sent to Sui Move smart contract):**
  * `nullifierHash` (Public Output): `Poseidon(playerLat, playerLon, spawnId, playerSalt)` — prevents replay attacks while hiding coordinates behind a 128-bit preimage salt.
  * `spawnLat`, `spawnLon`: Public coordinates of the verified public-space Yeti spawn.
  * `spawnId`: Deterministic hourly spawn ID.
  * `cosLatScaled`: Cosine scaling factor for the spawn's latitude.
  * `maxDistSq`: Maximum allowed squared distance (`72900` for ~30m).

---

### 2. Complete Circom ZK Circuit (`circuits/proximity.circom`)

```circom
pragma circom 2.1.6;

include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/poseidon.circom";

template YetiProximity() {
    // Private inputs (never transmitted off-device)
    signal input playerLat;
    signal input playerLon;
    signal input playerSalt;

    // Public inputs (verified on-chain by Sui Move)
    signal input spawnLat;
    signal input spawnLon;
    signal input spawnId;
    signal input cosLatScaled;
    signal input maxDistSq;

    // Public output (first element of publicSignals array in snarkjs)
    signal output nullifierHash;

    // 1. Range-check private coordinates to prevent field wrap-around attacks
    // lat in [0, 180_000_000] (< 2^28), lon in [0, 360_000_000] (< 2^29)
    component latRange = Num2Bits(28);
    latRange.in <== playerLat;

    component lonRange = Num2Bits(29);
    lonRange.in <== playerLon;

    // 2. Compute coordinate deltas
    signal dLat <== playerLat - spawnLat;
    signal dLon <== playerLon - spawnLon;

    // 3. Apply dynamic cosine latitude scaling factor (integer * 1000)
    signal dx <== dLon * cosLatScaled;
    signal dy <== dLat * 1000;

    // 4. Squared Euclidean distance
    signal dxSq <== dx * dx;
    signal dySq <== dy * dy;
    signal distSq <== dxSq + dySq;

    // 5. Enforce distSq <= maxDistSq * 1,000,000
    component lte = LessEqThan(64);
    lte.in[0] <== distSq;
    lte.in[1] <== maxDistSq * 1000000;
    lte.out === 1;

    // 6. Compute anti-replay nullifier using Poseidon hash
    component hasher = Poseidon(4);
    hasher.inputs[0] <== playerLat;
    hasher.inputs[1] <== playerLon;
    hasher.inputs[2] <== spawnId;
    hasher.inputs[3] <== playerSalt;

    nullifierHash <== hasher.out;
}

component main {public [spawnLat, spawnLon, spawnId, cosLatScaled, maxDistSq]} = YetiProximity();
```

---

## Part 3: Full React / TypeScript (`.ts` & `.tsx`) Implementation

### 1. Public-Space OpenStreetMap Spawner (`src/lib/publicSpawner.ts`)

Queries a coarse **0.01° × 0.01° (~1.1 km × 1.1 km)** Overpass API bounding box so the API never learns the player's exact street address, caches results in `localStorage` for 24 hours, filters strictly for public spaces, and deterministically rotates spawns every hour.

```typescript
export interface Coordinates {
  lat: number;
  lon: number;
}

export type YetiRarity = 'Common' | 'Rare' | 'Legendary';

export interface YetiSpawn {
  id: number;
  name: string;
  rarity: YetiRarity;
  lat: number;
  lon: number;
  placeLabel: string;
  isPublicVerified: boolean;
}

interface OsmElement {
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const YETI_CATALOG: Array<{ name: string; rarity: YetiRarity }> = [
  { name: 'Frostbite Lofi', rarity: 'Common' },
  { name: 'Blizzard Brew Yeti', rarity: 'Rare' },
  { name: 'Parkland Pine Yeti', rarity: 'Common' },
  { name: 'Sidewalk Snowdrift Yeti', rarity: 'Rare' },
  { name: 'Glacier King Yeti', rarity: 'Legendary' },
];

// Haversine distance in meters for UI radar & catch-range validation
export function getDistanceMeters(a: Coordinates, b: Coordinates): number {
  const R = 6371e3;
  const phi1 = (a.lat * Math.PI) / 180;
  const phi2 = (b.lat * Math.PI) / 180;
  const dPhi = ((b.lat - a.lat) * Math.PI) / 180;
  const dLambda = ((b.lon - a.lon) * Math.PI) / 180;

  const h =
    Math.sin(dPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// Deterministic pseudo-random generator seeded by tile + current UTC hour
function seededRandom(seed: number): number {
  const x = Math.sin(seed * 9999.91) * 10000;
  return x - Math.floor(x);
}

// Fetch public parks, footways, plazas, and cafes inside a coarse 1.1km privacy tile
async function fetchPublicOsmSpots(tileLat: number, tileLon: number): Promise<Array<{ lat: number; lon: number; label: string }>> {
  const cacheKey = `goyetis_osm_${tileLat.toFixed(2)}_${tileLon.toFixed(2)}`;
  const cached = localStorage.getItem(cacheKey);
  if (cached) {
    const parsed = JSON.parse(cached);
    if (Date.now() - parsed.timestamp < 24 * 60 * 60 * 1000) {
      return parsed.spots;
    }
  }

  // Coarse 1.1km x 1.1km bounding box protects user's exact street address
  const south = (tileLat - 0.005).toFixed(4);
  const west = (tileLon - 0.005).toFixed(4);
  const north = (tileLat + 0.005).toFixed(4);
  const east = (tileLon + 0.005).toFixed(4);
  const bbox = `${south},${west},${north},${east}`;

  // Strictly query public spaces and exclude private/residential tags
  const query = `
    [out:json][timeout:10];
    (
      node["leisure"~"park|playground|garden"]["access"!~"private|no"](${bbox});
      way["leisure"~"park|playground|garden"]["access"!~"private|no"](${bbox});
      node["amenity"~"cafe|library|public_bookcase|fountain"]["access"!~"private|no"](${bbox});
      node["tourism"~"artwork|viewpoint|museum"]["access"!~"private|no"](${bbox});
      way["highway"~"footway|pedestrian|cycleway"]["access"!~"private|no"](${bbox});
    );
    out center 40;
  `;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        body: `data=${encodeURIComponent(query)}`,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      });
      if (!res.ok) continue;

      const json = await res.json();
      const elements: OsmElement[] = json.elements || [];

      const spots = elements
        .map((el) => {
          const lat = el.lat ?? el.center?.lat;
          const lon = el.lon ?? el.center?.lon;
          if (lat === undefined || lon === undefined) return null;
          const label =
            el.tags?.name ||
            el.tags?.leisure ||
            el.tags?.amenity ||
            el.tags?.tourism ||
            'Public Walkway';
          return { lat, lon, label };
        })
        .filter((s): s is { lat: number; lon: number; label: string } => s !== null);

      if (spots.length > 0) {
        localStorage.setItem(cacheKey, JSON.stringify({ timestamp: Date.now(), spots }));
        return spots;
      }
    } catch {
      // Try next Overpass mirror
    }
  }

  return [];
}

// Main spawner: snaps hourly Yetis to verified public OSM spots (with safe rural fallback)
export async function getHourlyPublicYetis(player: Coordinates): Promise<YetiSpawn[]> {
  const tileLat = Math.round(player.lat * 100) / 100;
  const tileLon = Math.round(player.lon * 100) / 100;
  const currentHourBucket = Math.floor(Date.now() / (60 * 60 * 1000));

  const publicSpots = await fetchPublicOsmSpots(tileLat, tileLon);

  if (publicSpots.length >= 3) {
    // Deterministically pick up to 5 public spots for the current hour
    const count = Math.min(5, publicSpots.length);
    const chosenIndices = new Set<number>();
    let attempt = 0;

    while (chosenIndices.size < count && attempt < 30) {
      const rand = seededRandom(tileLat * 1000 + tileLon * 1000 + currentHourBucket + attempt);
      chosenIndices.add(Math.floor(rand * publicSpots.length));
      attempt++;
    }

    return Array.from(chosenIndices).map((spotIdx, i) => {
      const spot = publicSpots[spotIdx];
      const yetiMeta = YETI_CATALOG[(spotIdx + currentHourBucket + i) % YETI_CATALOG.length];
      const spawnId = Math.abs(Math.floor(spot.lat * 1e5) ^ Math.floor(spot.lon * 1e5) ^ currentHourBucket);

      return {
        id: spawnId,
        name: yetiMeta.name,
        rarity: yetiMeta.rarity,
        lat: Number(spot.lat.toFixed(6)),
        lon: Number(spot.lon.toFixed(6)),
        placeLabel: spot.label,
        isPublicVerified: true,
      };
    });
  }

  // Fallback for rural areas with sparse OSM coverage (30m catch radius still allows sidewalk catch)
  const subGridLat = Math.round(player.lat * 1000) / 1000;
  const subGridLon = Math.round(player.lon * 1000) / 1000;

  return [0, 1, 2].map((index) => {
    const seed = seededRandom(subGridLat * 1000 + subGridLon * 1000 + currentHourBucket + index);
    const offsetLat = (seed - 0.5) * 0.002;
    const offsetLon = (seededRandom(seed * 77) - 0.5) * 0.002;
    const yetiMeta = YETI_CATALOG[index % YETI_CATALOG.length];

    return {
      id: Math.floor(seed * 1_000_000) + currentHourBucket + index,
      name: yetiMeta.name,
      rarity: yetiMeta.rarity,
      lat: Number((subGridLat + offsetLat).toFixed(6)),
      lon: Number((subGridLon + offsetLon).toFixed(6)),
      placeLabel: 'Neighborhood Sector',
      isPublicVerified: false,
    };
  });
}
```

---

### 2. Canonical Arkworks Groth16 Serializer & ZK Prover (`src/lib/zkProver.ts`)

Sui's `sui::groth16` Move module expects **compressed Arkworks BN254 points** (`32 bytes` for G1, `64 bytes` for G2, `32 bytes` for G1 = `128 bytes` total) rather than uncompressed JSON coordinates. Below is the complete client-side prover using `snarkjs` and `@noble/curves/bn254` to produce valid canonical bytes that pass `groth16::verify_groth16_proof` on Sui.

```typescript
import * as snarkjs from 'snarkjs';
import { bn254 } from '@noble/curves/bn254';
import { Coordinates, YetiSpawn } from './publicSpawner';

export interface SuiProofPayload {
  proofPointsBytes: Uint8Array;
  publicInputsBytes: Uint8Array;
  nullifierHex: string;
}

// Convert floating-point GPS coordinates to positive scaled integers for Circom
function scaleCoord(val: number, offset: number): bigint {
  return BigInt(Math.floor((val + offset) * 1_000_000));
}

// Convert BigInt field element to 32-byte little-endian Uint8Array (Arkworks format)
function bigIntToLE32(val: bigint): Uint8Array {
  const out = new Uint8Array(32);
  let temp = val;
  for (let i = 0; i < 32; i++) {
    out[i] = Number(temp & 0xffn);
    temp >>= 8n;
  }
  return out;
}

// Compress snarkjs G1 point [x, y, z] into 32-byte Arkworks format
function serializeG1Compressed(point: [string, string, string]): Uint8Array {
  const x = BigInt(point[0]);
  const y = BigInt(point[1]);
  const affine = bn254.G1.ProjectivePoint.fromAffine({ x, y });
  // Arkworks sets bit 7 (0x80) of the MSB if y > (p - 1) / 2
  const raw = affine.toRawBytes(true); // 33-byte SEC1 compressed (0x02/0x03 prefix + 32B BE)
  const le = raw.slice(1).reverse();
  if (raw[0] === 0x03) {
    le[31] |= 0x80;
  }
  return le;
}

// Compress snarkjs G2 point [[x0, x1], [y0, y1], [z0, z1]] into 64-byte Arkworks format
function serializeG2Compressed(point: [[string, string], [string, string], [string, string]]): Uint8Array {
  const x = { c0: BigInt(point[0][0]), c1: BigInt(point[0][1]) };
  const y = { c0: BigInt(point[1][0]), c1: BigInt(point[1][1]) };
  const affine = bn254.G2.ProjectivePoint.fromAffine({ x, y });
  const raw = affine.toRawBytes(true); // 65-byte SEC1 compressed (prefix + c1 BE + c0 BE)
  const c1LE = raw.slice(1, 33).reverse();
  const c0LE = raw.slice(33, 65).reverse();
  const out = new Uint8Array(64);
  out.set(c0LE, 0);
  out.set(c1LE, 32);
  if (raw[0] === 0x03) {
    out[63] |= 0x80;
  }
  return out;
}

export async function generateProximityProof(
  player: Coordinates,
  spawn: YetiSpawn
): Promise<SuiProofPayload> {
  // 1. Generate a random 128-bit private salt on-device
  const saltArray = new Uint32Array(4);
  crypto.getRandomValues(saltArray);
  const playerSalt = BigInt(
    '0x' + Array.from(saltArray).map((n) => n.toString(16).padStart(8, '0')).join('')
  );

  // 2. Dynamic cosine latitude scaling factor (* 1000)
  const cosLatScaled = Math.max(1, Math.floor(Math.cos((spawn.lat * Math.PI) / 180) * 1000));

  // 3. Prepare circuit inputs (playerLat & playerLon never leave browser memory)
  const circuitInput = {
    playerLat: scaleCoord(player.lat, 90).toString(),
    playerLon: scaleCoord(player.lon, 180).toString(),
    playerSalt: playerSalt.toString(),
    spawnLat: scaleCoord(spawn.lat, 90).toString(),
    spawnLon: scaleCoord(spawn.lon, 180).toString(),
    spawnId: BigInt(spawn.id).toString(),
    cosLatScaled: BigInt(cosLatScaled).toString(),
    maxDistSq: BigInt(72900).toString(), // ~30 meters squared in scaled units
  };

  // 4. Execute Groth16 prover in browser WebAssembly
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(
    circuitInput,
    '/zk/proximity.wasm',
    '/zk/proximity_final.zkey'
  );

  // 5. Pack public signals (nullifierHash, spawnLat, spawnLon, spawnId, cosLatScaled, maxDistSq)
  const publicInputsBytes = new Uint8Array(publicSignals.length * 32);
  publicSignals.forEach((sig: string, idx: number) => {
    publicInputsBytes.set(bigIntToLE32(BigInt(sig)), idx * 32);
  });

  // 6. Pack compressed Arkworks G1 + G2 + G1 proof points (128 bytes total)
  const piA = serializeG1Compressed(proof.pi_a);
  const piB = serializeG2Compressed(proof.pi_b);
  const piC = serializeG1Compressed(proof.pi_c);

  const proofPointsBytes = new Uint8Array(128);
  proofPointsBytes.set(piA, 0);
  proofPointsBytes.set(piB, 32);
  proofPointsBytes.set(piC, 96);

  const nullifierHex = Array.from(publicInputsBytes.slice(0, 32))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return {
    proofPointsBytes,
    publicInputsBytes,
    nullifierHex,
  };
}
```

---

### 3. Walrus EXIF-Stripped Upload & Sui Transaction Builder (`src/lib/catchYetiTx.ts`)

```typescript
import { Transaction } from '@mysten/sui/transactions';
import { SuiProofPayload } from './zkProver';

const WALRUS_PUBLISHER = 'https://publisher.walrus-testnet.walrus.space';
export const WALRUS_AGGREGATOR = 'https://aggregator.walrus-testnet.walrus.space';

const PACKAGE_ID = process.env.NEXT_PUBLIC_PACKAGE_ID!;
const REGISTRY_ID = process.env.NEXT_PUBLIC_REGISTRY_ID!;

// Redraws photo on an HTML5 Canvas to permanently strip camera EXIF GPS tags before Walrus upload
export async function uploadCleanSnapshotToWalrus(imageFile: File | Blob): Promise<string> {
  const bitmap = await createImageBitmap(imageFile);
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  const cleanBlob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Failed to encode clean JPEG'))),
      'image/jpeg',
      0.85
    );
  });

  const response = await fetch(`${WALRUS_PUBLISHER}/v1/blobs?epochs=5`, {
    method: 'PUT',
    body: cleanBlob,
  });

  if (!response.ok) {
    throw new Error(`Walrus upload failed: ${response.statusText}`);
  }

  const data = await response.json();
  return data.newlyCreated?.blobObject?.blobId || data.alreadyCertified?.blobId;
}

// Constructs the Sui Move transaction to verify the ZK proof and mint the CapturedYeti object
export function buildCatchYetiTransaction(
  zkPayload: SuiProofPayload,
  yetiName: string,
  yetiRarity: string,
  walrusBlobId: string = ''
): Transaction {
  const tx = new Transaction();

  tx.moveCall({
    target: `${PACKAGE_ID}::go_yetis::catch_yeti`,
    arguments: [
      tx.object(REGISTRY_ID),
      tx.pure.vector('u8', Array.from(zkPayload.proofPointsBytes)),
      tx.pure.vector('u8', Array.from(zkPayload.publicInputsBytes)),
      tx.pure.string(yetiName),
      tx.pure.string(yetiRarity),
      tx.pure.string(walrusBlobId),
    ],
  });

  return tx;
}
```

---

### 4. Interactive React Map & Catch Component (`src/components/YetiMapExpedition.tsx`)

Complete `.tsx` component featuring live `navigator.geolocation.watchPosition` tracking, MapLibre GL map rendering, public-space Yeti radar, the **Judge Walk Simulator** (click-to-walk on map + D-pad buttons), ZK proof generation progress states, optional EXIF-stripped Walrus photo upload, and `@mysten/dapp-kit` wallet execution.

```tsx
'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useCurrentAccount, useSignAndExecuteTransaction } from '@mysten/dapp-kit';
import {
  Coordinates,
  YetiSpawn,
  getDistanceMeters,
  getHourlyPublicYetis,
} from '../lib/publicSpawner';
import { generateProximityProof } from '../lib/zkProver';
import {
  buildCatchYetiTransaction,
  uploadCleanSnapshotToWalrus,
} from '../lib/catchYetiTx';

const CATCH_RADIUS_METERS = 30;
const DEFAULT_JUDGE_START: Coordinates = { lat: 40.7812, lon: -73.9665 }; // Central Park, NYC

type CatchStep = 'idle' | 'proving_zk' | 'uploading_walrus' | 'minting_sui' | 'caught';

export default function YetiMapExpedition() {
  const account = useCurrentAccount();
  const { mutateAsync: signAndExecute } = useSignAndExecuteTransaction();

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const playerMarkerRef = useRef<maplibregl.Marker | null>(null);
  const spawnMarkersRef = useRef<maplibregl.Marker[]>([]);

  const [playerCoords, setPlayerCoords] = useState<Coordinates | null>(null);
  const [judgeSimMode, setJudgeSimMode] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [spawns, setSpawns] = useState<YetiSpawn[]>([]);
  const [selectedYeti, setSelectedYeti] = useState<YetiSpawn | null>(null);
  const [snapshotFile, setSnapshotFile] = useState<File | null>(null);
  const [catchStep, setCatchStep] = useState<CatchStep>('idle');
  const [txDigest, setTxDigest] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // 1. Live GPS Watch vs. Judge Walk Simulator
  useEffect(() => {
    if (judgeSimMode) {
      setGpsError(null);
      setPlayerCoords((prev) => prev ?? DEFAULT_JUDGE_START);
      return;
    }

    if (!('geolocation' in navigator)) {
      setGpsError('Browser does not support GPS. Enable Judge Walk Simulator to test.');
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsError(null);
        setPlayerCoords({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
        });
      },
      (err) => {
        setGpsError(
          `Location permission required (${err.message}). Allow Precise GPS or toggle Judge Walk Simulator.`
        );
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [judgeSimMode]);

  // 2. Fetch Public-Space Yeti Spawns whenever player enters a new 1.1km tile
  const tileKey = playerCoords
    ? `${playerCoords.lat.toFixed(2)}_${playerCoords.lon.toFixed(2)}`
    : null;

  useEffect(() => {
    if (!playerCoords || !tileKey) return;
    let cancelled = false;

    getHourlyPublicYetis(playerCoords).then((nearby) => {
      if (!cancelled) setSpawns(nearby);
    });

    return () => {
      cancelled = true;
    };
  }, [tileKey]);

  // 3. Initialize MapLibre GL Instance
  useEffect(() => {
    if (!mapContainerRef.current || !playerCoords || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: 'https://demotiles.maplibre.org/style.json',
      center: [playerCoords.lon, playerCoords.lat],
      zoom: 16.5,
      pitch: 45,
    });

    // Allow Judges in Simulator Mode to click anywhere on the map to "walk" there
    map.on('click', (e) => {
      setJudgeSimMode((isSim) => {
        if (isSim) {
          setPlayerCoords({ lat: e.lngLat.lat, lon: e.lngLat.lng });
        }
        return isSim;
      });
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [playerCoords]);

  // 4. Update Player & Yeti Markers on Map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !playerCoords) return;

    if (!playerMarkerRef.current) {
      const el = document.createElement('div');
      el.className =
        'w-8 h-8 rounded-full bg-cyan-500 border-4 border-white shadow-lg flex items-center justify-center text-sm';
      el.textContent = '❄️';
      playerMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([playerCoords.lon, playerCoords.lat])
        .addTo(map);
    } else {
      playerMarkerRef.current.setLngLat([playerCoords.lon, playerCoords.lat]);
    }

    map.easeTo({ center: [playerCoords.lon, playerCoords.lat], duration: 500 });
  }, [playerCoords]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    spawnMarkersRef.current.forEach((m) => m.remove());
    spawnMarkersRef.current = spawns.map((spawn) => {
      const el = document.createElement('button');
      el.className =
        'w-10 h-10 rounded-full bg-slate-900 text-white border-2 border-cyan-300 shadow-xl flex items-center justify-center text-lg cursor-pointer hover:scale-110 transition';
      el.textContent = '🦍';
      el.title = `${spawn.name} (${spawn.placeLabel})`;
      el.onclick = (e) => {
        e.stopPropagation();
        setSelectedYeti(spawn);
        setCatchStep('idle');
        setTxDigest(null);
        setErrorMsg(null);
      };

      return new maplibregl.Marker({ element: el })
        .setLngLat([spawn.lon, spawn.lat])
        .addTo(map);
    });
  }, [spawns]);

  // Helper for Judge D-Pad stepping (~12 meters per step)
  const stepSimulator = useCallback((dLat: number, dLon: number) => {
    setPlayerCoords((prev) =>
      prev ? { lat: Number((prev.lat + dLat).toFixed(6)), lon: Number((prev.lon + dLon).toFixed(6)) } : null
    );
  }, []);

  // 5. Execute ZK Proximity Proof -> Optional Walrus Snapshot -> Sui Mint
  const handleCatchYeti = async () => {
    if (!playerCoords || !selectedYeti) return;
    if (!account) {
      setErrorMsg('Please connect your Sui wallet or zkLogin account first.');
      return;
    }

    const dist = getDistanceMeters(playerCoords, selectedYeti);
    if (dist > CATCH_RADIUS_METERS) {
      setErrorMsg(`Too far (${Math.round(dist)}m). Walk within ${CATCH_RADIUS_METERS}m to catch!`);
      return;
    }

    try {
      setErrorMsg(null);
      setCatchStep('proving_zk');

      // Step A: Generate client-side Groth16 ZK proof in WASM
      const zkPayload = await generateProximityProof(playerCoords, selectedYeti);

      // Step B: Optional EXIF-stripped photo upload to Walrus
      let walrusBlobId = '';
      if (snapshotFile) {
        setCatchStep('uploading_walrus');
        walrusBlobId = await uploadCleanSnapshotToWalrus(snapshotFile);
      }

      // Step C: Submit ZK proof to Sui Move contract
      setCatchStep('minting_sui');
      const tx = buildCatchYetiTransaction(
        zkPayload,
        selectedYeti.name,
        selectedYeti.rarity,
        walrusBlobId
      );

      const result = await signAndExecute({ transaction: tx });
      setTxDigest(result.digest);
      setCatchStep('caught');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to verify ZK proof or mint Yeti.');
      setCatchStep('idle');
    }
  };

  const selectedDistance =
    playerCoords && selectedYeti ? Math.round(getDistanceMeters(playerCoords, selectedYeti)) : null;

  return (
    <div className="relative w-full h-screen bg-slate-950 text-white overflow-hidden">
      {/* Top HUD Bar */}
      <div className="absolute top-4 left-4 right-4 z-10 flex items-center justify-between bg-slate-900/90 backdrop-blur border border-cyan-500/30 rounded-2xl px-4 py-3">
        <div>
          <h1 className="font-bold text-lg text-cyan-300">Go Yetis</h1>
          <p className="text-xs text-slate-400">
            Zero-Server GPS • Client-Side Sui ZK • Walrus Verified
          </p>
        </div>

        <button
          onClick={() => setJudgeSimMode((v) => !v)}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
            judgeSimMode
              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
              : 'bg-slate-800 border-slate-600 text-slate-300'
          }`}
        >
          {judgeSimMode ? '🕹️ Judge Walk Simulator: ON' : '📍 Live Mobile GPS'}
        </button>
      </div>

      {/* GPS Error Banner */}
      {gpsError && (
        <div className="absolute top-24 left-4 right-4 z-10 bg-red-950/90 border border-red-500 text-red-200 text-xs p-3 rounded-xl">
          {gpsError}
        </div>
      )}

      {/* MapLibre GL Canvas */}
      <div ref={mapContainerRef} className="w-full h-full" />

      {/* Judge Walk Simulator Controls (Click map or use D-Pad) */}
      {judgeSimMode && (
        <div className="absolute bottom-36 right-4 z-10 bg-slate-900/90 border border-amber-400/40 p-3 rounded-2xl flex flex-col items-center gap-1">
          <span className="text-[10px] uppercase tracking-wider text-amber-300 mb-1">
            Walk Sim (or Tap Map)
          </span>
          <button
            onClick={() => stepSimulator(0.00012, 0)}
            className="w-9 h-9 bg-slate-800 rounded-lg hover:bg-slate-700"
          >
            ▲
          </button>
          <div className="flex gap-1">
            <button
              onClick={() => stepSimulator(0, -0.00012)}
              className="w-9 h-9 bg-slate-800 rounded-lg hover:bg-slate-700"
            >
              ◀
            </button>
            <button
              onClick={() => stepSimulator(-0.00012, 0)}
              className="w-9 h-9 bg-slate-800 rounded-lg hover:bg-slate-700"
            >
              ▼
            </button>
            <button
              onClick={() => stepSimulator(0, 0.00012)}
              className="w-9 h-9 bg-slate-800 rounded-lg hover:bg-slate-700"
            >
              ▶
            </button>
          </div>
        </div>
      )}

      {/* Bottom Nearby Yeti Radar */}
      <div className="absolute bottom-4 left-4 right-4 z-10 bg-slate-900/95 backdrop-blur border border-slate-700 rounded-2xl p-3">
        <div className="text-xs font-semibold text-slate-300 mb-2">
          Nearby Public Yeti Spawns (Hourly Rotation)
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {spawns.map((s) => {
            const dist = playerCoords ? Math.round(getDistanceMeters(playerCoords, s)) : null;
            const inRange = dist !== null && dist <= CATCH_RADIUS_METERS;
            return (
              <button
                key={s.id}
                onClick={() => {
                  setSelectedYeti(s);
                  setCatchStep('idle');
                }}
                className={`shrink-0 text-left px-3 py-2 rounded-xl border transition ${
                  inRange
                    ? 'bg-cyan-950/80 border-cyan-400'
                    : 'bg-slate-800/80 border-slate-700'
                }`}
              >
                <div className="text-sm font-bold">{s.name}</div>
                <div className="text-[11px] text-slate-400">
                  {s.isPublicVerified ? `🌳 ${s.placeLabel}` : `📍 ${s.placeLabel}`}
                </div>
                <div className={`text-xs mt-1 font-mono ${inRange ? 'text-cyan-300' : 'text-slate-400'}`}>
                  {dist !== null ? `${dist}m away ${inRange ? '• IN RANGE' : ''}` : 'Locating...'}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Proximity Catch & ZK Proof Modal */}
      {selectedYeti && (
        <div className="absolute inset-0 z-20 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-cyan-500/40 rounded-3xl p-6 space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs uppercase tracking-wider text-cyan-400 font-semibold">
                  {selectedYeti.rarity} Spawn • {selectedYeti.placeLabel}
                </span>
                <h2 className="text-2xl font-bold mt-0.5">{selectedYeti.name}</h2>
              </div>
              <button
                onClick={() => setSelectedYeti(null)}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <div className="bg-slate-950 rounded-2xl p-4 text-center space-y-1 border border-slate-800">
              <div className="text-5xl">🦍❄️</div>
              <p className="text-xs text-slate-400 mt-2">
                Distance:{' '}
                <span className="font-mono text-white">
                  {selectedDistance !== null ? `${selectedDistance}m` : 'Unknown'}
                </span>{' '}
                (Must be ≤ {CATCH_RADIUS_METERS}m)
              </p>
            </div>

            {/* Optional EXIF-Stripped Walrus AR Snapshot */}
            <div className="space-y-1">
              <label className="block text-xs text-slate-300">
                Optional AR Snapshot (EXIF GPS stripped before Walrus upload)
              </label>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => setSnapshotFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-800 file:text-cyan-300"
              />
            </div>

            {errorMsg && (
              <p className="text-xs text-red-400 bg-red-950/60 p-2.5 rounded-xl border border-red-800">
                {errorMsg}
              </p>
            )}

            {catchStep === 'caught' && txDigest ? (
              <div className="bg-emerald-950/70 border border-emerald-500/50 rounded-2xl p-3 text-xs space-y-1">
                <p className="font-bold text-emerald-300">Yeti Caught Privately on Sui!</p>
                <p className="text-slate-300">
                  ZK Proximity Proof verified on-chain. Zero coordinates exposed.
                </p>
                <p className="font-mono text-[11px] text-emerald-200 break-all">
                  Tx: {txDigest}
                </p>
              </div>
            ) : (
              <button
                onClick={handleCatchYeti}
                disabled={
                  catchStep !== 'idle' ||
                  selectedDistance === null ||
                  selectedDistance > CATCH_RADIUS_METERS
                }
                className="w-full py-3 rounded-2xl font-bold text-sm bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                {catchStep === 'idle' && 'Generate ZK Proof & Catch Yeti'}
                {catchStep === 'proving_zk' && '1/3 Generating Groth16 ZK Proof locally...'}
                {catchStep === 'uploading_walrus' && '2/3 Stripping EXIF & Uploading to Walrus...'}
                {catchStep === 'minting_sui' && '3/3 Verifying ZK Proof on Sui...'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
```

---

## Part 4: Sui Move Smart Contract & Key Conversion Script

### 1. Sui Move Contract (`sources/go_yetis.move`)

Verifies the 128-byte compressed Arkworks Groth16 proof on-chain via `sui::groth16`, enforces single-use nullifiers against replay attacks, and mints the `CapturedYeti` NFT directly to the player.

```move
module go_yetis::go_yetis {
    use std::string::String;
    use sui::groth16;
    use sui::table::{Self, Table};
    use sui::event;

    const EInvalidZKProof: u64 = 0;
    const EProofAlreadyUsed: u64 = 1;
    const EInvalidPublicInputsLength: u64 = 2;

    public struct GameRegistry has key {
        id: UID,
        prepared_vk: groth16::PreparedVerifyingKey,
        used_nullifiers: Table<vector<u8>, bool>,
    }

    public struct CapturedYeti has key, store {
        id: UID,
        name: String,
        rarity: String,
        walrus_snapshot_blob_id: String,
        level: u64,
    }

    public struct YetiCaughtEvent has copy, drop {
        player: address,
        yeti_id: ID,
        name: String,
        rarity: String,
        walrus_blob_id: String,
    }

    /// Initialize registry with the 256-byte Arkworks-serialized Groth16 Verifying Key
    public entry fun init_registry(vk_bytes: vector<u8>, ctx: &mut TxContext) {
        let pvk = groth16::prepare_verifying_key(&groth16::bn254(), &vk_bytes);
        let registry = GameRegistry {
            id: object::new(ctx),
            prepared_vk: pvk,
            used_nullifiers: table::new(ctx),
        };
        transfer::share_object(registry);
    }

    /// Verify Groth16 proximity proof on-chain and mint CapturedYeti
    public entry fun catch_yeti(
        registry: &mut GameRegistry,
        proof_points_bytes: vector<u8>,
        public_inputs_bytes: vector<u8>,
        yeti_name: String,
        yeti_rarity: String,
        walrus_snapshot_blob_id: String,
        ctx: &mut TxContext
    ) {
        // Expect 6 public field elements * 32 bytes = 192 bytes
        // (nullifierHash, spawnLat, spawnLon, spawnId, cosLatScaled, maxDistSq)
        assert!(vector::length(&public_inputs_bytes) == 192, EInvalidPublicInputsLength);

        // 1. Extract the first 32 bytes (Poseidon nullifierHash)
        let mut nullifier = vector::empty<u8>();
        let mut i = 0;
        while (i < 32) {
            vector::push_back(&mut nullifier, *vector::borrow(&public_inputs_bytes, i));
            i = i + 1;
        };

        // 2. Prevent replay attacks
        assert!(!table::contains(&registry.used_nullifiers, nullifier), EProofAlreadyUsed);

        // 3. Verify Groth16 proof natively on Sui BN254
        let proof_points = groth16::proof_points_from_bytes(proof_points_bytes);
        let public_inputs = groth16::public_proof_inputs_from_bytes(public_inputs_bytes);

        let is_valid = groth16::verify_groth16_proof(
            &groth16::bn254(),
            &registry.prepared_vk,
            &public_inputs,
            &proof_points
        );
        assert!(is_valid, EInvalidZKProof);

        // 4. Mark nullifier spent and mint Yeti
        table::add(&mut registry.used_nullifiers, nullifier, true);

        let yeti = CapturedYeti {
            id: object::new(ctx),
            name: yeti_name,
            rarity: yeti_rarity,
            walrus_snapshot_blob_id,
            level: 1,
        };

        let yeti_id = object::id(&yeti);
        event::emit(YetiCaughtEvent {
            player: tx_context::sender(ctx),
            yeti_id,
            name: yeti.name,
            rarity: yeti.rarity,
            walrus_blob_id: yeti.walrus_snapshot_blob_id,
        });

        transfer::public_transfer(yeti, tx_context::sender(ctx));
    }
}
```

### 2. Node.js Verifying Key Serializer (`scripts/exportSuiVk.ts`)

Converts `snarkjs`'s `verification_key.json` into the exact hex string required when calling `go_yetis::init_registry` on Sui.

```typescript
import fs from 'fs';
import { bn254 } from '@noble/curves/bn254';

function serializeG1(pt: [string, string, string]): Uint8Array {
  const affine = bn254.G1.ProjectivePoint.fromAffine({
    x: BigInt(pt[0]),
    y: BigInt(pt[1]),
  });
  const raw = affine.toRawBytes(true);
  const le = raw.slice(1).reverse();
  if (raw[0] === 0x03) le[31] |= 0x80;
  return le;
}

function serializeG2(pt: [[string, string], [string, string], [string, string]]): Uint8Array {
  const affine = bn254.G2.ProjectivePoint.fromAffine({
    x: { c0: BigInt(pt[0][0]), c1: BigInt(pt[0][1]) },
    y: { c0: BigInt(pt[1][0]), c1: BigInt(pt[1][1]) },
  });
  const raw = affine.toRawBytes(true);
  const c1LE = raw.slice(1, 33).reverse();
  const c0LE = raw.slice(33, 65).reverse();
  const out = new Uint8Array(64);
  out.set(c0LE, 0);
  out.set(c1LE, 32);
  if (raw[0] === 0x03) out[63] |= 0x80;
  return out;
}

const vk = JSON.parse(fs.readFileSync('public/zk/verification_key.json', 'utf-8'));

// Arkworks VerifyingKey layout: alpha_g1 (32B) | beta_g2 (64B) | gamma_g2 (64B) | delta_g2 (64B) | u64_le(IC.length) (8B) | IC points (32B each)
const parts: Uint8Array[] = [
  serializeG1(vk.vk_alpha_1),
  serializeG2(vk.vk_beta_2),
  serializeG2(vk.vk_gamma_2),
  serializeG2(vk.vk_delta_2),
];

const icLenBuf = new Uint8Array(8);
new DataView(icLenBuf.buffer).setBigUint64(0, BigInt(vk.IC.length), true);
parts.push(icLenBuf);

for (const icPt of vk.IC) {
  parts.push(serializeG1(icPt));
}

const totalLen = parts.reduce((acc, p) => acc + p.length, 0);
const vkBytes = new Uint8Array(totalLen);
let offset = 0;
for (const p of parts) {
  vkBytes.set(p, offset);
  offset += p.length;
}

console.log('SUI_VK_HEX=0x' + Buffer.from(vkBytes).toString('hex'));
```

---

## Part 5: Walrus Sites Deployment & Verifiable Build Pipeline

### 1. Build & Compile Commands

```bash
# 1. Compile Circom circuit to WASM and R1CS
circom circuits/proximity.circom --r1cs --wasm --sym -o public/zk

# 2. Generate Groth16 proving & verification keys (Powers of Tau)
snarkjs groth16 setup public/zk/proximity.r1cs pot12_final.ptau public/zk/proximity_final.zkey
snarkjs zkey export verificationkey public/zk/proximity_final.zkey public/zk/verification_key.json

# 3. Export Arkworks hex Verifying Key for Sui Move `init_registry`
npx tsx scripts/exportSuiVk.ts

# 4. Deploy Sui Move contract & initialize registry on Testnet
sui move build
sui client publish --gas-budget 100000000
sui client call --package $PACKAGE_ID --module go_yetis --function init_registry --args $SUI_VK_HEX --gas-budget 50000000

# 5. Build static Next.js PWA bundle
pnpm run build
```

### 2. `ws-resources.json` (Strict CSP Allowing Overpass, Walrus & Sui Only)

```json
{
  "routes": {
    "/*": "/index.html"
  },
  "headers": {
    "/*": {
      "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'self' https://fullnode.testnet.sui.io https://publisher.walrus-testnet.walrus.space https://aggregator.walrus-testnet.walrus.space https://demotiles.maplibre.org https://overpass-api.de https://overpass.kumi.systems; img-src 'self' data: blob: https://aggregator.walrus-testnet.walrus.space; worker-src 'self' blob:;"
    }
  }
}
```

### 3. Publish to Walrus Sites & Reproducible Code Audit

The page is a static Vite build. Walrus Sites serve that directory. The browser calls the Sui fullnode over gRPC, the Walrus publisher or upload relay, and the aggregator. The static export directory is `web/out`, and `web/out/ws-resources.json` is the builder config. It is not uploaded.

```bash
site-builder --context=testnet deploy --epochs 5 web/out
```

The command prints a quilt patch id for each file and keeps the Sui site object. A later deploy deletes those ids and writes new ones. The object id does not change. The patch ids are the code. Compare the ids on the site object with the ids from the deploy you trust.

There is no public testnet portal. Mainnet browsing at `https://wal.app` needs a SuiNS name on the site object. The current README section "Host the site on Walrus" is the procedure.
