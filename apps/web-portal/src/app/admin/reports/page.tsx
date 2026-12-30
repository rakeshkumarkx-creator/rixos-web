'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';
import { incomeStatusLabel } from '@/lib/simple-labels';
import { AnimatedBar, AnimatedMoney, AnimatedNumber, ProgressRing } from '@/components/viz';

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
  incomes: { totalIncomeUsdt: string };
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
  pendingDepositsCount: number;
  pendingDepositsAmount: string;
  pendingWithdrawalsCount: number;
  pendingWithdrawalsAmount: string;
  treasuryBalance: string;
}

interface IncomeSummaryRow {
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

const STREAMS: Array<{ key: string; label: string; field: keyof IncomeSummaryRow; barClass: string }> = [
  { key: 'PERSONAL_ROI', label: 'Personal ROI', field: 'personalRoiUsdt', barClass: 'bg-gradient-to-r from-emerald-500 to-green-400' },
  { key: 'DIRECT_REFERRAL', label: 'Direct Referral', field: 'directReferralUsdt', barClass: 'bg-gradient-to-r from-sky-500 to-cyan-400' },
  { key: 'GENERATION_LEVEL', label: 'Generation Level', field: 'generationLevelUsdt', barClass: 'bg-gradient-to-r from-indigo-500 to-blue-500' },
  { key: 'EXCELLENCE_AWARD', label: 'Excellence Award', field: 'excellenceAwardUsdt', barClass: 'bg-gradient-to-r from-amber-500 to-orange-500' },
  { key: 'TEAM_BUSINESS_REWARD', label: 'Team Business Reward', field: 'teamBusinessRewardUsdt', barClass: 'bg-gradient-to-r from-violet-500 to-purple-500' },
  { key: 'DIFFERENTIAL_INCOME', label: 'Differential Income', field: 'differentialIncomeUsdt', barClass: 'bg-gradient-to-r from-teal-500 to-emerald-400' },
  { key: 'SAME_RANK_EXTRA_20', label: 'Same-Rank Extra', field: 'sameRankExtraUsdt', barClass: 'bg-gradient-to-r from-rose-500 to-red-400' },
  { key: 'CHAMPION_POOL_PAYOUT', label: 'Champion Pool', field: 'championPoolPayoutUsdt', barClass: 'bg-gradient-to-r from-yellow-500 to-amber-500' },
];

const STREAM_LABELS: Record<string, string> = Object.fromEntries(STREAMS.map((s) => [s.key, s.label]));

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

function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-300">{children}</span>
      <span className="h-px flex-1 bg-white/10" />
      {right}
    </div>
  );
}

function sharePct(part: string | number, whole: string | number): number {
  const w = Number(whole) || 0;
  if (w <= 0) return 0;
  return Math.min(100, Math.max(0, ((Number(part) || 0) / w) * 100));
}

type Period = 'all' | 'monthly' | 'daily';

