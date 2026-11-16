"use client";

import { useCurrentAccount, useSignAndExecuteTransaction } from "@mysten/dapp-kit";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import type { Transaction } from "@mysten/sui/transactions";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ensureGas } from "./faucet";
import { loadOrCreateGuest } from "./guestWallet";
import { getSuiClient } from "./client";

interface GameSessionValue {
  address: string | null;
  kind: "wallet" | "guest" | null;
  status: string | null;
  prepareGuest: () => Promise<void>;
  submit: (tx: Transaction) => Promise<string>;
}

const GameSessionContext = createContext<GameSessionValue | null>(null);

export function GameSessionProvider({ children }: { children: ReactNode }) {
  const account = useCurrentAccount();
  const { mutateAsync: signWithWallet } = useSignAndExecuteTransaction();
  const [guest, setGuest] = useState<Ed25519Keypair | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const prepareGuest = useCallback(async () => {
    const keypair = guest ?? loadOrCreateGuest();
    setGuest(keypair);
    const address = keypair.getPublicKey().toSuiAddress();
    setStatus("Requesting testnet SUI for the demo wallet…");
    try {
      await ensureGas(address);
      setStatus(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Faucet request failed";
      setStatus(message);
      throw error;
    }
  }, [guest]);

  const submit = useCallback(
    async (tx: Transaction) => {
      if (account) {
        const result = await signWithWallet({ transaction: tx });
        return result.digest;
      }
      const keypair = guest ?? loadOrCreateGuest();
      if (!guest) setGuest(keypair);
      const result = await getSuiClient().signAndExecuteTransaction({
        transaction: tx,
        signer: keypair,
      });
      return result.digest;
    },
    [account, guest, signWithWallet],
  );

  const value = useMemo<GameSessionValue>(() => {
    if (account) {
      return { address: account.address, kind: "wallet", status, prepareGuest, submit };
    }
    if (guest) {
      return {
        address: guest.getPublicKey().toSuiAddress(),
        kind: "guest",
        status,
        prepareGuest,
        submit,
      };
    }
    return { address: null, kind: null, status, prepareGuest, submit };
  }, [account, guest, prepareGuest, status, submit]);

  return <GameSessionContext.Provider value={value}>{children}</GameSessionContext.Provider>;
}

export function useGameSession(): GameSessionValue {
  const value = useContext(GameSessionContext);
  if (!value) throw new Error("useGameSession must be used inside GameSessionProvider");
  return value;
}
