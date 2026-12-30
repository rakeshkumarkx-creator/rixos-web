'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay } from '@/lib/api';
import { incomeStatusLabel } from '@/lib/simple-labels';

interface DashboardSummary {
  members: { total: number; active: number; inactive: number; blocked: number };
  wallets: {
    todayInFundUsdt: string;
    totalInFundUsdt: string;
    todayPackagesUsdt: string;
    totalPackagesUsdt: string;
    totalPackagesCount: number;
    totalInWalletsUsdt: string;
  };
  incomes: {
    totalIncomeUsdt: string;
    personalRoiUsdt: string;
    directReferralUsdt: string;
    generationLevelUsdt: string;
    excellenceAwardUsdt: string;
    teamBusinessRewardUsdt: string;
    differentialIncomeUsdt: string;
    sameRankExtraUsdt: string;
    championPoolPayoutUsdt: string;
  };
  withdrawals: {
    todayGrossUsdt: string;
    todayNetUsdt: string;
    totalGrossUsdt: string;
    totalNetUsdt: string;
    totalDeductionUsdt: string;
    pendingCount: number;
  };
  dailyVolume: {
    today: { totalVolumeUsdt: string; stakes: number; clients: number };
    period14DaysUsdt: string;
    bestDay: { date: string; totalVolumeUsdt: string };
    allTime: { totalVolumeUsdt: string; stakes: number };
    days: Array<{ date: string; totalVolumeUsdt: string; stakes: number; clients: number }>;
  };
}

interface FundsSummary {
  totalDeposited: string;
  totalWithdrawn: string;
  totalUserMainBalances: string;
  pendingDepositsCount: number;
  pendingDepositsAmount: string;
  pendingWithdrawalsCount: number;
  pendingWithdrawalsAmount: string;
  treasuryBalance: string;
}

