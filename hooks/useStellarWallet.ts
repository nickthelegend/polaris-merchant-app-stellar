// polaris-merchant-app/hooks/useStellarWallet.ts
'use client';
import { useState, useEffect, useCallback } from 'react';
import { connectFreighter, getStoredPublicKey, isFreighterInstalled, signXdr } from '@/lib/stellar/wallet';
import { createPolarisSDK } from '@/lib/stellar/polaris-sdk';

const sdk = createPolarisSDK();

export function useStellarWallet() {
  const [publicKey,    setPublicKey]    = useState<string | null>(null);
  const [isLoading,    setIsLoading]    = useState(false);
  const [error,        setError]        = useState<string | null>(null);
  const [hasFreighter, setHasFreighter] = useState<boolean | null>(null);

  useEffect(() => {
    isFreighterInstalled().then(setHasFreighter);
    getStoredPublicKey().then(setPublicKey);
  }, []);

  const connect = useCallback(async () => {
    setIsLoading(true); setError(null);
    try {
      const { publicKey } = await connectFreighter();
      setPublicKey(publicKey);
    } catch (e: any) { setError(e.message); }
    finally { setIsLoading(false); }
  }, []);

  const disconnect = useCallback(() => setPublicKey(null), []);

  // Sign an XDR transaction and submit it
  const executeTransaction = useCallback(async (unsignedXdr: string): Promise<string> => {
    if (!publicKey) throw new Error('Wallet not connected');
    const passphrase = process.env.NEXT_PUBLIC_NETWORK_PASSPHRASE!;
    const signedXdr = await signXdr(unsignedXdr, passphrase);
    return sdk.submitTx(signedXdr);
  }, [publicKey]);

  const shortKey = publicKey ? `${publicKey.slice(0, 6)}...${publicKey.slice(-4)}` : null;

  return { publicKey, shortKey, isConnected: !!publicKey, isLoading, error, hasFreighter, connect, disconnect, executeTransaction, sdk };
}
