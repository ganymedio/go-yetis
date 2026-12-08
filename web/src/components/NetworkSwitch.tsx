"use client";

import { useSuiClientContext } from "@mysten/dapp-kit";
import { useEffect } from "react";
import type { SuiNetworkName } from "exifaway/networks";
import { rememberNetwork } from "../lib/sui/activeNetwork";

const NETWORKS: SuiNetworkName[] = ["testnet", "mainnet"];

export function NetworkSwitch() {
  const { network, selectNetwork } = useSuiClientContext();
  const active: SuiNetworkName = network === "mainnet" ? "mainnet" : "testnet";

  useEffect(() => {
    const saved = window.localStorage.getItem("go-yetis-network");
    if (saved === "testnet" || saved === "mainnet") {
      rememberNetwork(saved);
      if (saved !== active) selectNetwork(saved);
      return;
    }
    rememberNetwork(active);
  }, [active, selectNetwork]);

  function choose(next: SuiNetworkName) {
    window.localStorage.setItem("go-yetis-network", next);
    rememberNetwork(next);
    selectNetwork(next);
  }

  return (
    <div className="network-switch" role="group" aria-label="Sui network">
      {NETWORKS.map((name) => (
        <button key={name} type="button" className={`chip${name === active ? " is-on" : ""}`} onClick={() => choose(name)}>
          {name}
        </button>
      ))}
    </div>
  );
}
