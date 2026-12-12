"use client";

import { useCurrentAccount, useSignAndExecuteTransaction } from "@mysten/dapp-kit";
import type { Transaction } from "@mysten/sui/transactions";
import { toBase64 } from "@mysten/sui/utils";
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { getActiveNetwork } from "./activeNetwork";
import { transactionForAddressGas } from "./addressGas";
import { getSuiClient } from "./client";

interface GameSessionValue {
  address: string | null;
  status: string | null;
  submit: (tx: Transaction) => Promise<string>;
}

const GameSessionContext = createContext<GameSessionValue | null>(null);

export function GameSessionProvider({ children }: { children: ReactNode }) {
  const account = useCurrentAccount();
  const { mutateAsync: signWithWallet } = useSignAndExecuteTransaction({
    execute: async ({ bytes, signature }) => {
      const result = await getSuiClient().executeTransactionBlock({
        transactionBlock: bytes,
        signature,
        options: { showRawEffects: true },
      });
      const rawEffects = result.rawEffects ?? [];
      if (!result.digest || rawEffects.length === 0) {
        throw new Error("Sui did not return the transaction effects.");
      }
      return {
        digest: result.digest,
        rawEffects,
        effects: toBase64(Uint8Array.from(rawEffects)),
        bytes,
        signature,
      };
    },
  });

  const submit = useCallback(
    async (tx: Transaction) => {
      if (!account) throw new Error("Connect a wallet before minting the photo.");
      const prepared = await transactionForAddressGas(tx, account.address);
      const result = await signWithWallet({ transaction: prepared, chain: `sui:${getActiveNetwork()}` });
      return result.digest;
    },
    [account, signWithWallet],
  );

  const value = useMemo<GameSessionValue>(
    () => ({
      address: account?.address ?? null,
      status: null,
      submit,
    }),
    [account?.address, submit],
  );

  return <GameSessionContext.Provider value={value}>{children}</GameSessionContext.Provider>;
}

export function useGameSession(): GameSessionValue {
  const value = useContext(GameSessionContext);
  if (!value) throw new Error("useGameSession must be used inside GameSessionProvider");
  return value;
}
