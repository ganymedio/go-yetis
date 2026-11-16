"use client";

import { CATCH_RADIUS_METERS } from "../lib/zk/encode";
import type { YetiSpawn } from "../lib/spawns/types";
import type { ProofStatus } from "../hooks/usePreparedProof";
import { DEMO_LOCATIONS } from "../lib/geo/demoLocations";

interface SpawnSheetProps {
  spawns: Array<YetiSpawn & { distance: number }>;
  selected: (YetiSpawn & { distance: number }) | null;
  loading: boolean;
  simulator: boolean;
  proofStatus: ProofStatus;
  proofError: string | null;
  catchError: string | null;
  catchState: "idle" | "photo" | "minting" | "caught";
  txDigest: string | null;
  photoName: string | null;
  note: string | null;
  onSelect: (spawn: YetiSpawn) => void;
  onClose: () => void;
  onCatch: () => void;
  onPhoto: (file: File | null) => void;
  onWalk: (dLat: number, dLon: number) => void;
  onPlace: (id: string) => void;
}

const STEP = 0.00011;

export function SpawnSheet(props: SpawnSheetProps) {
  const { selected } = props;
  const inRange = selected !== null && selected.distance <= CATCH_RADIUS_METERS;
  const busy = props.catchState === "photo" || props.catchState === "minting";

  let action = "Walk closer";
  if (!selected) action = "Pick a Yeti";
  else if (props.catchState === "caught") action = "Caught";
  else if (props.catchState === "photo") action = "Saving photo…";
  else if (props.catchState === "minting") action = "Minting on Sui…";
  else if (props.proofStatus === "preparing") action = "Catch";
  else if (inRange) action = "Catch";

  return (
    <section className={`sheet${selected ? " is-open" : ""}`} aria-label="Nearby Yetis">
      {selected ? (
        <div className="sheet-detail">
          <div className="sheet-heading">
            <div>
              <p className={`rarity rarity-${selected.rarity.toLowerCase()}`}>{selected.rarity}</p>
              <h2>{selected.name}</h2>
              <p className="place">
                {selected.isPublicVerified ? selected.placeLabel : "Not a confirmed public place"}
              </p>
            </div>
            <button type="button" className="text-button" onClick={props.onClose}>
              Close
            </button>
          </div>
          <p className="distance">
            {Math.round(selected.distance)} m
            {inRange ? " · in range" : ` · need ${CATCH_RADIUS_METERS} m`}
          </p>
          {props.proofStatus === "preparing" && inRange ? (
            <p className="status">Preparing a private proof on this phone…</p>
          ) : null}
          {props.proofStatus === "ready" && inRange ? (
            <p className="status ready">Proof ready. Catch when you want.</p>
          ) : null}
          <label className="photo">
            Optional photo, stored on Walrus without location data
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(event) => props.onPhoto(event.target.files?.[0] ?? null)}
            />
            {props.photoName ? <span>{props.photoName}</span> : null}
          </label>
          {props.simulator ? (
            <div className="pad" aria-label="Walk simulator">
              <button type="button" onClick={() => props.onWalk(STEP, 0)} aria-label="Walk north">
                N
              </button>
              <div>
                <button type="button" onClick={() => props.onWalk(0, -STEP)} aria-label="Walk west">
                  W
                </button>
                <button type="button" onClick={() => props.onWalk(-STEP, 0)} aria-label="Walk south">
                  S
                </button>
                <button type="button" onClick={() => props.onWalk(0, STEP)} aria-label="Walk east">
                  E
                </button>
              </div>
            </div>
          ) : null}
          {props.proofError || props.catchError ? (
            <p className="error">{props.catchError || props.proofError}</p>
          ) : null}
          {props.note ? <p className="status">{props.note}</p> : null}
          {props.catchState === "caught" && props.txDigest ? (
            <a className="caught" href={`https://suiscan.xyz/testnet/tx/${props.txDigest}`} target="_blank" rel="noreferrer">
              Yeti caught. View the transaction.
            </a>
          ) : (
            <button
              type="button"
              className="catch"
              disabled={!inRange || busy || props.catchState === "caught"}
              onClick={props.onCatch}
            >
              {action}
            </button>
          )}
        </div>
      ) : (
        <p className="sheet-hint">
          {props.loading ? "Looking for public places nearby…" : "Yetis nearby. Tap one, then walk into the ring."}
        </p>
      )}
      <div className="spawn-row">
        {props.spawns.map((spawn) => (
          <button
            key={spawn.id}
            type="button"
            className={`spawn-chip${spawn.id === selected?.id ? " is-selected" : ""}${
              spawn.distance <= CATCH_RADIUS_METERS ? " in-range" : ""
            }`}
            onClick={() => props.onSelect(spawn)}
          >
            <strong>{spawn.name}</strong>
            <span>{Math.round(spawn.distance)} m</span>
          </button>
        ))}
      </div>
      {props.simulator && !selected ? (
        <div className="places">
          {DEMO_LOCATIONS.map((place) => (
            <button key={place.id} type="button" onClick={() => props.onPlace(place.id)}>
              {place.label}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
