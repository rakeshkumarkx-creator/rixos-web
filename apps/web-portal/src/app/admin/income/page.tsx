'use client';

import React, { useCallback, useState } from 'react';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';

interface SummaryRow {
  period: string;
  personalRoiUsdt: string;
  directReferralUsdt: string;
  generationLevelUsdt: string;
  excellenceAwardUsdt: string;
  teamBusinessRewardUsdt: string;
  differentialIncomeUsdt: string;
  sameRankExtraUsdt: string;
  championPoolPayoutUsdt: string;
  totalIncomeUsdt: string;
}

export default function AdminIncomeMonitoringPage() {
  const [userId, setUserId] = useState('');
  const [period, setPeriod] = useState<'daily' | 'monthly'>('monthly');
  const [rows, setRows] = useState<SummaryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ period, userId: userId.trim() });
      const res = await apiFetch<SummaryRow[]>(`/admin/income-reports/summary?${params.toString()}`);
      setRows(Array.isArray(res) ? res : []);
      setSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load income monitoring data.');
    } finally {
      setLoading(false);
    }
  }, [period, userId]);

  const totals = rows.length
    ? {
        personal: sumUsdt4(rows.map((r) => r.personalRoiUsdt)),
        direct: sumUsdt4(rows.map((r) => r.directReferralUsdt)),
        generation: sumUsdt4(rows.map((r) => r.generationLevelUsdt)),
        excellence: sumUsdt4(rows.map((r) => r.excellenceAwardUsdt)),
        team: sumUsdt4(rows.map((r) => r.teamBusinessRewardUsdt)),
        differential: sumUsdt4(rows.map((r) => r.differentialIncomeUsdt)),
        sameRank: sumUsdt4(rows.map((r) => r.sameRankExtraUsdt)),
        champion: sumUsdt4(rows.map((r) => r.championPoolPayoutUsdt)),
        total: sumUsdt4(rows.map((r) => r.totalIncomeUsdt)),
      }
    : null;

  const cards: Array<[string, string]> = totals
    ? [
        ['Personal ROI', totals.personal],
        ['Direct Referral', totals.direct],
        ['Generation Level', totals.generation],
        ['Excellence Award', totals.excellence],
        ['Team Business Reward', totals.team],
        ['Differential Income', totals.differential],
        ['Same Rank Extra 20%', totals.sameRank],
        ['Champion Pool Payout', totals.champion],
      ]
    : [];

  return (
    <PortalShell requireAdmin>
      <div className="space-y-4">
        <section className="rixos-glass rounded-2xl p-4">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">Income Monitoring</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Platform or per-member income by stream. Leave Member ID empty for platform-wide totals.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-[11px] text-slate-400">
              Member ID (optional)
              <input
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="UUID or empty for platform-wide"
                className="mt-1 block w-64 max-w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500"
              />
            </label>
            <div className="flex gap-2">
              {(['daily', 'monthly'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold capitalize ${
                    period === p
                      ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white'
                      : 'border border-purple-500/30 bg-[#120d24] text-slate-300'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => void run()}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
            >
              {loading ? 'Loading…' : 'Load'}
            </button>
          </div>
        </section>

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {totals && (
          <section className="rixos-glass rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">
                {userId.trim() ? `Member ${userId.trim().slice(0, 8)}…` : 'Platform-wide'} —{' '}
                {period === 'daily' ? 'Daily' : 'Monthly'} totals
              </h2>
              <span className="text-sm font-extrabold text-fuchsia-300">
                Total ${formatUsdtDisplay(totals.total)} USDT
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {cards.map(([label, amount]) => (
                <div key={label} className="rounded-xl bg-[#120d24]/90 p-3">
                  <div className="text-[10px] text-slate-400">{label}</div>
                  <div className="text-sm font-extrabold text-white">
                    ${formatUsdtDisplay(amount)} USDT
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {searched && !loading && rows.length === 0 && !error && (
          <p className="py-4 text-center text-xs text-slate-400">
            No credited income records for this selection.
          </p>
        )}
      </div>
    </PortalShell>
  );
}