interface IncomeSummary {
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

interface RecentIncomeRow {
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

const STREAM_LABELS: Record<string, string> = {
  PERSONAL_ROI: 'Personal ROI',
  DIRECT_REFERRAL: 'Direct Referral',
  GENERATION_LEVEL: 'Generation Level',
  EXCELLENCE_AWARD: 'Excellence Award',
  TEAM_BUSINESS_REWARD: 'Team Business Reward',
  DIFFERENTIAL_INCOME: 'Differential Income',
  SAME_RANK_EXTRA_20: 'Same-Rank Extra',
  CHAMPION_POOL_PAYOUT: 'Champion Pool',
};

function downloadCsv(filename: string, rows: Array<Array<string | number | null | undefined>>) {
  const csv = rows
    .map((r) => r.map((c) => `"${String(c ?? '').replaceAll('"', '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AdminReportsPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [funds, setFunds] = useState<FundsSummary | null>(null);
  const [period, setPeriod] = useState<'all' | 'monthly' | 'daily'>('all');
  const [incomeSummary, setIncomeSummary] = useState<IncomeSummary | null>(null);
  const [recentIncome, setRecentIncome] = useState<RecentIncomeRow[]>([]);
  const [search, setSearch] = useState('');
  const [streamFilter, setStreamFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashRes, fundsRes, incRes, txRes] = await Promise.all([
        apiFetch<DashboardSummary>('/admin/dashboard-summary'),
        apiFetch<FundsSummary>('/admin/funds/summary'),
        apiFetch<IncomeSummary>(`/admin/income-reports/summary?period=${period}`),
        apiFetch<{ items?: RecentIncomeRow[] } | RecentIncomeRow[]>('/admin/income-reports/transactions?take=100'),
      ]);
      setSummary(dashRes);
      setFunds(fundsRes);
      setIncomeSummary(incRes);
      const list = Array.isArray(txRes) ? txRes : txRes?.items ?? [];
      setRecentIncome(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load reports right now.');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const streams = useMemo(() => {
    if (!incomeSummary) return [];
    const total = Number(incomeSummary.totalIncomeUsdt || 0);
    const items = [
      { key: 'PERSONAL_ROI', label: 'Personal ROI', amount: incomeSummary.personalRoiUsdt, tone: 'bg-emerald-400' },
      { key: 'DIRECT_REFERRAL', label: 'Direct Referral', amount: incomeSummary.directReferralUsdt, tone: 'bg-sky-400' },
      { key: 'GENERATION_LEVEL', label: 'Generation Level', amount: incomeSummary.generationLevelUsdt, tone: 'bg-indigo-400' },
      { key: 'EXCELLENCE_AWARD', label: 'Excellence Award', amount: incomeSummary.excellenceAwardUsdt, tone: 'bg-amber-400' },
      { key: 'TEAM_BUSINESS_REWARD', label: 'Team Business Reward', amount: incomeSummary.teamBusinessRewardUsdt, tone: 'bg-violet-400' },
      { key: 'DIFFERENTIAL_INCOME', label: 'Differential Income', amount: incomeSummary.differentialIncomeUsdt, tone: 'bg-fuchsia-400' },
      { key: 'SAME_RANK_EXTRA_20', label: 'Same-Rank Extra', amount: incomeSummary.sameRankExtraUsdt, tone: 'bg-rose-400' },
      { key: 'CHAMPION_POOL_PAYOUT', label: 'Champion Pool', amount: incomeSummary.championPoolPayoutUsdt, tone: 'bg-cyan-400' },
    ];
    return items.map((item) => {
      const val = Number(item.amount || 0);
      const share = total > 0 ? Math.min(100, (val / total) * 100) : 0;
      return { ...item, share };
    });
  }, [incomeSummary]);

  const filteredIncome = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recentIncome.filter((row) => {
      if (streamFilter !== 'ALL' && row.incomeType !== streamFilter) return false;
      if (!q) return true;
      return (
        String(row.memberUsername || '').toLowerCase().includes(q) ||
        String(row.memberReferralCode || '').toLowerCase().includes(q) ||
        String(row.downlineUsername || '').toLowerCase().includes(q) ||
        String(row.downlineReferralCode || '').toLowerCase().includes(q)
      );
    });
  }, [recentIncome, search, streamFilter]);

  return (
    <PortalShell requireAdmin>
      <div className="space-y-6">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300">Admin Reports</p>
          <h1 className="mt-1 text-2xl font-black text-white">Reports &amp; Money Flow</h1>
          <p className="mt-1 text-xs text-slate-400">
            Complete overview of platform members, deposits, payouts, and member-by-member income in plain English.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: 'all', label: 'All Time' },
                { key: 'monthly', label: 'This Month' },
                { key: 'daily', label: 'Today' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPeriod(opt.key)}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                  period === opt.key
                    ? 'bg-amber-400 text-slate-950'
                    : 'border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void loadReports()}
            disabled={loading}
            className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-bold text-white hover:bg-white/10 disabled:opacity-50"
          >
            {loading ? 'Refreshing...' : 'Refresh Reports'}
          </button>
        </div>

        {error && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        {/* Live Platform Summary */}
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-[#121622]/90 p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Members</div>
            <div className="mt-1 text-2xl font-black text-white">{summary?.members.total ?? 0}</div>
            <div className="mt-1 text-xs text-slate-400">
              {summary?.members.active ?? 0} active · {summary?.members.blocked ?? 0} blocked
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#121622]/90 p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Pending Deposits</div>
            <div className="mt-1 text-2xl font-black text-amber-300">
              {funds?.pendingDepositsCount ?? 0}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {formatUsdtDisplay(funds?.pendingDepositsAmount ?? '0')} USDT waiting
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#121622]/90 p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Pending Payouts</div>
            <div className="mt-1 text-2xl font-black text-sky-300">
              {funds?.pendingWithdrawalsCount ?? 0}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {formatUsdtDisplay(funds?.pendingWithdrawalsAmount ?? '0')} USDT waiting
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#121622]/90 p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Active Packages</div>
            <div className="mt-1 text-2xl font-black text-emerald-300">
              {formatUsdtDisplay(summary?.wallets.totalPackagesUsdt ?? '0')} USDT
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {summary?.wallets.totalPackagesCount ?? 0} active packages · Treasury {formatUsdtDisplay(funds?.treasuryBalance ?? '0')} USDT
            </div>
          </div>
        </section>

        {/* 8-Stream Income Breakdown */}
        <section className="rounded-3xl border border-white/10 bg-[#121622]/90 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-white">Income Distribution by Type</h2>
              <p className="text-xs text-slate-400">
                Total distributed ({period === 'all' ? 'All Time' : period === 'monthly' ? 'This Month' : 'Today'}):{' '}
                <span className="font-bold text-amber-300">
                  {formatUsdtDisplay(incomeSummary?.totalIncomeUsdt ?? '0')} USDT
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  downloadCsv(`rixos-income-summary-${period}.csv`, [
                    ['Income Type', 'Amount (USDT)', 'Share (%)'],
                    ...streams.map((s) => [s.label, s.amount, s.share.toFixed(2)]),
                    ['Total', incomeSummary?.totalIncomeUsdt ?? '0', '100.00'],
                  ]);
                }}
                className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-400/20"
              >
                Export Income CSV
              </button>
              <Link
                href="/admin/income"
                className="rounded-xl bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
              >
                Full Income Monitoring →
              </Link>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {streams.map((s) => (
              <div key={s.key} className="rounded-2xl border border-white/5 bg-black/30 p-3.5">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-bold text-white">{s.label}</span>
                  <span className="font-black text-slate-100">{formatUsdtDisplay(s.amount)} USDT</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div className={`h-full rounded-full ${s.tone}`} style={{ width: `${Math.max(2, s.share)}%` }} />
                </div>
                <div className="mt-1 text-right text-[11px] text-slate-400">{s.share.toFixed(1)}% of total</div>
              </div>
            ))}
          </div>
        </section>

        {/* Member-by-Member Income Monitoring (ID + Name) */}
        <section className="rounded-3xl border border-white/10 bg-[#121622]/90 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-white">All Income Monitoring (With Member ID &amp; Name)</h2>
              <p className="text-xs text-slate-400">
                Shows who received each income, their Member ID and Name, where it came from, and the exact amount. Click any member to open their full profile.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                downloadCsv('rixos-member-income-report.csv', [
                  ['Member ID', 'Member Name', 'Income Type', 'From Member ID', 'From Member Name', 'Amount (USDT)', 'Status', 'Date'],
                  ...filteredIncome.map((r) => [
                    r.memberReferralCode || r.memberId,
                    r.memberUsername || 'Member',
                    STREAM_LABELS[r.incomeType] || r.incomeType,
                    r.downlineReferralCode || '',
                    r.downlineUsername || '',
                    r.incomeAmount,
                    incomeStatusLabel(r.entryStatus),
                    r.transactionDate ? new Date(r.transactionDate).toLocaleString() : '',
                  ]),
                ]);
              }}
              className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-400/20"
            >
              Export Member Income CSV
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Member ID or Name..."
              className="min-w-[220px] flex-1 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
            <select
              value={streamFilter}
              onChange={(e) => setStreamFilter(e.target.value)}
              className="rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
            >
              <option value="ALL">All Income Types</option>
              {Object.entries(STREAM_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-3">Member (ID &amp; Name)</th>
                  <th className="py-2.5 pr-3">Income Type</th>
                  <th className="py-2.5 pr-3">Source Member</th>
                  <th className="py-2.5 pr-3 text-right">Amount</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredIncome.map((row) => (
                  <tr key={row.id} className="hover:bg-white/5">
                    <td className="py-2.5 pr-3">
                      <Link href={`/admin/members/${row.memberId}`} className="group block">
                        <span className="font-bold text-white group-hover:text-amber-300">
                          {row.memberUsername || 'Member'}
                        </span>
                        <span className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
                          {row.memberReferralCode || row.memberId}
                        </span>
                      </Link>
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-slate-200">
                      {STREAM_LABELS[row.incomeType] || row.incomeType}
                      {row.levelNumber ? ` (Level ${row.levelNumber})` : ''}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-300">
                      {row.downlineUsername ? (
                        <span>
                          {row.downlineUsername}{' '}
                          {row.downlineReferralCode && (
                            <span className="font-mono text-[10px] text-slate-400">
                              ({row.downlineReferralCode})
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-slate-500">System</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-bold text-emerald-300">
                      +{formatUsdtDisplay(row.incomeAmount)} USDT
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          row.entryStatus === 'CREDITED'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {incomeStatusLabel(row.entryStatus)}
                      </span>
                    </td>
                    <td className="py-2.5 text-slate-400">
                      {row.transactionDate ? new Date(row.transactionDate).toLocaleString() : '—'}
                    </td>
                  </tr>
                ))}
                {!filteredIncome.length && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-400">
                      {loading ? 'Loading member income records...' : 'No matching income records found.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* 14-Day Daily Volume & Payouts */}
        <section className="rounded-3xl border border-white/10 bg-[#121622]/90 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-white">14-Day Volume &amp; Payout Report</h2>
              <p className="text-xs text-slate-400">
                14-day total: <b className="text-white">{formatUsdtDisplay(summary?.dailyVolume.period14DaysUsdt ?? '0')} USDT</b> ·
                All-time payouts: <b className="text-white">{formatUsdtDisplay(summary?.withdrawals.totalNetUsdt ?? '0')} USDT</b>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                downloadCsv('rixos-14-day-volume.csv', [
                  ['Date', 'Volume (USDT)', 'Packages Started', 'Active Members'],
                  ...(summary?.dailyVolume.days || []).map((d) => [d.date, d.totalVolumeUsdt, d.stakes, d.clients]),
                ]);
              }}
              className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-400/20"
            >
              Export 14-Day Volume CSV
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3 text-right">Volume (USDT)</th>
                  <th className="py-2 pr-3 text-right">Packages Started</th>
                  <th className="py-2 text-right">Members</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {(summary?.dailyVolume.days || []).map((d) => (
                  <tr key={d.date} className="hover:bg-white/5">
                    <td className="py-2 pr-3 font-medium text-white">{d.date}</td>
                    <td className="py-2 pr-3 text-right font-bold text-amber-300">
                      {formatUsdtDisplay(d.totalVolumeUsdt)} USDT
                    </td>
                    <td className="py-2 pr-3 text-right text-slate-300">{d.stakes}</td>
                    <td className="py-2 text-right text-slate-300">{d.clients}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Quick Links */}
        <section className="grid gap-3 sm:grid-cols-2">
          <Link
            href="/admin/members"
            className="rounded-2xl border border-white/10 bg-[#121622]/90 p-4 transition hover:border-amber-400/40"
          >
            <div className="text-sm font-black text-white">Member Directory &amp; Full Profiles →</div>
            <div className="mt-1 text-xs text-slate-400">
              Open any member by ID or name to inspect their sponsor chain, directs, packages, and controls.
            </div>
          </Link>
          <Link
            href="/admin/champion-pool"
            className="rounded-2xl border border-white/10 bg-[#121622]/90 p-4 transition hover:border-amber-400/40"
          >
            <div className="text-sm font-black text-white">Champion Pool (100-Day) Report →</div>
            <div className="mt-1 text-xs text-slate-400">
              Check current pool balance, qualifiers, and payout release controls.
            </div>
          </Link>
        </section>
      </div>
    </PortalShell>
  );
}
