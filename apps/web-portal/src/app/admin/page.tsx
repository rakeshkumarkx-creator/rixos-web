'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';
import { AnimatedBar, AnimatedMoney, AnimatedNumber, ProgressRing } from '@/components/viz';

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
}

interface FundsSummary {
  totalDeposited: string;
  totalWithdrawn: string;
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
  incomes: { totalIncomeUsdt: string };
  withdrawals: {
    totalGrossUsdt: string;
    totalNetUsdt: string;
    totalDeductionUsdt: string;
    pendingCount: number;
  };
}

function sharePct(part: string | number, whole: string | number): number {
  const w = Number(whole) || 0;
  if (w <= 0) return 0;
  return Math.min(100, Math.max(0, ((Number(part) || 0) / w) * 100));
}

const ADMIN_SECTIONS = [
  { href: '/admin/members', title: 'Members — Full Detail', desc: 'Everything about a member on one page: sponsor, team, packages, wallets, income — without signing in as them.', icon: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></> },
  { href: '/admin/account-control', title: 'Block Control (ROI & Withdrawal)', desc: 'Per-member ROI block and withdrawal block — search, then Block or Allow.', icon: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></> },
  { href: '/admin/wallet-address', title: 'Wallet Addresses', desc: 'Every member wallet address in one list, with update.', icon: <><path d="M3 7a2 2 0 0 1 2-2h13v3M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z" /><path d="M16.5 13.5h.01" /></> },
  { href: '/admin/finance', title: 'Deposits & Withdrawals', desc: 'Deposit checks, withdrawal approvals. Member 90%, company 5%, pool 5%.', icon: <><path d="M3 7a2 2 0 0 1 2-2h13v3M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z" /><path d="M16.5 13.5h.01" /></> },
  { href: '/admin/reports', title: 'Reports — Money Flow', desc: 'Where the money went from deposit to withdrawal: visual report, share of every income, daily volume.', icon: <><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" /></> },
  { href: '/admin/income', title: 'Income — Each Type Separate', desc: 'A separate section for every income type: who received how much, and from whom.', icon: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></> },
  { href: '/admin/settings', title: 'Plan, Rates & Banner', desc: 'Edit ROI rates, differential/generation rates, limits, fees and banners.', icon: <><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></> },
  { href: '/admin/champion-pool', title: 'Champion Pool (100D)', desc: 'Pool money, Day-100 lock and release.', icon: <><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M7 6H4a2 2 0 0 0 0 4h3M17 6h3a2 2 0 0 1 0 4h-3" /></> },
  { href: '/admin/support', title: 'Support Tickets', desc: 'Member help requests — status and replies.', icon: <><path d="M4 13a8 8 0 0 1 16 0" /><path d="M3.5 16.5a2.5 2.5 0 0 1 2.5-2.5h1v6H6a2.5 2.5 0 0 1-2.5-2.5v-1zM20.5 16.5a2.5 2.5 0 0 1-2.5-2.5h-1m-9-6v6m6-6v6" /><path d="M17 19a4 4 0 0 1-4 3h-1a4 4 0 0 1-4-4v1" /></> },
  { href: '/admin/audit-logs', title: 'Admin Activity Record', desc: 'Everything the admin changed, and when — in simple words.', icon: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></> },
];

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
      setError(err instanceof Error ? err.message : 'Could not load the control room.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = data?.stats;
  const pendingDeposits = stats?.pendingDepositsCount ?? funds?.pendingDepositsCount ?? 0;
  const pendingWithdrawals = summary?.withdrawals.pendingCount ?? stats?.pendingWithdrawalsCount ?? 0;
  // Real company cash = deposits received − money actually paid out to members.
  // (NOT the SYSTEM:TREASURY ledger account, which only mirrors admin wallet
  // adjustments and legitimately goes negative when admin credits members.)
  const companyCashUsdt =
    funds && summary ? sumUsdt4([funds.totalDeposited, `-${summary.withdrawals.totalNetUsdt}`]) : null;

  // Infographic data (animated bars use a square-root scale so small amounts still show).
  const moneyBars = summary
    ? [
        { label: 'Total deposit (since restart)', value: summary.wallets.totalInFundUsdt, note: `Deposits credited after the 22 Dec restart · Today $${formatUsdtDisplay(summary.wallets.todayInFundUsdt)}`, barClass: 'bg-gradient-to-r from-violet-500 to-purple-500' },
        { label: 'Packages — total', value: summary.wallets.totalPackagesUsdt, note: `${summary.wallets.totalPackagesCount} packages · today $${formatUsdtDisplay(summary.wallets.todayPackagesUsdt)}`, barClass: 'bg-gradient-to-r from-indigo-500 to-blue-500' },
        { label: 'In member wallets now', value: summary.wallets.totalInWalletsUsdt, note: 'Main + Earning wallets', barClass: 'bg-gradient-to-r from-sky-500 to-cyan-400' },
        { label: 'Total income generated', value: summary.incomes.totalIncomeUsdt, note: 'All income types combined', barClass: 'bg-gradient-to-r from-emerald-500 to-green-400' },
        { label: 'Paid out to members', value: summary.withdrawals.totalNetUsdt, note: `Requested $${formatUsdtDisplay(summary.withdrawals.totalGrossUsdt)} · Cut $${formatUsdtDisplay(summary.withdrawals.totalDeductionUsdt)} (5% + 5%)`, barClass: 'bg-gradient-to-r from-amber-500 to-orange-500' },
      ]
    : [];
  const barMax = Math.max(1, ...moneyBars.map((b) => Number(b.value) || 0));
  const ringActivePct = summary ? sharePct(summary.members.active, summary.members.total) : 0;
  const ringPaidPct = summary ? sharePct(summary.withdrawals.totalNetUsdt, summary.withdrawals.totalGrossUsdt) : 0;
  const ringDepositPct = summary ? sharePct(summary.withdrawals.totalNetUsdt, summary.wallets.totalInFundUsdt) : 0;
  const flowSteps = summary
    ? [
        { n: 1, label: 'Deposit', value: summary.wallets.totalInFundUsdt, href: '/admin/finance' },
        { n: 2, label: 'Package', value: summary.wallets.totalPackagesUsdt, href: '/admin/members' },
        { n: 3, label: 'Income', value: summary.incomes.totalIncomeUsdt, href: '/admin/income' },
        { n: 4, label: 'Wallets', value: summary.wallets.totalInWalletsUsdt, href: '/admin/members' },
        { n: 5, label: 'Withdrawn', value: summary.withdrawals.totalNetUsdt, href: '/admin/finance' },
      ]
    : [];

  return (
    <PortalShell requireAdmin>
      <div className="space-y-5">
        {/* Super Admin header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-purple-400/50 bg-gradient-to-br from-[#9333EA] to-[#6B21A8] text-sm font-black text-white shadow-[0_0_18px_rgba(147,51,234,0.45)]">
              SA
            </span>
            <div>
              <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">Super Admin</h1>
              <p className="mt-0.5 text-xs text-slate-400">Control Room — financial overview first, everything else one tap below.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            aria-label="Refresh"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-purple-400/35 bg-purple-950/50 text-violet-200 transition hover:bg-purple-800/50 active:scale-95 disabled:opacity-40"
          >
            <svg viewBox="0 0 24 24" className={`h-4.5 w-4.5 ${loading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5" /></svg>
          </button>
        </div>

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200" role="alert">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{error}</span>
              <button type="button" onClick={() => void load()} className="rounded-lg bg-rose-500/25 px-3 py-1.5 font-bold text-rose-100 transition hover:bg-rose-500/40 active:scale-[0.98]">Try again</button>
            </div>
          </div>
        )}

        {loading && !data ? (
          <div className="grid grid-cols-2 gap-2" aria-label="Loading">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-3xl border border-purple-500/20 bg-purple-950/25" />
            ))}
          </div>
        ) : (
          <>
            {/* Financial — first, clean */}
            <section aria-label="Financial overview">
              <div className="mb-2 flex items-center gap-3">
                <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">Financial</span>
                <span className="h-px flex-1 bg-white/10" />
                <Link href="/admin/reports" className="text-[10px] font-bold text-amber-300 hover:underline">Full report &rsaquo;</Link>
              </div>

              <div className="wo-admin-hero relative overflow-hidden rounded-3xl p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-widest text-purple-200/80">Company Cash In Hand</div>
                    <div className="mt-1 text-3xl font-black tracking-tight text-white">
                      <AnimatedMoney value={companyCashUsdt ?? funds?.totalDeposited ?? '0'} suffix="" durationMs={1100} />
                    </div>
                    <div className="mt-1 text-[11px] text-purple-200/70">Total deposit − paid out to members (real money with the company)</div>
                  </div>
                  <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[9px] font-bold text-white">USDT</span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Link href="/admin/finance" className="rounded-2xl bg-black/30 px-3.5 py-3 transition hover:bg-black/45">
                    <span className="block text-[10px] font-semibold text-purple-200/80">Deposits waiting to check</span>
                    <span className="mt-0.5 block text-base font-black text-white">
                      {pendingDeposits} <span className="text-[11px] font-semibold text-purple-200/70">· ${formatUsdtDisplay(funds?.pendingDepositsAmount ?? '0')}</span>
                    </span>
                  </Link>
                  <Link href="/admin/finance" className="rounded-2xl bg-black/30 px-3.5 py-3 transition hover:bg-black/45">
                    <span className="block text-[10px] font-semibold text-purple-200/80">Withdrawals waiting to pay</span>
                    <span className="mt-0.5 block text-base font-black text-white">
                      {pendingWithdrawals} <span className="text-[11px] font-semibold text-purple-200/70">· ${formatUsdtDisplay(funds?.pendingWithdrawalsAmount ?? '0')}</span>
                    </span>
                  </Link>
                </div>
              </div>

              {summary && (
                <div className="wo-admin-card mt-3 rounded-3xl p-4">
                  {/* Round infographic rings */}
                  <div className="grid grid-cols-3 items-start justify-items-center gap-2 text-center">
                    <div>
                      <ProgressRing pct={ringActivePct} size={88} stroke={9} gradientId="ring-active" from="#8b5cf6" to="#6d28d9">
                        <span className="text-base font-black text-white"><AnimatedNumber value={ringActivePct} suffix="%" /></span>
                      </ProgressRing>
                      <div className="mt-1 text-[9px] font-bold uppercase tracking-widest text-slate-400">Members<br />login active</div>
                    </div>
                    <div>
                      <ProgressRing pct={ringPaidPct} size={88} stroke={9} gradientId="ring-paid" from="#10b981" to="#059669">
                        <span className="text-base font-black text-white"><AnimatedNumber value={ringPaidPct} suffix="%" /></span>
                      </ProgressRing>
                      <div className="mt-1 text-[9px] font-bold uppercase tracking-widest text-slate-400">Members receive<br />(90% rule)</div>
                    </div>
                    <div>
                      <ProgressRing pct={ringDepositPct} size={88} stroke={9} gradientId="ring-deposit" from="#f59e0b" to="#ea580c">
                        <span className="text-base font-black text-white"><AnimatedNumber value={ringDepositPct} suffix="%" /></span>
                      </ProgressRing>
                      <div className="mt-1 text-[9px] font-bold uppercase tracking-widest text-slate-400">Paid out<br />of deposits</div>
                    </div>
                  </div>

                  {/* Animated money bars */}
                  <div className="mt-5 space-y-3.5">
                    {moneyBars.map((b, i) => (
                      <div key={b.label}>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-300">{b.label}</span>
                          <span className="text-xs font-black text-white"><AnimatedMoney value={b.value} suffix="" decimals={2} durationMs={1100} /></span>
                        </div>
                        <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-white/[0.07]">
                          <AnimatedBar pct={Math.sqrt(Math.max(0, Number(b.value) || 0) / barMax) * 100} className={b.barClass} delayMs={i * 130} />
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-500">{b.note}</div>
                      </div>
                    ))}
                  </div>

                  {/* Money flow steps — round numbered circles */}
                  <div className="mt-5 border-t border-white/[0.07] pt-4">
                    <div className="mb-2 text-[9px] font-bold uppercase tracking-widest text-slate-400">Money flow — where it goes</div>
                    <div className="flex w-full items-start justify-between">
                      {flowSteps.map((s, i) => (
                        <React.Fragment key={s.n}>
                          <Link href={s.href} className="group flex min-w-0 flex-1 flex-col items-center text-center">
                            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-purple-700 text-sm font-black text-white shadow-md shadow-purple-900/50 ring-2 ring-purple-400/30 transition group-hover:scale-105">{s.n}</span>
                            <span className="mt-1.5 text-[10px] font-bold text-slate-200">{s.label}</span>
                            <span className="text-[10px] font-black text-amber-200"><AnimatedMoney value={s.value} suffix="" decimals={0} durationMs={1100} /></span>
                          </Link>
                          {i < flowSteps.length - 1 && (
                            <span className="mt-4 shrink-0 text-lg font-black text-purple-400/70" aria-hidden="true">&rsaquo;</span>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                      <Link href="/admin/income" className="font-bold text-emerald-300 hover:underline">Every income — who received, where from, how much &rsaquo;</Link>
                      <Link href="/admin/reports" className="font-bold text-amber-300 hover:underline">Full money-flow report &rsaquo;</Link>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Members — one small strip */}
            {summary && (
              <section aria-label="Members summary">
                <div className="mb-2 flex items-center gap-3">
                  <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">Members</span>
                  <span className="h-px flex-1 bg-white/10" />
                  <Link href="/admin/members" className="text-[10px] font-bold text-violet-300 hover:underline">Open members &rsaquo;</Link>
                </div>
                <div className="wo-admin-card grid grid-cols-4 divide-x divide-white/[0.07] rounded-2xl py-3 text-center">
                  {[
                    { label: 'Total', value: summary.members.total, cls: 'text-white' },
                    { label: 'Login active', value: summary.members.active, cls: 'text-emerald-300' },
                    { label: 'Login stopped', value: summary.members.inactive, cls: 'text-amber-200' },
                    { label: 'Withdrawal blocked', value: summary.members.blocked, cls: 'text-rose-300' },
                  ].map((m) => (
                    <div key={m.label} className="px-1">
                      <div className={`text-base font-black sm:text-lg ${m.cls}`}><AnimatedNumber value={m.value} /></div>
                      <div className="mt-0.5 text-[8px] font-bold uppercase tracking-wider text-slate-400 sm:text-[9px]">{m.label}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* All sections */}
            <section aria-label="All admin sections">
              <div className="mb-2 flex items-center gap-3">
                <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">All Sections</span>
                <span className="h-px flex-1 bg-white/10" />
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {ADMIN_SECTIONS.map((s) => (
                  <Link key={s.href} href={s.href} className="wo-admin-card group flex items-center gap-3 rounded-2xl p-3.5 transition hover:bg-purple-500/10">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-500/15 text-[#C084FC] transition group-hover:bg-purple-500/25">
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{s.icon}</svg>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-white">{s.title}</span>
                      <span className="mt-0.5 block text-[10px] leading-snug text-slate-500">{s.desc}</span>
                    </span>
                    <span className="shrink-0 text-violet-300 transition group-hover:translate-x-0.5">&rsaquo;</span>
                  </Link>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </PortalShell>
  );
}
