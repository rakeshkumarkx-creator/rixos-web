'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';
import { incomeStatusLabel } from '@/lib/simple-labels';
import { AnimatedBar, AnimatedMoney } from '@/components/viz';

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

interface LedgerRow {
  id: string;
  transactionDate: string;
  incomeType: string;
  incomeAmount: string;
  entryStatus: string;
  roiPercentage: string | null;
  member: { id?: string; username: string; referralCode: string } | null;
  downline: { id?: string; username: string; referralCode: string } | null;
}

interface AllTxRow {
  id: string;
  incomeType: string;
  incomeAmount: string;
  entryStatus: string;
  transactionDate: string;
  memberId: string;
  memberUsername: string | null;
  memberReferralCode: string | null;
  downlineId: string | null;
  downlineUsername: string | null;
  downlineReferralCode: string | null;
  levelNumber: number | null;
}

interface LedgerResponse {
  incomeType: string;
  period: string;
  totals: {
    rows: number;
    earnedUsdt: string;
    creditedUsdt: string;
    blockedCount: number;
    blockedUsdt: string;
  };
  hasMore: boolean;
  rows: LedgerRow[];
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

  const [period, setPeriod] = useState<'daily' | 'monthly' | 'all'>('all');
  const [ledgerRows, setLedgerRows] = useState<LedgerRow[]>([]);
  const [ledgerTotals, setLedgerTotals] = useState<LedgerResponse['totals'] | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState<string | null>(null);
  const [ledgerHasMore, setLedgerHasMore] = useState(false);
  const [ledgerFrom, setLedgerFrom] = useState('');
  const [ledgerTo, setLedgerTo] = useState('');
  const [ledgerSearch, setLedgerSearch] = useState('');

  // All income in one list (all types) — who received, where from, how much.
  const [allRows, setAllRows] = useState<AllTxRow[]>([]);
  const [allType, setAllType] = useState('ALL');
  const [allSearch, setAllSearch] = useState('');
  const [allLoading, setAllLoading] = useState(false);
  const [allError, setAllError] = useState<string | null>(null);
  const [allHasMore, setAllHasMore] = useState(false);

