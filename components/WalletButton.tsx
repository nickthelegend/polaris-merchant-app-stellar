// polaris-merchant-app/components/WalletButton.tsx
'use client';
import { useStellarWallet } from '@/hooks/useStellarWallet';

export function WalletButton() {
  const { isConnected, shortKey, isLoading, error, hasFreighter, connect, disconnect } = useStellarWallet();

  if (hasFreighter === null) return (
    <div className="h-9 w-32 animate-pulse rounded-lg bg-white/10" />
  );

  if (hasFreighter === false) return (
    <a href="https://freighter.app" target="_blank" rel="noopener noreferrer"
      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-sm font-medium transition-colors">
      ⚠️ Install Freighter
    </a>
  );

  if (isConnected) return (
    <div className="flex items-center gap-2">
      <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/25 text-sm font-mono text-emerald-400">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
        {shortKey}
      </span>
      <button onClick={disconnect}
        className="px-3 py-1.5 rounded-lg text-xs text-gray-500 hover:text-white hover:bg-white/10 transition-colors">
        Disconnect
      </button>
    </div>
  );

  return (
    <div className="flex flex-col items-end gap-1">
      <button onClick={connect} disabled={isLoading}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-medium transition-colors">
        {isLoading ? '⟳ Connecting...' : '🌟 Connect Freighter'}
      </button>
      {error && <p className="text-xs text-red-400 max-w-[200px] text-right">{error}</p>}
    </div>
  );
}
