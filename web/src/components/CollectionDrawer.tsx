"use client";

import type { OwnedPhoto } from "../lib/sui/collection";
import { getActiveNetwork } from "../lib/sui/activeNetwork";
import { photoPageUrl } from "../lib/walrus/client";

interface CollectionDrawerProps {
  open: boolean;
  photos: OwnedPhoto[];
  loading: boolean;
  error: string | null;
  onClose: () => void;
}

export function CollectionDrawer({ open, photos, loading, error, onClose }: CollectionDrawerProps) {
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
      {error ? <p className="error">{error}</p> : null}
      {!loading && !error && photos.length === 0 ? (
        <p className="sheet-hint">No photos yet. Walk to a Yeti and mint the picture.</p>
      ) : null}
      <ul>
        {photos.map((photo) => (
          <li key={photo.objectId}>
            <a href={photo.walrusBlobId ? photoPageUrl(photo.walrusBlobId, getActiveNetwork()) : undefined} target="_blank" rel="noreferrer">
              {photo.walrusBlobId ? (
                <img src={photoPageUrl(photo.walrusBlobId, getActiveNetwork())} alt="" />
              ) : (
                <div className={`portrait rarity-${photo.rarity.toLowerCase()}`} aria-hidden>
                  Y
                </div>
              )}
              <div>
                <strong>{photo.name}</strong>
                <span>View the photo</span>
              </div>
            </a>
          </li>
        ))}
      </ul>
    </aside>
  );
}
