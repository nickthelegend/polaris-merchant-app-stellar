// polaris-merchant-app/app/layout.tsx
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { WalletButton } from '@/components/WalletButton';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Polaris Merchant',
  description: 'Polaris Protocol — Merchant Dashboard',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <nav className="fixed top-0 inset-x-0 z-50 flex items-center justify-between px-6 py-4 border-b border-white/10 bg-black/80 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold bg-gradient-to-r from-indigo-400 to-emerald-400 bg-clip-text text-transparent">
              Polaris Merchant
            </span>
          </div>
          <WalletButton />
        </nav>
        <main className="pt-20">
          {children}
        </main>
      </body>
    </html>
  );
}
