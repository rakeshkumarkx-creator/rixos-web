'use client';

import React, { useCallback, useEffect, useState } from 'react';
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

interface ByTypeRow {
  memberId: string;
  username: string | null;
  referralCode: string | null;
  totalUsdt: string;
  entries: number;
}

const INCOME_TYPES: Array<{ key: string; label: string }> = [
  { key: 'PERSONAL_ROI', label: 'Personal ROI' },
  { key: 'DIRECT_REFERRAL', label: 'Direct Referral' },
  { key: 'GENERATION_LEVEL', label: 'Generation Level' },
  { key: 'EXCELLENCE_AWARD', label: 'Excellence Award' },
  { key: 'TEAM_BUSINESS_REWARD', label: 'Team Business Reward' },
  { key: 'DIFFERENTIAL_INCOME', label: 'Differential Income' },
  { key: 'SAME_RANK_EXTRA_20', label: 'Same Rank Extra' },
  { key: 'CHAMPION_POOL_PAYOUT', label: 'Champion Pool' },
];

export default function AdminIncomeMonitoringPage() {
  const [activeType, setActiveType] = useState('DIFFERENTIAL_INCOME');
  const [typeRows, setTypeRows] = useState<ByTypeRow[]>([]);
  const [typeLoading, setTypeLoading] = useState(false);
  const [typeError, setTypeError] = useState<string | null>(null);

  const [period, setPeriod] = useState<'daily' | 'monthly'>('monthly');

  useEffect(() => {
    let cancelled = false;
    setTypeLoading(true);
    setTypeError(null);
    apiFetch<ByTypeRow[]>(`/admin/income-reports/by-type?incomeType=${activeType}&period=${period}`)
      .then((d) => { if (!cancelled) setTypeRows(Array.isArray(d) ? d : []); })
      .catch((err) => { if (!cancelled) setTypeError(err instanceof Error ? err.message : 'Failed to load income by type.'); })
      .finally(() => { if (!cancelled) setTypeLoading(false); });
    return () => { cancelled = true; };
  }, [activeType, period]);

  const [userId, setUserId] = useState('');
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
                      ? 'bg-gradient-to-r from-violet-600 to-violet-600 text-white'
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
              className="rounded-xl bg-gradient-to-r from-violet-600 to-violet-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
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
              <span className="text-sm font-extrabold text-violet-300">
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

        <section className="rixos-glass rounded-2xl p-4">
          <h2 className="text-sm font-bold text-white">Income by Type — Member List</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Every member who received {INCOME_TYPES.find((t) => t.key === activeType)?.label ?? ''} income in the selected{' '}
            {period === 'daily' ? 'day' : 'month'} — no need to open accounts one by one.
          </p>
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
            {INCOME_TYPES.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveType(t.key)}
                aria-pressed={activeType === t.key}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold transition active:scale-[0.97] ${
                  activeType === t.key
                    ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white'
                    : 'border border-purple-500/30 bg-[#120d24] text-slate-300 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {typeError && (
            <div className="mt-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              {typeError}
            </div>
          )}
          {typeLoading ? (
            <p className="py-6 text-center text-xs text-slate-300">Loading members…</p>
          ) : typeRows.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">
              No credited income of this type in this period yet.
            </p>
          ) : (
            <div className="mt-2 divide-y divide-white/[0.06]">
              {typeRows.map((r) => (
                <div key={r.memberId} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <span className="truncate font-bold text-white">{r.username ?? `${r.memberId.slice(0, 8)}…`}</span>
                    {r.referralCode && (
                      <span className="ml-1.5 font-mono text-[10px] font-bold text-[#C084FC]">{r.referralCode}</span>
                    )}
                    <span className="block text-[10px] text-slate-500">
                      {r.entries} credit{r.entries === 1 ? '' : 's'}
                    </span>
                  </div>
                  <span className="shrink-0 font-black text-emerald-300">${formatUsdtDisplay(r.totalUsdt)} USDT</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {searched && !loading && rows.length === 0 && !error && (
          <p className="py-4 text-center text-xs text-slate-400">
            No credited income records for this selection.
          </p>
        )}
      </div>
    </PortalShell>
  );
}
