"use client";

import { mysticImageSrc } from "../lib/mystic/collection";
import { YetiArt } from "./YetiArt";
import { explorerTxUrl } from "../lib/sui/config";
import { CATCH_RADIUS_METERS } from "../lib/zk/encode";
import type { YetiSpawn } from "../lib/spawns/types";
import type { ProofStatus } from "../hooks/usePreparedProof";

interface SpawnSheetProps {
  spawns: Array<YetiSpawn & { distance: number }>;
  selected: (YetiSpawn & { distance: number }) | null;
  loading: boolean;
  proofStatus: ProofStatus;
  proofError: string | null;
  catchError: string | null;
  catchState: "idle" | "photo" | "minting" | "caught";
  txDigest: string | null;
  photoName: string | null;
  photoUrl: string | null;
  note: string | null;
  onSelect: (spawn: YetiSpawn) => void;
  onClose: () => void;
  onCatch: () => void;
  onLook: () => void;
  onShare: () => void;
}

export function SpawnSheet(props: SpawnSheetProps) {
  const { selected } = props;
  const inRange = selected !== null && selected.distance <= CATCH_RADIUS_METERS;
  const busy = props.catchState === "photo" || props.catchState === "minting";

  const readyToMint = Boolean(props.photoName) && Boolean(selected?.detailsLoaded) && Boolean(selected?.mysticObjectId);
  let action = "Walk closer";
  if (!selected) action = "Pick a Yeti";
  else if (props.catchState === "caught") action = "Photo minted";
  else if (props.catchState === "photo") action = "Saving photo to Walrus…";
  else if (props.catchState === "minting") action = "Minting the photo…";
  else if (!inRange) action = "Walk closer";
  else if (!props.photoName) action = "Take a photo";
  else if (!selected.detailsLoaded) action = "Loading this Yeti…";
  else action = "Mint this public photo";

  return (
    <section className={`sheet${selected ? " is-open" : ""}`} aria-label="Nearby Yetis">
      {selected ? (
        <div className="sheet-detail cabinet">
          <div className="cabinet-yeti">
            {selected.imageUrl ? (
              <img
                className="yeti-still"
                src={mysticImageSrc(selected.imageUrl)}
                alt=""
                onError={(event) => {
                  event.currentTarget.src = "/yeti-faces/calm.png";
                }}
              />
            ) : (
              <YetiArt className="yeti-still" />
            )}
            <p className="pixel-name">[{selected.name}]</p>
            <p className="stat">RARITY: [{selected.rarity}]</p>
            <p className="stat">
              DISTANCE: [{Math.round(selected.distance)} M]
            </p>
            <p className="stat">{inRange ? "STATUS: [IN RANGE]" : `STATUS: [NEED ${CATCH_RADIUS_METERS} M]`}</p>
          </div>
          <div className="cabinet-panel">
          <div className="sheet-heading">
            <div>
              {selected.character ? <p className="place">{selected.character}</p> : null}
              <p className="place">
                {selected.isPublicVerified ? selected.placeLabel : "Not a confirmed public place"}
              </p>
            </div>
            <button type="button" className="text-button" onClick={props.onClose}>
              Close
            </button>
          </div>
          {props.proofStatus === "preparing" && inRange ? (
            <p className="status">Preparing a private proof on this phone…</p>
          ) : null}
          {props.proofStatus === "ready" && inRange ? (
            <p className="status ready">Proof ready. Photograph the Yeti, then mint the picture.</p>
          ) : null}
          <button type="button" className="text-button look" onClick={props.onLook}>
            Look at this Yeti
          </button>
          {props.photoName ? (
            <>
              {props.photoUrl ? <img className="photo-preview" src={props.photoUrl} alt="The photo to mint" /> : null}
              <p className="status">
                This picture will be public on Walrus. It can show the place and the people in it.
              </p>
              <button type="button" className="text-button look" onClick={props.onShare}>
                Share photo
              </button>
            </>
          ) : null}
          {props.proofError || props.catchError ? (
            <p className="error">{props.catchError || props.proofError}</p>
          ) : null}
          {props.note ? <p className="status">{props.note}</p> : null}
          {props.catchState === "caught" && props.txDigest ? (
            <a className="caught" href={explorerTxUrl(props.txDigest)} target="_blank" rel="noreferrer">
              Photo minted. View the transaction.
            </a>
          ) : (
            <button
              type="button"
              className="catch"
              disabled={busy || props.catchState === "caught" || !inRange || (Boolean(props.photoName) && !readyToMint)}
              onClick={props.photoName ? props.onCatch : props.onLook}
            >
              {action}
            </button>
          )}
          </div>
        </div>
      ) : (
        <p className="sheet-hint">
          {props.loading ? "Looking for public places nearby…" : "Mystic Yetis nearby. Tap one, then walk into the ring."}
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
            <img
              src={spawn.imageUrl ? mysticImageSrc(spawn.imageUrl) : "/yeti-faces/calm.png"}
              alt=""
              onError={(event) => {
                event.currentTarget.src = "/yeti-faces/calm.png";
              }}
            />
            <strong>{spawn.name}</strong>
            <span>{Math.round(spawn.distance)} m</span>
          </button>
        ))}
      </div>
    </section>
  );
}
