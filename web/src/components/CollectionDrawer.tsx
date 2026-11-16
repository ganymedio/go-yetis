"use client";

import type { OwnedYeti } from "../lib/sui/collection";
import { walrusBlobUrl } from "../lib/walrus/client";

interface CollectionDrawerProps {
  open: boolean;
  yetis: OwnedYeti[];
  loading: boolean;
  onClose: () => void;
}

export function CollectionDrawer({ open, yetis, loading, onClose }: CollectionDrawerProps) {
  if (!open) return null;
  return (
    <aside className="collection" aria-label="Caught Yetis">
      <div className="sheet-heading">
        <h2>Your Yetis</h2>
        <button type="button" className="text-button" onClick={onClose}>
          Close
        </button>
      </div>
      {loading ? <p className="status">Loading from Sui…</p> : null}
      {!loading && yetis.length === 0 ? (
        <p className="sheet-hint">Nothing caught yet. Walk into a ring and catch one.</p>
      ) : null}
      <ul>
        {yetis.map((yeti) => (
          <li key={yeti.objectId}>
            {yeti.walrusBlobId ? (
              <img src={walrusBlobUrl(yeti.walrusBlobId)} alt="" />
            ) : (
              <div className={`portrait rarity-${yeti.rarity.toLowerCase()}`} aria-hidden>
                Y
              </div>
            )}
            <div>
              <strong>{yeti.name}</strong>
              <span>
                {yeti.rarity} · level {yeti.level}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