  const loadAll = useCallback(async (reset: boolean) => {
    setAllLoading(true);
    setAllError(null);
    try {
      const qs = new URLSearchParams({ take: '50', skip: String(reset ? 0 : allRows.length) });
      if (allType !== 'ALL') qs.set('type', allType);
      const res = await apiFetch<AllTxRow[]>(`/admin/income-reports/transactions?${qs.toString()}`);
      const list = Array.isArray(res) ? res : [];
      setAllRows((prev) => (reset ? list : [...prev, ...list]));
      setAllHasMore(list.length >= 50);
    } catch (err) {
      setAllError(err instanceof Error ? err.message : 'Could not load the all-income list.');
    } finally {
      setAllLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allType]);

  useEffect(() => {
    void loadAll(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allType]);

  const allFiltered = useMemo(() => {
    const q = allSearch.trim().toLowerCase();
    if (!q) return allRows;
    return allRows.filter((r) =>
      [r.memberUsername, r.memberReferralCode, r.downlineUsername, r.downlineReferralCode]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [allRows, allSearch]);

  const loadLedger = async (offset: number) => {
    setLedgerLoading(true);
    setLedgerError(null);
    try {
      const qs = new URLSearchParams({
        incomeType: activeType,
        period,
        limit: '25',
        offset: String(offset),
      });
      if (ledgerFrom) qs.set('from', ledgerFrom);
      if (ledgerTo) qs.set('to', ledgerTo);
      if (ledgerSearch.trim()) qs.set('search', ledgerSearch.trim());
      const res = await apiFetch<LedgerResponse>(`/admin/income-reports/by-type/ledger?${qs.toString()}`);
      setLedgerTotals(res.totals);
      setLedgerHasMore(res.hasMore);
      setLedgerRows((prev) => (offset === 0 ? res.rows : [...prev, ...res.rows]));
      setLedgerOffset(offset);
    } catch (err) {
      setLedgerError(err instanceof Error ? err.message : 'Could not load the detail.');
    } finally {
      setLedgerLoading(false);
    }
  };

  const [ledgerOffset, setLedgerOffset] = useState(0);

  // Deep link from Reports/Control Room: /admin/income?type=PERSONAL_ROI
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const t = new URLSearchParams(window.location.search).get('type');
      if (t && INCOME_TYPES.some((x) => x.key === t) && t !== activeType) setActiveType(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadLedger(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeType, period]);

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

  // Auto-load platform totals on open / period change — Load button is only
  // needed for a specific member ID.
  useEffect(() => {
    if (!userId.trim()) void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period]);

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
      <div className="w-full min-w-0 space-y-4">
        <section className="rixos-glass rounded-2xl p-4">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">Income Monitoring</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            See totals for everyone, or enter one member to see only their income. Tap a member name to open their full page.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-[11px] text-slate-400">
              One member's income (optional)
              <input
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="Leave empty = total of all members"
                className="mt-1 block w-64 max-w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500"
              />
            </label>
            <div className="flex gap-2">
              {([['all', 'All Time'], ['monthly', 'Monthly'], ['daily', 'Daily']] as const).map(([p, label]) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                    period === p
                      ? 'bg-gradient-to-r from-violet-600 to-violet-600 text-white'
                      : 'border border-purple-500/30 bg-[#120d24] text-slate-300'
                  }`}
                >
                  {label}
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
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/[0.07] pt-3">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Jump to a section:</span>
            {[
              ['1 · Totals by Type', 'income-totals'],
              ['2 · All Income List', 'income-all-list'],
              ['3 · One Income Type', 'income-type-detail'],
            ].map(([label, target]) => (
              <button
                key={target}
                type="button"
                onClick={() => document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="min-h-9 rounded-full border border-purple-400/40 bg-purple-500/15 px-3 py-1.5 text-[11px] font-bold text-purple-100 transition hover:bg-purple-500/25 active:scale-[0.98]"
              >
                {label} &darr;
              </button>
            ))}
          </div>
        </section>

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {totals && (
          <section className="rixos-glass min-w-0 scroll-mt-24 rounded-2xl p-4" id="income-totals">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">
                1 · Total by Income Type — {period === 'daily' ? 'Today' : period === 'all' ? 'All Time' : 'This Month'}
                {userId.trim() ? ' (one member)' : ''}
              </h2>
              <span className="text-sm font-extrabold text-emerald-300">
                Total <AnimatedMoney value={totals.total} suffix="" durationMs={1100} /> USDT
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Every income type is its own line below. Tap a line to jump straight to that income's members and every credit (Section 3).</p>
            <div className="mt-3 space-y-1">
              {cards.map(([label, amount], idx) => {
                const typeKey =
                  label === 'Personal ROI' ? 'PERSONAL_ROI'
                  : label === 'Direct Referral' ? 'DIRECT_REFERRAL'
                  : label === 'Generation Level' ? 'GENERATION_LEVEL'
                  : label === 'Excellence Award' ? 'EXCELLENCE_AWARD'
                  : label === 'Team Business Reward' ? 'TEAM_BUSINESS_REWARD'
                  : label === 'Differential Income' ? 'DIFFERENTIAL_INCOME'
                  : label === 'Same Rank Extra 20%' ? 'SAME_RANK_EXTRA_20'
                  : 'CHAMPION_POOL_PAYOUT';
                const isActive = activeType === typeKey;
                const barColors = [
                  'bg-gradient-to-r from-emerald-500 to-green-400',
                  'bg-gradient-to-r from-sky-500 to-cyan-400',
                  'bg-gradient-to-r from-indigo-500 to-blue-500',
                  'bg-gradient-to-r from-amber-500 to-orange-500',
                  'bg-gradient-to-r from-violet-500 to-purple-500',
                  'bg-gradient-to-r from-teal-500 to-emerald-400',
                  'bg-gradient-to-r from-rose-500 to-red-400',
                  'bg-gradient-to-r from-yellow-500 to-amber-500',
                ];
                const share = Number(totals.total) > 0 ? (((Number(amount) || 0) / Number(totals.total)) * 100) : 0;
                const maxAmount = Math.max(1, ...cards.map(([, v]) => Number(v) || 0));
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      setActiveType(typeKey);
                      document.getElementById('income-type-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className={`block w-full rounded-xl px-2 py-2 text-left transition active:scale-[0.99] ${
                      isActive ? 'bg-violet-500/20 ring-1 ring-violet-400/50' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className={`font-bold ${isActive ? 'text-violet-200' : 'text-white'}`}>{label}</span>
                      <span className="font-black text-slate-100">
                        <AnimatedMoney value={amount} suffix="" decimals={2} durationMs={1100} />
                        <span className="ml-1.5 text-[10px] font-bold text-slate-400">{share.toFixed(1)}%</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white/[0.07]">
                      <AnimatedBar pct={Math.sqrt((Number(amount) || 0) / maxAmount) * 100} className={barColors[idx % barColors.length]} delayMs={idx * 110} />
                    </div>
                    <div className={`mt-0.5 text-[9px] font-black uppercase tracking-wider ${isActive ? 'text-violet-300' : 'text-slate-500'}`}>
                      {isActive ? 'Open below (Section 3)' : 'Tap to open its section'}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section className="rixos-glass min-w-0 scroll-mt-24 rounded-2xl p-4" id="income-all-list" aria-label="All income in one list">
          <h2 className="text-sm font-bold text-white">2 · All Income in One List — Who Received, Where From, How Much</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            One line for every income credit: first see <b className="text-slate-200">who received it</b>, then <b className="text-slate-200">where it came from</b> (which member's work), and <b className="text-slate-200">how much</b>.
            On mobile, scroll the table sideways to see everything. Tap a name to open that member's full page.
          </p>
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setAllType('ALL')}
              aria-pressed={allType === 'ALL'}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold transition active:scale-[0.97] ${
                allType === 'ALL'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white'
                  : 'border border-purple-500/30 bg-[#120d24] text-slate-300 hover:text-white'
              }`}
            >
              All Income
            </button>
            {INCOME_TYPES.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setAllType(t.key)}
                aria-pressed={allType === t.key}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold transition active:scale-[0.97] ${
                  allType === t.key
                    ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white'
                    : 'border border-purple-500/30 bg-[#120d24] text-slate-300 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <input
            value={allSearch}
            onChange={(e) => setAllSearch(e.target.value)}
            placeholder="Search by name or Referral ID (in the list below)…"
            className="mt-2 w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500 sm:max-w-sm"
          />
          {allError && (
            <div className="mt-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">{allError}</div>
          )}
          <div className="mt-3 overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead>
                <tr className="bg-[#120d24] text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="px-3 py-2.5 font-bold">When</th>
                  <th className="px-3 py-2.5 font-bold">Income Type</th>
                  <th className="px-3 py-2.5 font-bold">Who received</th>
                  <th className="px-3 py-2.5 font-bold">Where it came from</th>
                  <th className="px-3 py-2.5 text-right font-bold">How much</th>
                  <th className="px-3 py-2.5 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {allLoading && allRows.length === 0 ? (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">Loading income list…</td></tr>
                ) : allFiltered.length === 0 ? (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">No income found here. Try another name, or press Show more.</td></tr>
                ) : (
                  allFiltered.map((r) => (
                    <tr key={r.id} className="align-top transition hover:bg-white/[0.03]">
                      <td className="whitespace-nowrap px-3 py-2.5 text-slate-300">{new Date(r.transactionDate).toLocaleString()}</td>
                      <td className="px-3 py-2.5 font-bold text-white">
                        {INCOME_TYPES.find((t) => t.key === r.incomeType)?.label ?? r.incomeType}
                        {r.levelNumber ? <span className="block text-[10px] font-semibold text-slate-500">From Level {r.levelNumber}</span> : null}
                      </td>
                      <td className="px-3 py-2.5">
                        {r.memberId ? (
                          <Link href={`/admin/members/${r.memberId}`} className="font-bold text-white underline decoration-violet-400/40 underline-offset-2 hover:text-violet-200">
                            {r.memberUsername ?? 'Member'}
                          </Link>
                        ) : (
                          <span className="font-bold text-white">{r.memberUsername ?? 'Member'}</span>
                        )}
                        {r.memberReferralCode && <span className="block font-mono text-[10px] font-bold text-[#C084FC]">{r.memberReferralCode}</span>}
                      </td>
                      <td className="px-3 py-2.5 text-slate-300">
                        {r.incomeType === 'PERSONAL_ROI' ? (
                          'From own package'
                        ) : r.downlineUsername ? (
                          <>
                            {r.downlineId ? (
                              <Link href={`/admin/members/${r.downlineId}`} className="font-semibold text-slate-100 underline decoration-white/20 underline-offset-2 hover:text-violet-200">{r.downlineUsername}</Link>
                            ) : (
                              <span className="font-semibold text-slate-100">{r.downlineUsername}</span>
                            )}
                            {r.downlineReferralCode && <span className="block font-mono text-[10px] text-slate-500">{r.downlineReferralCode}</span>}
                            <span className="block text-[10px] text-slate-500">referred by them / from their downline</span>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className={`whitespace-nowrap px-3 py-2.5 text-right font-black ${r.entryStatus === 'BLOCKED' ? 'text-rose-300' : r.entryStatus === 'REVERSED' ? 'text-slate-400 line-through' : 'text-emerald-300'}`}>
                        +${formatUsdtDisplay(r.incomeAmount)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${r.entryStatus === 'CREDITED' ? 'border border-emerald-400/50 bg-emerald-500/15 text-emerald-200' : r.entryStatus === 'BLOCKED' ? 'border border-rose-400/50 bg-rose-500/15 text-rose-200' : 'border border-slate-400/40 bg-slate-500/15 text-slate-300'}`}>
                          {incomeStatusLabel(r.entryStatus)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {allHasMore && !allSearch.trim() && (
            <button
              type="button"
              disabled={allLoading}
              onClick={() => void loadAll(false)}
              className="mt-3 w-full rounded-xl border border-purple-400/40 bg-purple-500/15 px-4 py-2.5 text-xs font-bold text-purple-100 transition hover:bg-purple-500/25 disabled:opacity-40"
            >
              {allLoading ? 'Loading…' : 'Show more'}
            </button>
          )}
        </section>

        <section className="rixos-glass min-w-0 scroll-mt-24 rounded-2xl p-4" id="income-type-detail">
          <h2 className="text-sm font-bold text-white">
            3 · {INCOME_TYPES.find((t) => t.key === activeType)?.label ?? ''} — Members Who Received + Every Credit
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Every member who received {INCOME_TYPES.find((t) => t.key === activeType)?.label ?? ''} income ({period === 'daily' ? 'today' : period === 'all' ? 'all time' : 'this month'}).
            Tap a member name to open their full page — no need to sign in as them.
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
              No income received under this type in this period yet.
            </p>
          ) : (
            <div className="mt-2 divide-y divide-white/[0.06]">
              {typeRows.map((r) => (
                <Link key={r.memberId} href={`/admin/members/${r.memberId}`} className="flex items-center justify-between gap-3 py-2.5 text-xs transition hover:bg-white/[0.03]">
                  <span className="min-w-0">
                    <span className="truncate font-bold text-white underline decoration-violet-400/40 underline-offset-2">{r.username ?? `${r.memberId.slice(0, 8)}…`}</span>
                    {r.referralCode && (
                      <span className="ml-1.5 font-mono text-[10px] font-bold text-[#C084FC]">{r.referralCode}</span>
                    )}
                    <span className="block text-[10px] text-slate-500">
                      {r.entries} time{r.entries === 1 ? '' : 's'} received · full page &rsaquo;
                    </span>
                  </span>
                  <span className="shrink-0 font-black text-emerald-300">${formatUsdtDisplay(r.totalUsdt)} USDT</span>
                </Link>
              ))}
            </div>
          )}

          <div className="mt-5 border-t border-white/10 pt-4">
            <h3 className="text-sm font-bold text-white">Har Credit ki Detail</h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {INCOME_TYPES.find((t) => t.key === activeType)?.label ?? ''} income — every credit: who received, where from, how much. On mobile, scroll sideways.
            </p>
            {ledgerTotals && (
              <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
                <div className="rounded-xl bg-[#120d24]/90 p-3">
                  <div className="text-[10px] text-slate-400">Total Credits</div>
                  <div className="text-sm font-extrabold text-white">{ledgerTotals.rows}</div>
                </div>
                <div className="rounded-xl bg-[#120d24]/90 p-3">
                  <div className="text-[10px] text-slate-400">Total Generated (received + held)</div>
                  <div className="text-sm font-extrabold text-white">${formatUsdtDisplay(ledgerTotals.earnedUsdt)} USDT</div>
                </div>
                <div className="rounded-xl bg-[#120d24]/90 p-3">
                  <div className="text-[10px] text-slate-400">Total Received</div>
                  <div className="text-sm font-extrabold text-emerald-300">${formatUsdtDisplay(ledgerTotals.creditedUsdt)} USDT</div>
                </div>
                <div className="rounded-xl bg-[#120d24]/90 p-3">
                  <div className="text-[10px] text-slate-400">Total Held Back</div>
                  <div className="text-sm font-extrabold text-rose-300">
                    {ledgerTotals.blockedCount} · ${formatUsdtDisplay(ledgerTotals.blockedUsdt)}
                  </div>
                </div>
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="text-[11px] text-slate-400">
                From
                <input type="date" value={ledgerFrom} onChange={(e) => setLedgerFrom(e.target.value)} className="mt-1 block rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white" />
              </label>
              <label className="text-[11px] text-slate-400">
                To
                <input type="date" value={ledgerTo} onChange={(e) => setLedgerTo(e.target.value)} className="mt-1 block rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white" />
              </label>
              <label className="text-[11px] text-slate-400">
                Member
                <input value={ledgerSearch} onChange={(e) => setLedgerSearch(e.target.value)} placeholder="Name or Referral ID" className="mt-1 block w-52 max-w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500" />
              </label>
              <button
                type="button"
                disabled={ledgerLoading}
                onClick={() => void loadLedger(0)}
                className="rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 px-4 py-2 text-xs font-bold text-white transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
              >
                {ledgerLoading ? 'Searching…' : 'Search'}
              </button>
            </div>
            {ledgerError && (
              <div className="mt-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
                {ledgerError}
              </div>
            )}
            {ledgerLoading && ledgerRows.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-300">Loading…</p>
            ) : ledgerRows.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">No income found for this selection.</p>
            ) : (
              <>
                <div className="mt-3 overflow-x-auto rounded-xl border border-white/10">
                  <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-[#120d24] text-[10px] uppercase tracking-wider text-slate-400">
                        <th className="px-3 py-2.5 font-bold">When</th>
                        <th className="px-3 py-2.5 font-bold">Who Received</th>
                        <th className="px-3 py-2.5 font-bold">Where It Came From</th>
                        <th className="px-3 py-2.5 text-right font-bold">Total Received</th>
                        <th className="px-3 py-2.5 font-bold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {ledgerRows.map((r) => (
                        <tr key={r.id} className="align-top transition hover:bg-white/[0.03]">
                          <td className="whitespace-nowrap px-3 py-2.5 text-slate-300">{new Date(r.transactionDate).toLocaleString()}</td>
                          <td className="px-3 py-2.5">
                            {r.member?.id ? (
                              <Link href={`/admin/members/${r.member.id}`} className="font-bold text-white underline decoration-violet-400/40 underline-offset-2 hover:text-violet-200">
                                {r.member.username}
                              </Link>
                            ) : (
                              <span className="font-bold text-white">{r.member?.username ?? 'Member'}</span>
                            )}
                            {r.member?.referralCode && <span className="block font-mono text-[10px] font-bold text-[#C084FC]">{r.member.referralCode}</span>}
                          </td>
                          <td className="px-3 py-2.5 text-slate-300">
                            {r.incomeType === 'PERSONAL_ROI' ? (
                              'From own package'
                            ) : r.downline?.username ? (
                              <>
                                {r.downline.id ? (
                                  <Link href={`/admin/members/${r.downline.id}`} className="font-semibold text-slate-100 underline decoration-white/20 underline-offset-2 hover:text-violet-200">{r.downline.username}</Link>
                                ) : (
                                  <span className="font-semibold text-slate-100">{r.downline.username}</span>
                                )}
                                {r.downline.referralCode && <span className="block font-mono text-[10px] text-slate-500">{r.downline.referralCode}</span>}
                                <span className="block text-[10px] text-slate-500">referred by them / from their downline{r.roiPercentage ? ` · ${r.roiPercentage}%` : ''}</span>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className={`whitespace-nowrap px-3 py-2.5 text-right font-black ${r.entryStatus === 'BLOCKED' ? 'text-rose-300' : r.entryStatus === 'REVERSED' ? 'text-slate-400 line-through' : 'text-emerald-300'}`}>
                            +${formatUsdtDisplay(r.incomeAmount)}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${r.entryStatus === 'CREDITED' ? 'border border-emerald-400/50 bg-emerald-500/15 text-emerald-200' : r.entryStatus === 'BLOCKED' ? 'border border-rose-400/50 bg-rose-500/15 text-rose-200' : 'border border-slate-400/40 bg-slate-500/15 text-slate-300'}`}>
                              {incomeStatusLabel(r.entryStatus)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {ledgerHasMore && (
                  <button
                    type="button"
                    disabled={ledgerLoading}
                    onClick={() => void loadLedger(ledgerOffset + 25)}
                    className="mt-3 w-full rounded-xl border border-purple-400/40 bg-purple-500/15 px-4 py-2.5 text-xs font-bold text-purple-100 transition hover:bg-purple-500/25 disabled:opacity-40"
                  >
                    {ledgerLoading ? 'Loading…' : 'Show more'}
                  </button>
                )}
              </>
            )}
          </div>
        </section>

        {searched && !loading && rows.length === 0 && !error && (
          <p className="py-4 text-center text-xs text-slate-400">
            No income records found for this selection.
          </p>
        )}
      </div>
    </PortalShell>
  );
}
