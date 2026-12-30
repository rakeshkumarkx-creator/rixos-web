'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { ProgressRing } from '@/components/viz';
import { apiFetch, formatUsdtDisplay } from '@/lib/api';

interface AdminOverview {
  stats: {
    totalUsers: number;
    activeUsers: number;
    totalDeposited: string;
    totalWithdrawn: string;
    totalUserMainBalances: string;
    activePackagesCount: number;
    activePackagesVolume: string;
    pendingDepositsCount: number;
    pendingWithdrawalsCount: number;
  };
  users: Array<{
    id: string;
    username: string;
    email: string;
    role: string;
    referralCode: string;
    isActive: boolean;
    isWorking: boolean;
    activeDirectCount: number;
    differentialRankId: number;
    combinedInvestmentUsdt: string;
    createdAt: string;
  }>;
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

function StatCard({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-2xl bg-black/40 px-3 py-3">
      <div className={`truncate text-base font-black sm:text-lg ${tone ?? 'text-white'}`}>{value}</div>
      <div className="mt-0.5 text-[9px] font-bold uppercase tracking-widest text-slate-400">{label}</div>
      {sub && <div className="mt-0.5 text-[10px] text-slate-500">{sub}</div>}
    </div>
  );
}

const ADMIN_SECTIONS = [
  { href: '/admin/members', title: 'Members — Full Detail', desc: 'Everything about a member on one page: sponsor, team, packages, wallets, income — without signing in as them.', icon: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></> },
  { href: '/admin/account-control', title: 'Block Control (ROI & Withdrawal)', desc: 'Per-member ROI block and withdrawal block — search, then Block or Allow.', icon: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></> },
  { href: '/admin/wallet-address', title: 'Wallet Addresses', desc: 'Every member bound wallet address in one list, with update.', icon: <><path d="M3 7a2 2 0 0 1 2-2h13v3M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z" /><path d="M16.5 13.5h.01" /></> },
  { href: '/admin/finance', title: 'Deposits & Withdrawals', desc: 'Verify deposits, approve/reject withdrawals (90/5/5).', icon: <><path d="M3 7a2 2 0 0 1 2-2h13v3M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z" /><path d="M16.5 13.5h.01" /></> },
  { href: '/admin/settings', title: 'Plan, Rates & Banner Control', desc: 'Edit ROI rates, differential/generation rates, caps, fees & banners.', icon: <><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></> },
  { href: '/admin/reports', title: 'Reports — Money Flow', desc: 'Where the money went from deposit to withdrawal: visual report, share of every income, daily volume.', icon: <><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" /></> },
  { href: '/admin/income', title: 'Income — Each Type Separate', desc: 'A separate section for every income type: who received how much, and from whom.', icon: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></> },
  { href: '/admin/champion-pool', title: 'Champion Pool (100D)', desc: 'Pool status, Day-100 freeze and admin release.', icon: <><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M7 6H4a2 2 0 0 0 0 4h3M17 6h3a2 2 0 0 1 0 4h-3" /></> },
  { href: '/admin/support', title: 'Support Tickets', desc: 'Member help requests — status and replies.', icon: <><path d="M4 13a8 8 0 0 1 16 0" /><path d="M3.5 16.5a2.5 2.5 0 0 1 2.5-2.5h1v6H6a2.5 2.5 0 0 1-2.5-2.5v-1zM20.5 16.5a2.5 2.5 0 0 0-2.5-2.5h-1v6h1a2.5 2.5 0 0 0 2.5-2.5v-1zM17 19a4 4 0 0 1-4 3h-1" /></> },
  { href: '/admin/audit-logs', title: 'Audit Logs', desc: 'Full administrative audit trail.', icon: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></> },
];

function pct(part: number, whole: number): number {
  return whole > 0 ? Math.min(100, Math.max(0, (part / whole) * 100)) : 0;
}

export default function SuperAdminPanelPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [funds, setFunds] = useState<FundsSummary | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, fn, sm] = await Promise.all([
        apiFetch<AdminOverview>('/admin/overview'),
        apiFetch<FundsSummary>('/admin/funds/summary').catch(() => null),
        apiFetch<DashboardSummary>('/admin/dashboard-summary').catch(() => null),
      ]);
      setData(ov);
      setFunds(fn);
      setSummary(sm);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = data?.stats;
  const activePct = stats ? pct(stats.activeUsers, stats.totalUsers) : 0;
  const payoutPct = funds ? pct(Number(funds.totalWithdrawn) || 0, Number(funds.totalDeposited) || 0) : 0;
  const principalPct = funds && stats ? pct(Number(stats.activePackagesVolume) || 0, Number(funds.totalDeposited) || 0) : 0;
  const fundBars = funds
    ? [
        { label: 'Deposited', value: Number(funds.totalDeposited) || 0 },
        { label: 'Withdrawn', value: Number(funds.totalWithdrawn) || 0 },
        { label: 'With members', value: Number(funds.totalUserMainBalances) || 0 },
        { label: 'Pending Withdrawal', value: Number(funds.pendingWithdrawalsAmount) || 0 },
        { label: 'Pending Deposit', value: Number(funds.pendingDepositsAmount) || 0 },
      ]
    : [];
  const fundMax = Math.max(1, ...fundBars.map((b) => b.value));
  const recentUsers = (data?.users ?? []).slice(0, 6);
  const pendingTotal = (stats?.pendingDepositsCount ?? 0) + (stats?.pendingWithdrawalsCount ?? 0);

  return (
    <PortalShell requireAdmin>
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#C084FC]">Independent Admin</div>
            <h1 className="mt-0.5 text-xl font-black tracking-tight text-white sm:text-2xl">Control Room</h1>
            <p className="mt-0.5 text-xs text-slate-400">
              Members, money, income and settings — everything in one place, in simple words.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            aria-label="Refresh control room data"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-purple-400/35 bg-purple-950/50 text-violet-200 transition hover:bg-purple-800/50 active:scale-95 disabled:opacity-40"
          >
            <svg viewBox="0 0 24 24" className={`h-4.5 w-4.5 ${loading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5" /></svg>
          </button>
        </div>

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200" role="alert">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{error}</span>
              <button type="button" onClick={() => void load()} className="rounded-lg bg-rose-500/25 px-3 py-1.5 font-bold text-rose-100 transition hover:bg-rose-500/40 active:scale-[0.98]">Retry</button>
            </div>
          </div>
        )}

        {loading && !data ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading control room">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-40 animate-pulse rounded-3xl border border-purple-500/20 bg-purple-950/25" />
            ))}
          </div>
        ) : (
          <>
            {summary && (
              <>
                {/* Quick actions */}
                <div className="flex flex-wrap gap-2">
                  <Link href="/admin/finance" className="rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white transition hover:brightness-110 active:scale-[0.98]">
                    Withdrawal Requests
                  </Link>
                  <Link href="/admin/members" className="rounded-xl border border-purple-400/40 bg-purple-500/10 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-purple-100 transition hover:bg-purple-500/20 active:scale-[0.98]">
                    Members
                  </Link>
                  <Link href="/admin/income" className="rounded-xl border border-purple-400/40 bg-purple-500/10 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-purple-100 transition hover:bg-purple-500/20 active:scale-[0.98]">
                    Income by Type
                  </Link>
                  <Link href="/admin/reports" className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white transition hover:brightness-110 active:scale-[0.98]">
                    Reports — Money Flow
                  </Link>
                </div>

                {/* Money flow strip */}
                <section aria-label="Money flow">
                  <div className="mb-2 flex items-center gap-3">
                    <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">Where the money goes — Money Flow</span>
                    <span className="h-px flex-1 bg-white/10" />
                    <Link href="/admin/reports" className="text-[10px] font-bold text-amber-300 hover:underline">Full Report &rsaquo;</Link>
                  </div>
                  <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
                    {[
                      { step: '1 · Deposit', value: summary.wallets.totalInFundUsdt, note: `Today $${formatUsdtDisplay(summary.wallets.todayInFundUsdt)}`, href: '/admin/finance' },
                      { step: '2 · Package activated', value: summary.wallets.totalPackagesUsdt, note: `${summary.wallets.totalPackagesCount} packages total`, href: '/admin/members' },
                      { step: '3 · Income generated', value: summary.incomes.totalIncomeUsdt, note: 'All income types combined', href: '/admin/income' },
                      { step: '4 · In member wallets', value: summary.wallets.totalInWalletsUsdt, note: 'Currently with members', href: '/admin/members' },
                      { step: '5 · Withdrawn', value: summary.withdrawals.totalNetUsdt, note: `Company + Pool cut $${formatUsdtDisplay(summary.withdrawals.totalDeductionUsdt)} (5% + 5%)`, href: '/admin/finance' },
                    ].map((s) => (
                      <Link key={s.step} href={s.href} className="rounded-2xl border border-white/10 bg-black/40 px-3 py-3 transition hover:border-amber-400/40">
                        <div className="text-[9px] font-black uppercase tracking-widest text-amber-300">{s.step} &rsaquo;</div>
                        <div className="mt-1 truncate text-base font-black text-white">${formatUsdtDisplay(s.value)}</div>
                        <div className="mt-0.5 text-[10px] text-slate-500">{s.note}</div>
                      </Link>
                    ))}
                  </div>
                </section>

                {/* Members */}
                <section aria-label="Members summary">
                  <div className="mb-2 flex items-center gap-3">
                    <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">Members</span>
                    <span className="h-px flex-1 bg-white/10" />
                  </div>
                  <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                    <StatCard label="Total Members" value={String(summary.members.total)} />
                    <StatCard label="Total Active" tone="text-emerald-300" value={String(summary.members.active)} />
                    <StatCard label="Total Inactive" tone="text-amber-200" value={String(summary.members.inactive)} />
                    <StatCard label="Total Blocked" tone="text-rose-300" value={String(summary.members.blocked)} sub="Withdrawal-blocked accounts" />
                  </div>
                </section>

                {/* Wallets & Packages */}
                <section aria-label="Wallets and packages summary">
                  <div className="mb-2 flex items-center gap-3">
                    <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">Wallets &amp; Packages</span>
                    <span className="h-px flex-1 bg-white/10" />
                  </div>
                  <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
                    <StatCard label="Today Deposit" value={`$${formatUsdtDisplay(summary.wallets.todayInFundUsdt)}`} sub="Deposits verified today" />
                    <StatCard label="Total Deposit (all time)" value={`$${formatUsdtDisplay(summary.wallets.totalInFundUsdt)}`} sub="All deposits so far" />
                    <StatCard label="Today's Packages" value={`$${formatUsdtDisplay(summary.wallets.todayPackagesUsdt)}`} sub="Activated today" />
                    <StatCard label="Total Packages" value={`$${formatUsdtDisplay(summary.wallets.totalPackagesUsdt)}`} sub={`${summary.wallets.totalPackagesCount} package(s), all members`} />
                    <StatCard label="Total In Wallets" tone="text-violet-200" value={`$${formatUsdtDisplay(summary.wallets.totalInWalletsUsdt)}`} sub="Member wallet balances" />
                  </div>
                </section>

                {/* Incomes */}
                <section aria-label="Income summary">
                  <div className="mb-2 flex items-center gap-3">
                    <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">Incomes</span>
                    <span className="h-px flex-1 bg-white/10" />
                  </div>
                  <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                    <StatCard label="Total Income (all streams)" tone="text-emerald-300" value={`$${formatUsdtDisplay(summary.incomes.totalIncomeUsdt)}`} />
                    <StatCard label="Total ROI Income" value={`$${formatUsdtDisplay(summary.incomes.personalRoiUsdt)}`} />
                    <StatCard label="Total Direct Referral" value={`$${formatUsdtDisplay(summary.incomes.directReferralUsdt)}`} />
                    <StatCard label="Total Generation Level" value={`$${formatUsdtDisplay(summary.incomes.generationLevelUsdt)}`} />
                    <StatCard label="Total Excellence Award" value={`$${formatUsdtDisplay(summary.incomes.excellenceAwardUsdt)}`} />
                    <StatCard label="Total Team Business Reward" value={`$${formatUsdtDisplay(summary.incomes.teamBusinessRewardUsdt)}`} />
                    <StatCard label="Total Differential Income" value={`$${formatUsdtDisplay(summary.incomes.differentialIncomeUsdt)}`} />
                    <StatCard label="Total Same Rank Extra" value={`$${formatUsdtDisplay(summary.incomes.sameRankExtraUsdt)}`} />
                    <StatCard label="Total Champion Pool" value={`$${formatUsdtDisplay(summary.incomes.championPoolPayoutUsdt)}`} />
                  </div>
                </section>

                {/* Withdrawals */}
                <section aria-label="Withdrawals summary">
                  <div className="mb-2 flex items-center gap-3">
                    <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">Withdrawals</span>
                    <span className="h-px flex-1 bg-white/10" />
                  </div>
                  <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
                    <StatCard label="Today's Withdrawal (gross)" value={`$${formatUsdtDisplay(summary.withdrawals.todayGrossUsdt)}`} />
                    <StatCard label="Total Withdrawal (gross)" value={`$${formatUsdtDisplay(summary.withdrawals.totalGrossUsdt)}`} />
                    <StatCard label="Withdrawal Net Amount" value={`$${formatUsdtDisplay(summary.withdrawals.totalNetUsdt)}`} />
                    <StatCard label="Deduction on Withdrawal" value={`$${formatUsdtDisplay(summary.withdrawals.totalDeductionUsdt)}`} sub="10% total fees" />
                    <StatCard label="Pending Requests" tone="text-amber-200" value={String(summary.withdrawals.pendingCount)} />
                  </div>
                </section>

                {/* Daily Business Volume */}
                <section className="wo-admin-card rixos-enter rounded-3xl p-4 sm:p-5" aria-label="Daily business volume">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h2 className="text-sm font-black text-white">Daily Total Business Volume</h2>
                    <span className="text-[10px] text-slate-400">Last 14 days · package activation volume</span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
                    <StatCard label="Today's Volume" value={`$${formatUsdtDisplay(summary.dailyVolume.today.totalVolumeUsdt)}`} sub={`${summary.dailyVolume.today.stakes} stake(s) by ${summary.dailyVolume.today.clients} client(s)`} />
                    <StatCard label="Last 14 Days" value={`$${formatUsdtDisplay(summary.dailyVolume.period14DaysUsdt)}`} sub="Platform-wide" />
                    <StatCard label="Best Day" value={`$${formatUsdtDisplay(summary.dailyVolume.bestDay.totalVolumeUsdt)}`} sub={summary.dailyVolume.bestDay.date || '—'} />
                    <StatCard label="All-Time Volume" value={`$${formatUsdtDisplay(summary.dailyVolume.allTime.totalVolumeUsdt)}`} sub={`${summary.dailyVolume.allTime.stakes} stake(s) total`} />
                  </div>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[420px] text-left text-xs">
                      <thead>
                        <tr className="text-[10px] uppercase tracking-wider text-slate-500">
                          <th className="py-1.5 pr-3 font-bold">Date</th>
                          <th className="py-1.5 pr-3 text-right font-bold">Total Volume</th>
                          <th className="py-1.5 pr-3 text-right font-bold">Stakes</th>
                          <th className="py-1.5 text-right font-bold">Clients</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {summary.dailyVolume.days.map((d) => (
                          <tr key={d.date} className="text-slate-300">
                            <td className="py-1.5 pr-3">{new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' })}</td>
                            <td className="py-1.5 pr-3 text-right font-bold text-white">${formatUsdtDisplay(d.totalVolumeUsdt)}</td>
                            <td className="py-1.5 pr-3 text-right">{d.stakes}</td>
                            <td className="py-1.5 text-right">{d.clients}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-white/10 text-slate-200">
                          <td className="py-1.5 pr-3 font-black uppercase tracking-wider text-[10px]">Period Total</td>
                          <td className="py-1.5 pr-3 text-right font-black text-white">${formatUsdtDisplay(summary.dailyVolume.period14DaysUsdt)}</td>
                          <td colSpan={2} />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <p className="mt-2 text-[10px] text-slate-500">Volume is counted on the activation date. Only Active clients carry volume.</p>
                </section>
              </>
            )}
            {/* Bento Row 1: Operator / Treasury / Pending Queue */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <section className="wo-admin-card rixos-enter rounded-3xl p-4 sm:p-5" aria-label="Operator">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-purple-400/50 bg-gradient-to-br from-[#9333EA] to-[#6B21A8] text-sm font-black text-white shadow-[0_0_18px_rgba(147,51,234,0.45)]">
                    SA
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-black text-white">Super Admin</div>
                    <div className="text-[11px] text-slate-400">Control Room Operator</div>
                  </div>
                </div>
                <span className="mt-3 inline-flex rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                  ● PERMISSION CHECKED
                </span>
                <div className="mt-4 grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-2xl bg-black/40 px-2 py-2.5">
                    <div className="truncate text-base font-black text-white">{stats ? stats.totalUsers : '—'}</div>
                    <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400">Members</div>
                  </div>
                  <div className="rounded-2xl bg-black/40 px-2 py-2.5">
                    <div className="truncate text-base font-black text-emerald-300">{stats ? stats.activeUsers : '—'}</div>
                    <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400">Active</div>
                  </div>
                </div>
              </section>

              <section className="wo-admin-hero rixos-enter relative overflow-hidden rounded-3xl p-4 sm:p-5" style={{ animationDelay: '60ms' }} aria-label="System treasury">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-purple-200/80">System Treasury</div>
                  <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[9px] font-bold text-white">USDT</span>
                </div>
                <div className="mt-1 truncate text-3xl font-black tracking-tight text-white">
                  ${formatUsdtDisplay(funds?.treasuryBalance ?? stats?.totalUserMainBalances ?? '0')}
                </div>
                <div className="mt-3 flex h-12 items-end gap-1.5" aria-hidden="true">
                  {fundBars.length > 0
                    ? fundBars.map((b, i) => (
                        <span
                          key={b.label}
                          className="flex-1 rounded-t-md"
                          style={{
                            height: `${Math.max(12, (b.value / fundMax) * 100)}%`,
                            background: b.value === fundMax && fundMax > 0 ? 'linear-gradient(180deg,#C084FC,#9333EA)' : 'rgba(168,85,247,0.35)',
                          }}
                        />
                      ))
                    : [35, 55, 45, 75, 100].map((h, i) => (
                        <span key={i} className="flex-1 rounded-t-md bg-purple-500/30" style={{ height: `${h}%` }} />
                      ))}
                </div>
                <div className="mt-1 flex justify-between text-[9px] text-purple-200/60">
                  <span>Deposited</span><span>Withdrawn</span><span>Liability</span><span>Pend W</span><span>Pend D</span>
                </div>
                <Link
                  href="/admin/finance"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#9333EA] to-[#A855F7] px-4 py-2 text-[11px] font-black uppercase tracking-wider text-white shadow-[0_8px_22px_rgba(147,51,234,0.45)] transition hover:brightness-110 active:scale-[0.98]"
                >
                  {pendingTotal > 0 ? `${pendingTotal} pending — Open Payouts →` : 'Open Finance →'}
                </Link>
              </section>

              <section className="wo-admin-card rixos-enter rounded-3xl p-4 sm:p-5" style={{ animationDelay: '120ms' }} aria-label="Pending queue">
                <h2 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Pending Queue</h2>
                <div className="mt-3 space-y-2.5">
                  <Link href="/admin/finance" className="flex items-center gap-3 rounded-2xl bg-black/40 px-3.5 py-3 transition hover:bg-purple-950/50">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300">
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m0 0 4.5-4.5M12 15 7.5 10.5M4 20h16" /></svg>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[10px] font-semibold text-slate-400">Pending Deposits</span>
                      <span className="block truncate text-base font-black text-white">{stats ? stats.pendingDepositsCount : '—'} <span className="text-[11px] font-semibold text-slate-400">· {funds ? `$${formatUsdtDisplay(funds.pendingDepositsAmount)}` : ''}</span></span>
                    </span>
                    <span className="text-violet-300">→</span>
                  </Link>
                  <Link href="/admin/finance" className="flex items-center gap-3 rounded-2xl bg-black/40 px-3.5 py-3 transition hover:bg-purple-950/50">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet-500/15 text-violet-300">
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></svg>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[10px] font-semibold text-slate-400">Open Payouts</span>
                      <span className="block truncate text-base font-black text-white">{stats ? stats.pendingWithdrawalsCount : '—'} <span className="text-[11px] font-semibold text-slate-400">· {funds ? `$${formatUsdtDisplay(funds.pendingWithdrawalsAmount)}` : ''}</span></span>
                    </span>
                    <span className="text-violet-300">→</span>
                  </Link>
                </div>
              </section>
            </div>

            {/* Bento Row 2: Fund Flow Bars / Ratio Rings / Active Principal */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <section className="wo-admin-card rixos-enter rounded-3xl p-4 sm:p-5" style={{ animationDelay: '180ms' }} aria-label="Fund flow">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-black text-white">Fund Flow</h2>
                  <Link href="/admin/finance" className="text-[11px] font-bold text-violet-300 hover:underline">Finance →</Link>
                </div>
                {funds ? (
                  <>
                    <div className="mt-4 flex h-28 items-end gap-2" role="img" aria-label="Fund flow bars">
                      {fundBars.map((b, i) => (
                        <div key={b.label} className="flex flex-1 flex-col items-center gap-1.5">
                          <span className="text-[9px] font-bold text-slate-300">${formatUsdtDisplay(b.value)}</span>
                          <span
                            className="w-full rounded-t-lg"
                            style={{
                              height: `${Math.max(6, (b.value / fundMax) * 100)}%`,
                              minHeight: 8,
                              background: b.value === fundMax && fundMax > 0 ? 'linear-gradient(180deg,#C084FC,#9333EA)' : 'linear-gradient(180deg,rgba(168,85,247,0.55),rgba(107,33,168,0.4))',
                            }}
                          />
                          <span className="text-[9px] font-semibold text-slate-400">{b.label}</span>
                          <span className="sr-only">{i}</span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-[11px] text-slate-400">
                      Total deposited <strong className="text-white">${formatUsdtDisplay(funds.totalDeposited)}</strong> · Paid out{' '}
                      <strong className="text-white">${formatUsdtDisplay(funds.totalWithdrawn)}</strong>
                    </p>
                  </>
                ) : (
                  <p className="mt-3 text-xs text-slate-400">Fund summary unavailable.</p>
                )}
              </section>

              <section className="wo-admin-card rixos-enter rounded-3xl p-4 sm:p-5" style={{ animationDelay: '240ms' }} aria-label="Platform ratios">
                <h2 className="text-sm font-black text-white">Platform Ratios</h2>
                <div className="mt-3 flex items-center justify-around gap-2">
                  <div className="text-center">
                    <ProgressRing pct={activePct} size={104} stroke={11} gradientId="admActiveRing" from="#9333EA" to="#C084FC">
                      <div className="text-lg font-black text-white">{activePct.toFixed(0)}%</div>
                      <div className="text-[8px] font-bold uppercase tracking-widest text-slate-400">active</div>
                    </ProgressRing>
                    <div className="mt-1 text-[10px] font-semibold text-slate-300">Active Accounts</div>
                  </div>
                  <div className="text-center">
                    <ProgressRing pct={payoutPct} size={104} stroke={11} gradientId="admPayoutRing" from="#A855F7" to="#6ee7b7">
                      <div className="text-lg font-black text-white">{payoutPct.toFixed(0)}%</div>
                      <div className="text-[8px] font-bold uppercase tracking-widest text-slate-400">paid out</div>
                    </ProgressRing>
                    <div className="mt-1 text-[10px] font-semibold text-slate-300">Payout Ratio</div>
                  </div>
                </div>
              </section>

              <section className="wo-admin-card rixos-enter rounded-3xl p-4 sm:p-5" style={{ animationDelay: '300ms' }} aria-label="Active principal">
                <h2 className="text-sm font-black text-white">Active Principal</h2>
                <div className="mt-2 text-3xl font-black tracking-tight text-white">
                  ${formatUsdtDisplay(stats?.activePackagesVolume ?? '0')}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {stats ? `${stats.activePackagesCount} active package(s)` : '—'}
                </p>
                <div className="mt-4">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400">
                    <span>of total deposited</span>
                    <span className="text-[#C084FC]">{principalPct.toFixed(1)}%</span>
                  </div>
                  <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-black/60">
                    <div className="h-full rounded-full bg-gradient-to-r from-[#9333EA] via-[#A855F7] to-[#C084FC] transition-all duration-700" style={{ width: `${principalPct}%` }} />
                  </div>
                </div>
                <Link href="/admin/income" className="mt-4 inline-flex text-[11px] font-bold text-violet-300 hover:underline">
                  View income monitoring →
                </Link>
              </section>
            </div>

            {/* Bento Row 3: Recent Accounts + Control Modules */}
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
              <section className="wo-admin-card rixos-enter rounded-3xl p-4 sm:p-5 lg:col-span-2" style={{ animationDelay: '360ms' }} aria-label="Recent accounts">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-widest text-[#C084FC]">Member Directory</div>
                    <h2 className="mt-0.5 text-base font-black text-white">Recent Accounts</h2>
                  </div>
                  <Link href="/admin/members" className="rounded-xl bg-gradient-to-r from-[#9333EA] to-[#A855F7] px-3 py-1.5 text-[11px] font-black text-white shadow-[0_6px_18px_rgba(147,51,234,0.4)] transition hover:brightness-110 active:scale-[0.98]">
                    Manage →
                  </Link>
                </div>
                {recentUsers.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">No members found.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-white/[0.06]">
                    {recentUsers.map((u) => (
                      <li key={u.id} className="flex items-center gap-3 py-2.5">
                        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-[11px] font-black text-white ${u.isActive ? 'border-purple-400/50 bg-gradient-to-br from-[#9333EA] to-[#6B21A8]' : 'border-white/15 bg-slate-800'}`}>
                          {u.username.slice(0, 2).toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-white">{u.username}</span>
                            <span className={`h-2 w-2 shrink-0 rounded-full ${u.isActive ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]' : 'bg-slate-500'}`} aria-label={u.isActive ? 'Active' : 'Inactive'} />
                          </span>
                          <span className="block truncate text-[11px] text-slate-400">{u.email} · {u.referralCode}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-xs font-black text-white">${formatUsdtDisplay(u.combinedInvestmentUsdt)}</span>
                          <span className="block text-[10px] text-slate-500">combined · {u.activeDirectCount} directs</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="wo-admin-card rixos-enter rounded-3xl p-4 sm:p-5" style={{ animationDelay: '420ms' }} aria-label="Control modules">
                <h2 className="text-sm font-black text-white">Control Modules</h2>
                <div className="mt-3 space-y-1.5">
                  {ADMIN_SECTIONS.map((s) => (
                    <Link key={s.href} href={s.href} className="group flex items-center gap-3 rounded-2xl px-2.5 py-2.5 transition hover:bg-purple-500/10">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-purple-500/15 text-[#C084FC] transition group-hover:bg-purple-500/25">
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{s.icon}</svg>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold text-white">{s.title}</span>
                        <span className="block truncate text-[10px] text-slate-500">{s.desc}</span>
                      </span>
                      <span className="text-violet-300 transition group-hover:translate-x-0.5">›</span>
                    </Link>
                  ))}
                </div>
              </section>
            </div>
          </>
        )}
      </div>
    </PortalShell>
  );
}
