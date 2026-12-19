'use client';

import React, { useEffect, useState } from 'react';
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
        <section className="rixos-glass rounded-2xl p-4 text-center">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">Game Zone</h1>
          <p className="mt-1 text-xs text-slate-400">
            Casino provider integration is pending configuration. No real-money gaming is
            available while REAL_MONEY_OPERATIONS_ENABLED=false.
          </p>
          {loading ? (
            <p className="py-6 text-center text-xs text-slate-300">Checking Game Zone status…</p>
          ) : error ? (
            <p className="mt-3 text-xs text-rose-300">{error}</p>
          ) : (
            <>
              <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-2 text-center">
                <div className="rounded-xl bg-[#120d24]/90 p-3">
                  <div className="text-[10px] text-slate-400">Integration Status</div>
                  <div className="text-sm font-extrabold text-amber-300">
                    {data?.integrationStatus ?? 'PENDING_PROVIDER_CONFIG'}
                  </div>
                </div>
                <div className="rounded-xl bg-[#120d24]/90 p-3">
                  <div className="text-[10px] text-slate-400">Real Money Gaming</div>
                  <div className="text-sm font-extrabold text-white">
                    {data?.realMoneyEnabled ? 'ENABLED' : 'DISABLED'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled
                className="mt-4 cursor-not-allowed rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-6 py-2.5 text-xs font-bold text-white opacity-40"
              >
                Play — Coming Soon (Provider Pending)
              </button>
              <p className="mt-2 text-[11px] text-slate-500">
                Games will appear here once a provider is configured and real-money operations are
                formally approved.
              </p>
            </>
          )}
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
