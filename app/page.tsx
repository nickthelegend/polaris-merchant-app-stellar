// polaris-merchant-app/app/page.tsx
'use client';
import { useState, useEffect } from 'react';
import { useStellarWallet } from '@/hooks/useStellarWallet';
import { displayToUsdc, usdcToDisplay } from '@/lib/stellar/polaris-sdk';
import type { Merchant } from '@/lib/stellar/polaris-sdk';
import { WalletButton } from '@/components/WalletButton';

const TOKEN = process.env.NEXT_PUBLIC_USDC_TOKEN!;

export default function MerchantHome() {
  const { publicKey, isConnected, executeTransaction, sdk } = useStellarWallet();

  const [merchant,    setMerchant]    = useState<Merchant | null>(null);
  const [poolBalance, setPoolBalance] = useState<bigint>(0n);
  const [loading,     setLoading]     = useState(false);
  const [txStatus,    setTxStatus]    = useState('');

  // Registration form
  const [regName, setRegName] = useState('');

  // Bill form
  const [billAmt,  setBillAmt]  = useState('');
  const [lastBill, setLastBill] = useState<string>('');

  // Load state on connect
  useEffect(() => {
    if (!publicKey) { setMerchant(null); return; }
    setLoading(true);
    Promise.all([
      sdk.getMerchant(publicKey),
      sdk.getPoolBalance(TOKEN),
    ]).then(([m, bal]) => {
      setMerchant(m);
      setPoolBalance(bal);
    }).finally(() => setLoading(false));
  }, [publicKey, sdk]);

  async function handleRegister() {
    if (!publicKey || !regName.trim()) return;
    setTxStatus('Building transaction...');
    try {
      const xdr = await sdk.buildRegisterMerchantTx(publicKey, regName.trim());
      setTxStatus('Sign in Freighter...');
      await executeTransaction(xdr);
      setTxStatus('✅ Registered!');
      const updated = await sdk.getMerchant(publicKey);
      setMerchant(updated);
    } catch (e: any) { setTxStatus(`❌ ${e.message}`); }
  }

  async function handleCreateBill() {
    if (!publicKey || !billAmt) return;
    const units = displayToUsdc(billAmt);
    setTxStatus('Building bill...');
    try {
      const { xdr, salt } = await sdk.buildCreateBillTx(publicKey, units, TOKEN);
      setTxStatus('Sign in Freighter...');
      const txHash = await executeTransaction(xdr);
      
      // Calculate bill hash for the checkout URL
      const billHash = sdk.calculateBillHash(publicKey, units, salt);
      setLastBill(billHash);
      
      setTxStatus('✅ Bill created!');
      setBillAmt('');
    } catch (e: any) { setTxStatus(`❌ ${e.message}`); }
  }

  if (!isConnected) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-6 px-4">
        <h1 className="text-3xl font-bold">Polaris Merchant Dashboard</h1>
        <p className="text-gray-400">Connect your Freighter wallet to manage your store</p>
        <WalletButton />
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
      {/* Protocol Stats */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-6">
        <h2 className="font-semibold mb-4 text-gray-300">Protocol Liquidity</h2>
        <p className="text-3xl font-bold font-mono">{usdcToDisplay(poolBalance)} <span className="text-lg text-gray-400">USDC</span></p>
      </div>

      {!merchant ? (
        /* Registration */
        <div className="rounded-xl border border-white/10 bg-white/5 p-6 space-y-4">
          <h2 className="font-semibold">Register your store</h2>
          <div className="flex gap-3">
            <input value={regName} onChange={e => setRegName(e.target.value)}
              placeholder="Store name"
              className="flex-1 bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500" />
            <button onClick={handleRegister} disabled={loading || !regName.trim()}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-sm font-medium">
              Register
            </button>
          </div>
          {txStatus && <p className="text-sm text-gray-400">{txStatus}</p>}
        </div>
      ) : (
        <>
          {/* Merchant Profile */}
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold">{merchant.name}</h2>
              <span className={`px-2 py-0.5 rounded text-xs ${merchant.active ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'}`}>
                {merchant.active ? 'Active' : 'Inactive'}
              </span>
            </div>
            <p className="text-sm text-gray-400">Total received: <span className="text-white font-mono">{usdcToDisplay(merchant.totalReceived)} USDC</span></p>
          </div>

          {/* Create Bill */}
          <div className="rounded-xl border border-white/10 bg-white/5 p-6 space-y-4">
            <h2 className="font-semibold">Create Payment Bill</h2>
            <div className="flex gap-3">
              <input type="number" value={billAmt} onChange={e => setBillAmt(e.target.value)}
                placeholder="Amount USDC (e.g. 250)"
                className="flex-1 bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500" />
              <button onClick={handleCreateBill} disabled={!billAmt}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-sm font-medium">
                Create Bill
              </button>
            </div>
            {txStatus && <p className="text-sm text-gray-400">{txStatus}</p>}
            {lastBill && (
              <div className="p-3 rounded-lg bg-indigo-500/10 border border-indigo-500/20 space-y-1">
                <p className="text-xs text-gray-400">Share this PayEase link with your customer:</p>
                <p className="text-xs font-mono text-indigo-400 break-all">{process.env.NEXT_PUBLIC_SHOPPING_APP_URL ?? 'http://localhost:3001'}/pay/{lastBill}</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