export default function AdminReportsPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [funds, setFunds] = useState<FundsSummary | null>(null);
  const [period, setPeriod] = useState<Period>('all');
  const [incomeRows, setIncomeRows] = useState<IncomeSummaryRow[]>([]);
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
        apiFetch<FundsSummary>('/admin/funds/summary').catch(() => null),
        apiFetch<IncomeSummaryRow[]>(`/admin/income-reports/summary?period=${period}`).catch(() => [] as IncomeSummaryRow[]),
        apiFetch<RecentIncomeRow[]>('/admin/income-reports/transactions?take=100').catch(() => [] as RecentIncomeRow[]),
      ]);
      setSummary(dashRes);
      setFunds(fundsRes);
      setIncomeRows(Array.isArray(incRes) ? incRes : []);
      setRecentIncome(Array.isArray(txRes) ? txRes : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the report. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const periodTotal = sumUsdt4(incomeRows.map((r) => r.totalIncomeUsdt));
  const streams = useMemo(() => {
    const total = Number(periodTotal) || 0;
    return STREAMS.map((s) => {
      const amount = sumUsdt4(incomeRows.map((r) => String(r[s.field] ?? '0')));
      const val = Number(amount) || 0;
      return { ...s, amount, share: total > 0 ? (val / total) * 100 : 0 };
    });
  }, [incomeRows, periodTotal]);
  const streamMax = Math.max(1, ...streams.map((s) => Number(s.amount) || 0));

  const filteredIncome = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recentIncome.filter((row) => {
      if (streamFilter !== 'ALL' && row.incomeType !== streamFilter) return false;
      if (!q) return true;
      return [row.memberUsername, row.memberReferralCode, row.downlineUsername, row.downlineReferralCode]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [recentIncome, search, streamFilter]);

  const flowSteps = summary
    ? [
        { n: 1, label: 'Deposit', value: summary.wallets.totalInFundUsdt, note: `Today $${formatUsdtDisplay(summary.wallets.todayInFundUsdt)}`, href: '/admin/finance' },
        { n: 2, label: 'Package', value: summary.wallets.totalPackagesUsdt, note: `${summary.wallets.totalPackagesCount} packages`, href: '/admin/members' },
        { n: 3, label: 'Income', value: summary.incomes.totalIncomeUsdt, note: 'All income types', href: '/admin/income' },
        { n: 4, label: 'Member wallets', value: summary.wallets.totalInWalletsUsdt, note: 'Main + Earning', href: '/admin/members' },
        { n: 5, label: 'Withdrawn', value: summary.withdrawals.totalNetUsdt, note: `Cut $${formatUsdtDisplay(summary.withdrawals.totalDeductionUsdt)} (5% + 5%)`, href: '/admin/finance' },
      ]
    : [];

  const daysAsc = [...(summary?.dailyVolume.days ?? [])].reverse();
  const dayMax = Math.max(1, ...daysAsc.map((d) => Number(d.totalVolumeUsdt) || 0));

  return (
    <PortalShell requireAdmin>
      <div className="space-y-5">
        <section className="rixos-glass rounded-2xl p-4">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">Reports — Money Flow</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Where the money went, who earned what and from whom — everything in pictures and simple words. Tap any bar, circle or name to open that full section.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {([['all', 'All Time'], ['monthly', 'This Month'], ['daily', 'Today']] as Array<[Period, string]>).map(([p, label]) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                aria-pressed={period === p}
                className={`min-h-10 rounded-xl px-4 py-2 text-xs font-bold transition active:scale-[0.98] ${
                  period === p
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white'
                    : 'border border-purple-500/30 bg-[#120d24] text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void loadReports()}
              disabled={loading}
              className="min-h-10 rounded-xl border border-purple-400/40 bg-purple-500/15 px-4 py-2 text-xs font-bold text-purple-100 transition hover:bg-purple-500/25 disabled:opacity-40"
            >
              {loading ? 'Loading…' : 'Refresh'}
            </button>
          </div>
        </section>

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">{error}</div>
        )}

        {loading && !summary ? (
          <div className="grid grid-cols-2 gap-2" aria-label="Loading report">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-3xl border border-purple-500/20 bg-purple-950/25" />
            ))}
            <p className="col-span-full py-2 text-center text-xs text-slate-400">Loading your report…</p>
          </div>
        ) : summary ? (
          <>
            {/* Money flow circles */}
            <section aria-label="Money flow">
              <SectionTitle>Money Flow — Where It Goes</SectionTitle>
              <div className="wo-admin-card overflow-x-auto rounded-3xl p-4">
                <div className="flex min-w-[520px] items-start justify-between gap-1">
                  {flowSteps.map((s, i) => (
                    <React.Fragment key={s.n}>
                      <Link href={s.href} className="group flex w-[100px] shrink-0 flex-col items-center text-center">
                        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-purple-700 text-lg font-black text-white shadow-md shadow-purple-900/50 ring-2 ring-purple-400/30 transition group-hover:scale-105">{s.n}</span>
                        <span className="mt-2 text-[11px] font-bold text-slate-200">{s.label}</span>
                        <span className="text-sm font-black text-amber-200"><AnimatedMoney value={s.value} suffix="" decimals={0} durationMs={1100} /></span>
                        <span className="text-[10px] leading-snug text-slate-500">{s.note}</span>
                      </Link>
                      {i < flowSteps.length - 1 && <span className="mt-5 shrink-0 text-xl font-black text-purple-400/70" aria-hidden="true">&rsaquo;</span>}
                    </React.Fragment>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-slate-500">On withdrawal: member receives 90%, company 5%, Champion Pool 5%.</p>
              </div>
            </section>

            {/* Rings + waiting money */}
            <section aria-label="Key numbers">
              <SectionTitle>Key Numbers</SectionTitle>
              <div className="wo-admin-card rounded-3xl p-4">
                <div className="grid grid-cols-3 items-start justify-items-center gap-2 text-center">
                  <div>
                    <ProgressRing pct={sharePct(summary.members.active, summary.members.total)} size={104} stroke={10} gradientId="rep-active" from="#8b5cf6" to="#6d28d9">
                      <span className="text-base font-black text-white"><AnimatedNumber value={sharePct(summary.members.active, summary.members.total)} suffix="%" /></span>
                    </ProgressRing>
                    <div className="mt-1 text-[9px] font-bold uppercase tracking-widest text-slate-400">Members<br />login active</div>
                  </div>
                  <div>
                    <ProgressRing pct={sharePct(summary.withdrawals.totalNetUsdt, summary.withdrawals.totalGrossUsdt)} size={104} stroke={10} gradientId="rep-paid" from="#10b981" to="#059669">
                      <span className="text-base font-black text-white"><AnimatedNumber value={sharePct(summary.withdrawals.totalNetUsdt, summary.withdrawals.totalGrossUsdt)} suffix="%" /></span>
                    </ProgressRing>
                    <div className="mt-1 text-[9px] font-bold uppercase tracking-widest text-slate-400">Paid to members<br />of requested</div>
                  </div>
                  <div>
                    <ProgressRing pct={sharePct(summary.withdrawals.totalNetUsdt, summary.wallets.totalInFundUsdt)} size={104} stroke={10} gradientId="rep-deposit" from="#f59e0b" to="#ea580c">
                      <span className="text-base font-black text-white"><AnimatedNumber value={sharePct(summary.withdrawals.totalNetUsdt, summary.wallets.totalInFundUsdt)} suffix="%" /></span>
                    </ProgressRing>
                    <div className="mt-1 text-[9px] font-bold uppercase tracking-widest text-slate-400">Paid out<br />of deposits</div>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Link href="/admin/finance" className="flex min-h-12 items-center justify-between gap-2 rounded-2xl bg-black/40 px-4 py-3 transition hover:bg-black/60">
                    <span className="text-xs font-bold text-slate-300">Deposits waiting to check</span>
                    <span className="text-sm font-black text-amber-300">
                      <AnimatedNumber value={funds?.pendingDepositsCount ?? 0} /> · ${formatUsdtDisplay(funds?.pendingDepositsAmount ?? '0')}
                    </span>
                  </Link>
                  <Link href="/admin/finance" className="flex min-h-12 items-center justify-between gap-2 rounded-2xl bg-black/40 px-4 py-3 transition hover:bg-black/60">
                    <span className="text-xs font-bold text-slate-300">Withdrawals waiting to pay</span>
                    <span className="text-sm font-black text-sky-300">
                      <AnimatedNumber value={summary.withdrawals.pendingCount} /> · ${formatUsdtDisplay(funds?.pendingWithdrawalsAmount ?? '0')}
                    </span>
                  </Link>
                  <div className="flex min-h-12 items-center justify-between gap-2 rounded-2xl bg-black/40 px-4 py-3">
                    <span className="text-xs font-bold text-slate-300">Members total</span>
                    <span className="text-sm font-black text-white">
                      <AnimatedNumber value={summary.members.total} /> <span className="text-[10px] font-semibold text-slate-400">({summary.members.active} active · {summary.members.blocked} withdrawal blocked)</span>
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Income by type — animated bars */}
            <section aria-label="Income by type">
              <SectionTitle
                right={
                  <button
                    type="button"
                    onClick={() => downloadCsv(`income-summary-${period}.csv`, [
                      ['Income Type', 'Amount (USDT)', 'Share (%)'],
                      ...streams.map((s) => [s.label, s.amount, s.share.toFixed(2)]),
                      ['Total', periodTotal, '100.00'],
                    ])}
                    className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-[10px] font-bold text-amber-200 transition hover:bg-amber-500/20"
                  >
                    Download list
                  </button>
                }
              >
                Income by Type — {period === 'all' ? 'All Time' : period === 'monthly' ? 'This Month' : 'Today'}
              </SectionTitle>
              <div className="wo-admin-card rounded-3xl p-4">
                <p className="text-xs text-slate-400">
                  Total income: <span className="text-base font-black text-emerald-300"><AnimatedMoney value={periodTotal} suffix="" durationMs={1100} /></span> USDT
                  <span className="text-slate-500"> — tap any line to see every member of that income.</span>
                </p>
                <div className="mt-4 space-y-3">
                  {streams.map((s, i) => (
                    <Link key={s.key} href={`/admin/income?type=${s.key}`} className="block rounded-xl px-2 py-1.5 transition hover:bg-white/[0.04]">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-bold text-white">{s.label}</span>
                        <span className="font-black text-slate-100">
                          <AnimatedMoney value={s.amount} suffix="" decimals={2} durationMs={1100} />
                          <span className="ml-1.5 text-[10px] font-bold text-slate-400">{s.share.toFixed(1)}%</span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white/[0.07]">
                        <AnimatedBar pct={Math.sqrt((Number(s.amount) || 0) / streamMax) * 100} className={s.barClass} delayMs={i * 110} />
                      </div>
                    </Link>
                  ))}
                </div>
                <Link href="/admin/income" className="mt-3 inline-block text-xs font-bold text-amber-300 hover:underline">Open full income monitoring &rsaquo;</Link>
              </div>
            </section>

            {/* All income table */}
            <section aria-label="All income list">
              <SectionTitle
                right={
                  <button
                    type="button"
                    onClick={() => downloadCsv('member-income-report.csv', [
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
                    ])}
                    className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-[10px] font-bold text-amber-200 transition hover:bg-amber-500/20"
                  >
                    Download list
                  </button>
                }
              >
                All Income — Who Received, Where From, How Much
              </SectionTitle>
              <div className="wo-admin-card rounded-3xl p-4">
                <p className="text-xs text-slate-400">
                  Latest 100 income credits. On mobile, scroll the table sideways. Tap a name to open that member's full page.
                </p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by name or Referral ID…"
                    className="min-h-11 flex-1 rounded-xl border border-purple-500/30 bg-slate-950/70 px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500"
                  />
                  <select
                    value={streamFilter}
                    onChange={(e) => setStreamFilter(e.target.value)}
                    aria-label="Filter by income type"
                    className="min-h-11 rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2.5 text-xs text-white"
                  >
                    <option value="ALL">All Income Types</option>
                    {STREAMS.map((s) => (
                      <option key={s.key} value={s.key}>{s.label}</option>
                    ))}
                  </select>
                </div>
                <div className="mt-3 overflow-x-auto rounded-xl border border-white/10">
                  <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-[#120d24] text-[10px] uppercase tracking-wider text-slate-400">
                        <th className="px-3 py-2.5 font-bold">When</th>
                        <th className="px-3 py-2.5 font-bold">Who Received</th>
                        <th className="px-3 py-2.5 font-bold">Income Type</th>
                        <th className="px-3 py-2.5 font-bold">Where From</th>
                        <th className="px-3 py-2.5 text-right font-bold">How Much</th>
                        <th className="px-3 py-2.5 font-bold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {filteredIncome.length === 0 ? (
                        <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">{loading ? 'Loading income list…' : 'No matching income found. Try another name.'}</td></tr>
                      ) : (
                        filteredIncome.map((row) => (
                          <tr key={row.id} className="align-top transition hover:bg-white/[0.03]">
                            <td className="whitespace-nowrap px-3 py-2.5 text-slate-300">{row.transactionDate ? new Date(row.transactionDate).toLocaleString() : '—'}</td>
                            <td className="px-3 py-2.5">
                              <Link href={`/admin/members/${row.memberId}`} className="font-bold text-white underline decoration-violet-400/40 underline-offset-2 hover:text-violet-200">
                                {row.memberUsername || 'Member'}
                              </Link>
                              {row.memberReferralCode && <span className="block font-mono text-[10px] font-bold text-[#C084FC]">{row.memberReferralCode}</span>}
                            </td>
                            <td className="px-3 py-2.5 font-bold text-slate-100">
                              {STREAM_LABELS[row.incomeType] || row.incomeType}
                              {row.levelNumber ? <span className="block text-[10px] font-semibold text-slate-500">From Level {row.levelNumber}</span> : null}
                            </td>
                            <td className="px-3 py-2.5 text-slate-300">
                              {row.incomeType === 'PERSONAL_ROI' ? (
                                'Own package'
                              ) : row.downlineUsername ? (
                                <>
                                  {row.downlineId ? (
                                    <Link href={`/admin/members/${row.downlineId}`} className="font-semibold text-slate-100 underline decoration-white/20 underline-offset-2 hover:text-violet-200">{row.downlineUsername}</Link>
                                  ) : (
                                    <span className="font-semibold text-slate-100">{row.downlineUsername}</span>
                                  )}
                                  {row.downlineReferralCode && <span className="block font-mono text-[10px] text-slate-500">{row.downlineReferralCode}</span>}
                                  <span className="block text-[10px] text-slate-500">referred by them / from their downline</span>
                                </>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className={`whitespace-nowrap px-3 py-2.5 text-right font-black ${row.entryStatus === 'BLOCKED' ? 'text-rose-300' : row.entryStatus === 'REVERSED' ? 'text-slate-400 line-through' : 'text-emerald-300'}`}>
                              +${formatUsdtDisplay(row.incomeAmount)}
                            </td>
                            <td className="px-3 py-2.5">
                              <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${row.entryStatus === 'CREDITED' ? 'border border-emerald-400/50 bg-emerald-500/15 text-emerald-200' : row.entryStatus === 'BLOCKED' ? 'border border-rose-400/50 bg-rose-500/15 text-rose-200' : 'border border-slate-400/40 bg-slate-500/15 text-slate-300'}`}>
                                {incomeStatusLabel(row.entryStatus)}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* 14 days animated bars */}
            <section aria-label="Last 14 days volume">
              <SectionTitle
                right={
                  <button
                    type="button"
                    onClick={() => downloadCsv('14-day-volume.csv', [
                      ['Date', 'Volume (USDT)', 'Packages Started', 'Members'],
                      ...daysAsc.map((d) => [d.date, d.totalVolumeUsdt, d.stakes, d.clients]),
                    ])}
                    className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-[10px] font-bold text-amber-200 transition hover:bg-amber-500/20"
                  >
                    Download list
                  </button>
                }
              >
                Last 14 Days — New Packages Each Day
              </SectionTitle>
              <div className="wo-admin-card rounded-3xl p-4">
                <p className="text-xs text-slate-400">
                  14-day total: <span className="font-black text-white"><AnimatedMoney value={summary.dailyVolume.period14DaysUsdt} suffix="" durationMs={1100} /></span> USDT
                  <span className="text-slate-500"> · Best day {summary.dailyVolume.bestDay.date || '—'} (${formatUsdtDisplay(summary.dailyVolume.bestDay.totalVolumeUsdt)})</span>
                </p>
                <div className="mt-3 space-y-2">
                  {daysAsc.map((d, i) => (
                    <div key={d.date} className="flex items-center gap-2 text-[11px]">
                      <span className="w-14 shrink-0 font-mono text-slate-400">{d.date.slice(5)}</span>
                      <span className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                        <AnimatedBar pct={Math.sqrt((Number(d.totalVolumeUsdt) || 0) / dayMax) * 100} className="bg-gradient-to-r from-violet-500 to-purple-500" delayMs={i * 60} />
                      </span>
                      <span className="w-24 shrink-0 text-right font-bold text-white">${formatUsdtDisplay(d.totalVolumeUsdt)}</span>
                      <span className="hidden w-28 shrink-0 text-right text-slate-500 sm:block">{d.stakes} packages · {d.clients} members</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Quick links */}
            <section aria-label="Quick links">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[
                  { href: '/admin/members', title: 'Members — Full Detail', desc: 'Every member on one page: sponsor, team, packages, wallets, income.', icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z' },
                  { href: '/admin/income', title: 'Income — Each Type Separate', desc: 'Who received how much, and from whom — full list per income.', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
                  { href: '/admin/finance', title: 'Deposits & Payouts', desc: 'Check deposits, approve withdrawals. Member 90%, company 5%, pool 5%.', icon: 'M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2Zm13 6h.01' },
                  { href: '/admin/champion-pool', title: 'Champion Pool (100D)', desc: 'Pool money, Day-100 lock and release.', icon: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4a2 2 0 0 0 0 4h3M17 6h3a2 2 0 0 1 0 4h-3' },
                ].map((c) => (
                  <Link key={c.href} href={c.href} className="wo-admin-card group flex min-h-16 items-center gap-3 rounded-2xl p-3.5 transition hover:bg-purple-500/10">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-purple-700 text-white shadow-md shadow-purple-900/40">
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={c.icon} /></svg>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-white">{c.title}</span>
                      <span className="mt-0.5 block text-[10px] leading-snug text-slate-500">{c.desc}</span>
                    </span>
                    <span className="shrink-0 text-violet-300 transition group-hover:translate-x-0.5">&rsaquo;</span>
                  </Link>
                ))}
              </div>
            </section>
          </>
        ) : null}
      </div>
    </PortalShell>
  );
}
