"use client";

import { ErrorNote } from "./ErrorNote";
import { mysticArtSrc } from "../lib/mystic/collection";
import { photoPageUrl } from "../lib/walrus/client";
import { explorerTxUrl, suiConfig } from "../lib/sui/config";
import { CATCH_RADIUS_METERS } from "../lib/zk/encode";
import { formatFeet } from "../lib/geo/distance";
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
  photoBlobId: string | null;
  roughLocation: boolean;
  note: string | null;
  onSelect: (spawn: YetiSpawn) => void;
  onClose: () => void;
  onCatch: () => void;
  onLook: () => void;
  onShare: () => void;
}

export function SpawnSheet(props: SpawnSheetProps) {
  const { selected } = props;
  const inRange = selected !== null && !props.roughLocation && selected.distance <= CATCH_RADIUS_METERS;
  const busy = props.catchState === "photo" || props.catchState === "minting";

  const readyToMint = Boolean(props.photoName) && Boolean(selected?.detailsLoaded) && Boolean(selected?.mysticObjectId);
  let action = "Walk closer";
  if (!selected) action = "Pick a Yeti";
  else if (props.catchState === "caught") action = "Photo minted";
  else if (props.catchState === "photo") action = "Saving photo to Walrus…";
  else if (props.catchState === "minting") action = "Minting the photo…";
  else if (props.roughLocation) action = "Location too rough";
  else if (!inRange) action = "Walk closer";
  else if (!props.photoName) action = "Take a photo";
  else if (!selected.detailsLoaded) action = "Loading this Yeti…";
  else action = "Mint this public photo";

  return (
    <section className={`sheet${selected ? " is-open" : ""}`} aria-label="Nearby Yetis">
      {selected ? (
        <div className="sheet-detail cabinet">
          <div className="cabinet-yeti">
            <img className="yeti-still" src={mysticArtSrc(selected.mysticNumber)} alt="" />
            <div className="yeti-facts">
              <p className="pixel-name">[{selected.name}]</p>
              <p className="stat">RARITY: [{selected.rarity}]</p>
              <p className="stat">
                {props.roughLocation ? "DISTANCE: [TOO ROUGH]" : `DISTANCE: [${formatFeet(selected.distance)}]`}
              </p>
              <p className="stat">
                {props.roughLocation
                  ? "STATUS: [NEED PRECISE]"
                  : inRange
                    ? "STATUS: [IN RANGE]"
                    : `STATUS: [NEED ${formatFeet(CATCH_RADIUS_METERS)}]`}
              </p>
            </div>
            <button type="button" className="text-button" onClick={props.onClose}>
              Close
            </button>
          </div>
          <div className="cabinet-panel">
          {props.photoUrl ? (
            <div className="photo-stage">
              <img className="photo-preview" src={props.photoUrl} alt="The photo you took" />
            </div>
          ) : (
            <div className="panel-body">
              <div className="sheet-heading">
                <div>
                  {selected.character ? <p className="place">{selected.character}</p> : null}
                  <p className="place">
                    {selected.isPublicVerified ? selected.placeLabel : "Not a confirmed public place"}
                  </p>
                </div>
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
              {props.note ? <p className="status">{props.note}</p> : null}
            </div>
          )}
          <div className="panel-foot">
            {props.photoUrl && props.catchState !== "caught" ? (
              <p className="status">Minting publishes this picture on Walrus. Anyone can open it.</p>
            ) : null}
            {props.photoUrl ? (
              <button type="button" className="chip" onClick={props.onShare}>
                Share Photo
              </button>
            ) : null}
            {props.proofError || props.catchError ? (
              <ErrorNote message={props.catchError || props.proofError || ""} context={props.catchError ? "mint" : "proof"} />
            ) : null}
            {props.catchState === "caught" && props.txDigest ? (
              <div className="mint-success">
                <p className="mint-success-title">Photo minted</p>
                <p className="status">The picture is on Walrus. The Sui {suiConfig.network} page is the receipt, not the picture.</p>
                {props.photoBlobId ? (
                  <a className="caught" href={photoPageUrl(props.photoBlobId)} target="_blank" rel="noreferrer">
                    View the photo
                  </a>
                ) : null}
                <a className="photo-receipt" href={explorerTxUrl(props.txDigest)} target="_blank" rel="noreferrer">
                  View the transaction
                </a>
              </div>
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
        </div>
      ) : (
        <p className="sheet-hint">
          {props.loading
            ? "Looking for public places nearby…"
            : props.roughLocation
              ? "This location is too rough to walk up to a Yeti. Turn on Precise Location for this site."
              : "Mystic Yetis nearby. Tap one, then walk to it."}
        </p>
      )}
      {props.photoUrl ? null : (
      <div className="spawn-row">
        {props.spawns.map((spawn) => (
          <button
            key={spawn.id}
            type="button"
            className={`spawn-chip${spawn.id === selected?.id ? " is-selected" : ""}${
              !props.roughLocation && spawn.distance <= CATCH_RADIUS_METERS ? " in-range" : ""
            }`}
            onClick={() => props.onSelect(spawn)}
          >
            <img src={mysticArtSrc(spawn.mysticNumber)} alt="" />
            <strong>{spawn.name}</strong>
            {props.roughLocation ? null : <span>{formatFeet(spawn.distance)}</span>}
          </button>
        ))}
      </div>
      )}
    </section>
  );
}
