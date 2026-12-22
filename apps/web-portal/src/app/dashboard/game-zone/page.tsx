'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay } from '@/lib/api';

interface CasinoStatus {
  realMoneyEnabled: boolean;
  integrationStatus: string;
  sessions: Array<Record<string, unknown>>;
  transactions: Array<{
    id: string;
    txType: string;
    amount: string;
    status: string;
    createdAt: string;
  }>;
}

const GAME_PREVIEWS = [
  { title: 'Roulette Royale', tag: 'Live Table', tone: 'from-violet-600/30 to-purple-950/60 border-violet-400/35' },
  { title: 'RIXOS Slots', tag: 'Instant Spin', tone: 'from-violet-600/30 to-indigo-950/60 border-violet-400/35' },
  { title: 'Crash Arena', tag: 'Multiplier', tone: 'from-sky-600/30 to-blue-950/60 border-sky-400/35' },
  { title: 'Blackjack VIP', tag: 'Card Table', tone: 'from-violet-600/25 to-orange-950/60 border-violet-400/35' },
];

export default function MemberGameZonePage() {
  const [data, setData] = useState<CasinoStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<CasinoStatus>('/casino/status')
      .then(setData)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Unable to load Game Zone status.'),
      )
      .finally(() => setLoading(false));
  }, []);

  return (
    <PortalShell>
      <div className="space-y-4">
        {/* Hero Banner Card */}
        <section className="rixos-glass overflow-hidden rounded-2xl">
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/portal/assets/casino/rixos-casino-banner.png"
              alt="RIXOS Casino — Play Casino, Win Big, Anytime"
              className="block h-auto w-full object-cover"
            />
          </div>
          <div className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-violet-300">
                  RIXOS ENTERTAINMENT HUB
                </div>
                <h1 className="mt-0.5 text-lg font-black text-white sm:text-xl">Game Zone</h1>
              </div>
              <Link
                href="/dashboard"
                className="rounded-xl border border-purple-400/35 bg-[#120d26] px-3 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-900/30"
              >
                &larr; Back to Dashboard
              </Link>
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              Provider integration is gated until casino API credentials and real-money approval are configured.
            </p>

            {loading ? (
              <p className="py-6 text-center text-xs text-slate-300">Checking Game Zone status…</p>
            ) : error ? (
              <p className="mt-3 text-xs text-rose-300">{error}</p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-purple-400/25 bg-[#120d24]/90 p-3.5">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Integration Status</div>
                  <div className="mt-1 text-sm font-extrabold text-violet-300">
                    {data?.integrationStatus ?? 'PENDING_PROVIDER_CONFIG'}
                  </div>
                </div>
                <div className="rounded-xl border border-purple-400/25 bg-[#120d24]/90 p-3.5">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Real Money Gaming</div>
                  <div className="mt-1 text-sm font-extrabold text-white">
                    {data?.realMoneyEnabled ? 'ENABLED' : 'DISABLED (Safety Gate)'}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Game Lobby Preview Grid */}
        <section className="rixos-glass rounded-2xl p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white sm:text-base">Featured Lobby</h2>
            <span className="rounded-full border border-violet-400/40 bg-violet-500/15 px-2.5 py-0.5 text-[10px] font-bold text-violet-200">
              Provider Pending
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {GAME_PREVIEWS.map((game) => (
              <div
                key={game.title}
                className={`flex flex-col justify-between rounded-2xl border bg-gradient-to-br p-3.5 ${game.tone}`}
              >
                <div>
                  <span className="rounded-md bg-black/30 px-2 py-0.5 text-[10px] font-bold text-purple-200">
                    {game.tag}
                  </span>
                  <div className="mt-2 text-sm font-extrabold text-white">{game.title}</div>
                </div>
                <button
                  type="button"
                  disabled
                  className="mt-3 w-full cursor-not-allowed rounded-xl bg-white/10 py-1.5 text-[11px] font-bold text-slate-300 opacity-60"
                >
                  Coming Soon
                </button>
              </div>
            ))}
          </div>
        </section>

        {data && data.transactions.length > 0 && (
          <section className="rixos-glass rounded-2xl p-4">
            <h2 className="text-sm font-bold text-white">Recent Game Transactions</h2>
            <div className="mt-3 space-y-2">
              {data.transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="flex flex-col justify-between gap-1 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 sm:flex-row sm:items-center"
                >
                  <div className="text-[11px] text-slate-300">
                    <span className="font-bold text-white">{tx.txType}</span> · {tx.status} ·{' '}
                    {new Date(tx.createdAt).toLocaleString()}
                  </div>
                  <div className="text-xs font-extrabold text-white">
                    ${formatUsdtDisplay(tx.amount, 4)} USDT
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </PortalShell>
  );
}
