// polaris-merchant-app/lib/stellar/wallet.ts
'use client';
import {
  isConnected as freighterIsConnected,
  getPublicKey,
  signTransaction,
  setAllowed,
  getNetworkDetails,
} from '@stellar/freighter-api';

export interface WalletConnection {
  publicKey: string;
  network:   string;
}

export async function isFreighterInstalled(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const r = await freighterIsConnected();
    return !r.error && r.isConnected;
  } catch { return false; }
}

export async function connectFreighter(): Promise<WalletConnection> {
  const installed = await isFreighterInstalled();
  if (!installed) throw new Error('Freighter not installed. Install at https://freighter.app');

  const allowResult = await setAllowed();
  if (allowResult.error) throw new Error(`Connection denied: ${allowResult.error}`);

  const pkResult = await getPublicKey();
  if (pkResult.error) throw new Error(`Could not get public key: ${pkResult.error}`);

  const netResult = await getNetworkDetails();
  const network = netResult.error ? 'unknown' : netResult.networkPassphrase;

  return { publicKey: pkResult.publicKey, network };
}

export async function getStoredPublicKey(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  try {
    const conn = await freighterIsConnected();
    if (conn.error || !conn.isConnected) return null;
    const pk = await getPublicKey();
    return pk.error ? null : pk.publicKey;
  } catch { return null; }
}

export async function signXdr(xdr: string, networkPassphrase: string): Promise<string> {
  const result = await signTransaction(xdr, { networkPassphrase });
  if (result.error) throw new Error(`Signing failed: ${result.error}`);
  return result.signedTxXdr;
}
