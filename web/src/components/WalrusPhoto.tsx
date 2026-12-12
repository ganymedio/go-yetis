import { useSuiClientContext } from "@mysten/dapp-kit";
import { useEffect, useState, type ReactNode } from "react";
import { NETWORKS, type SuiNetworkName } from "exifaway/networks";

function useWalrusJpeg(blobId: string | null): { src: string | null; failed: boolean } {
  const { network } = useSuiClientContext();
  const name: SuiNetworkName = network === "mainnet" ? "mainnet" : "testnet";
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!blobId) return;
    let cancelled = false;
    let url: string | null = null;
    setSrc(null);
    setFailed(false);
    fetch(`${NETWORKS[name].aggregator}/v1/blobs/${encodeURIComponent(blobId)}`)
      .then((response) => {
        if (!response.ok) throw new Error("missing");
        return response.arrayBuffer();
      })
      .then((bytes) => {
        if (cancelled) return;
        url = URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
        setSrc(url);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [blobId, name]);

  return { src, failed };
}

export function ViewWalrusPhoto({ blobId }: { blobId: string }) {
  const { src, failed } = useWalrusJpeg(blobId);
  if (failed) return <p className="status">This photo is not on Walrus.</p>;
  if (!src) return <p className="status">Loading the photo from Walrus…</p>;
  return (
    <a className="caught" href={src} target="_blank" rel="noreferrer">
      View the photo
    </a>
  );
}

export function WalrusPhotoLink({ blobId, children }: { blobId: string; children: ReactNode }) {
  const { src, failed } = useWalrusJpeg(blobId);
  return (
    <a href={src ?? undefined} target="_blank" rel="noreferrer">
      {src ? <img src={src} alt="" /> : <div className="portrait" aria-hidden>{failed ? "!" : "…"}</div>}
      {children}
    </a>
  );
}
