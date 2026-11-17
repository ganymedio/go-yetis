"use client";

import type { OwnedPhoto } from "../lib/sui/collection";
import { walrusBlobUrl } from "../lib/walrus/client";

interface CollectionDrawerProps {
  open: boolean;
  photos: OwnedPhoto[];
  loading: boolean;
  onClose: () => void;
}

export function CollectionDrawer({ open, photos, loading, onClose }: CollectionDrawerProps) {
  if (!open) return null;
  return (
    <aside className="collection" aria-label="Your photos">
      <div className="sheet-heading">
        <h2>Your photos</h2>
        <button type="button" className="text-button" onClick={onClose}>
          Close
        </button>
      </div>
      {loading ? <p className="status">Loading from Sui…</p> : null}
      {!loading && photos.length === 0 ? (
        <p className="sheet-hint">No photos yet. Walk to a Yeti and mint the picture.</p>
      ) : null}
      <ul>
        {photos.map((photo) => (
          <li key={photo.objectId}>
            {photo.walrusBlobId ? (
              <img src={walrusBlobUrl(photo.walrusBlobId)} alt="" />
            ) : (
              <div className={`portrait rarity-${photo.rarity.toLowerCase()}`} aria-hidden>
                Y
              </div>
            )}
            <div>
              <strong>{photo.name}</strong>
              <span>
                {photo.character ? `${photo.character} · ` : ""}
                {photo.rarity} · photo
              </span>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
