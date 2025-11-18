'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ethers } from "ethers";
import { getBrowserProvider, targetChainId } from "@/lib/contracts";

type WalletContextValue = {
  address?: string;
  chainId?: number;
  provider: ethers.BrowserProvider | null;
  signer: ethers.JsonRpcSigner | null;
  connecting: boolean;
  error?: string;
  connect: () => Promise<void>;
  disconnect: () => void;
};

const WalletContext = createContext<WalletContextValue | undefined>(undefined);

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [signer, setSigner] = useState<ethers.JsonRpcSigner | null>(null);
  const [address, setAddress] = useState<string>();
  const [chainId, setChainId] = useState<number>();
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string>();

  const disconnect = useCallback(() => {
    setAddress(undefined);
    setSigner(null);
    setChainId(undefined);
    setError(undefined);
  }, []);

  const syncSigner = useCallback(
    async (nextProvider: ethers.BrowserProvider) => {
      const nextSigner = await nextProvider.getSigner();
      const nextAddress = await nextSigner.getAddress();
      const network = await nextProvider.getNetwork();
      setSigner(nextSigner);
      setAddress(nextAddress);
      setChainId(Number(network.chainId));
    },
    [],
  );

  const connect = useCallback(async () => {
    try {
      setConnecting(true);
      setError(undefined);
      const nextProvider = await getBrowserProvider();
      await nextProvider.send("eth_requestAccounts", []);
      setProvider(nextProvider);
      await syncSigner(nextProvider);
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Unable to connect wallet.");
      }
    } finally {
      setConnecting(false);
    }
  }, [syncSigner]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const ethereum = (window as any).ethereum;
    if (!ethereum) {
      return;
    }

    const handleAccountsChanged = (accounts: string[]) => {
      if (!accounts.length) {
        disconnect();
        return;
      }
      setAddress(accounts[0]);
    };

    const handleChainChanged = (hexId: string) => {
      setChainId(Number(BigInt(hexId)));
    };

    ethereum.on?.("accountsChanged", handleAccountsChanged);
    ethereum.on?.("chainChanged", handleChainChanged);

    return () => {
      ethereum.removeListener?.("accountsChanged", handleAccountsChanged);
      ethereum.removeListener?.("chainChanged", handleChainChanged);
    };
  }, [disconnect]);

  useEffect(() => {
    if (!chainId || chainId === targetChainId) {
      setError(undefined);
      return;
    }
    setError(`Switch to chain id ${targetChainId} to continue.`);
  }, [chainId]);

  const value = useMemo(
    () => ({
      address,
      chainId,
      provider,
      signer,
      connecting,
      error,
      connect,
      disconnect,
    }),
    [address, chainId, provider, signer, connecting, error, connect, disconnect],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error("useWallet must be used within WalletProvider");
  }
  return ctx;
}

