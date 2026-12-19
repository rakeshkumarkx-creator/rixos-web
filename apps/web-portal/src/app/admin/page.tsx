'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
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

const ADMIN_SECTIONS = [
  { href: '/admin/members', title: 'Member Control & View-As', desc: 'Search, Freeze/Activate, Read-Only View-As, Adjust Wallet, Reset Password.' },
  { href: '/admin/finance', title: 'Deposits & Withdrawals', desc: 'Verify deposits, approve/reject withdrawals (90/5/5).' },
  { href: '/admin/settings', title: 'Plan, Rates & Banner Control', desc: 'Edit ROI rates, differential/generation rates, caps, fees & banners.' },
  { href: '/admin/income', title: 'Income Monitoring', desc: 'Platform income reports by member and stream.' },
  { href: '/admin/champion-pool', title: 'Champion Pool (100D)', desc: 'Pool status, Day-100 freeze and admin release.' },
  { href: '/admin/audit-logs', title: 'Audit Logs', desc: 'Full administrative audit trail.' },
];

export default function SuperAdminPanelPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [funds, setFunds] = useState<FundsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<AdminOverview>('/admin/overview'),
      apiFetch<FundsSummary>('/admin/funds/summary').catch(() => null),
    ])
      .then(([ov, fn]) => {
        setData(ov);
        setFunds(fn);
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Unable to load admin overview.'),
      )
      .finally(() => setLoading(false));
  }, []);

  const kpiCards = data
    ? [
        { label: 'MEMBERS', value: String(data.stats.totalUsers), href: '/admin/members' },
        { label: 'ACTIVE ACCOUNTS', value: String(data.stats.activeUsers), href: '/admin/members' },
        { label: 'PENDING DEPOSITS', value: String(data.stats.pendingDepositsCount), href: '/admin/finance' },
        { label: 'OPEN PAYOUTS', value: String(data.stats.pendingWithdrawalsCount), href: '/admin/finance' },
        { label: 'ACTIVE PRINCIPAL', value: `$${formatUsdtDisplay(data.stats.activePackagesVolume)}`, href: '/admin/income' },
        {
          label: 'SYSTEM TREASURY',
          value: funds ? `$${formatUsdtDisplay(funds.treasuryBalance)}` : `$${formatUsdtDisplay(data.stats.totalUserMainBalances)}`,
          href: '/admin/audit-logs',
        },
      ]
    : [];

  return (
    <PortalShell requireAdmin>
      <div className="space-y-4">
        {/* 1. Wealth Orbit-Style Control Room Header + 6 Clickable KPI Cards */}
        <section className="rixos-glass rounded-2xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-fuchsia-300">
              INDEPENDENT ADMIN
            </span>
            <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
              PERMISSION CHECKED
            </span>
          </div>

          <h1 className="mt-2 text-xl font-black text-white sm:text-2xl">Control Room</h1>
          <p className="mt-1 text-xs text-slate-400">
            Operational control center — members, plan rates, deposits, payouts and audit trail under Super Admin verification.
          </p>

          {error && <p className="mt-3 text-xs text-rose-300">{error}</p>}
          {loading ? (
            <p className="py-6 text-center text-xs text-slate-300">Loading Control Room…</p>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {kpiCards.map((card) => (
                <Link
                  key={card.label}
                  href={card.href}
                  className="flex flex-col justify-between rounded-xl border border-purple-400/25 bg-[#120d24]/90 p-3.5 transition hover:border-fuchsia-400/55"
                >
                  <div className="text-[10px] font-bold tracking-wider text-slate-400">{card.label}</div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <span className="text-lg font-black text-white">{card.value}</span>
                    <span className="text-[11px] font-semibold text-fuchsia-300">Open &rarr;</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* 2. Fund Flow (Wealth Orbit Style) */}
        {funds && (
          <section className="rixos-glass rounded-2xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-300">
                  FUND FLOW
                </div>
                <h2 className="text-base font-extrabold text-white">Money movement at a glance</h2>
              </div>
              <Link
                href="/admin/finance"
                className="text-xs font-semibold text-fuchsia-300 hover:underline"
              >
                Fund management &rarr;
              </Link>
            </div>
            {(() => {
              const rows = [
                { label: 'Total deposited (approved)', value: Number(funds.totalDeposited) || 0, bar: 'from-violet-500 to-fuchsia-500' },
                { label: 'Paid out (approved withdrawals)', value: Number(funds.totalWithdrawn) || 0, bar: 'from-sky-500 to-indigo-500' },
                { label: 'User main wallet liability', value: Number(funds.totalUserMainBalances) || 0, bar: 'from-emerald-500 to-teal-500' },
                { label: `Pending withdrawals (${funds.pendingWithdrawalsCount})`, value: Number(funds.pendingWithdrawalsAmount) || 0, bar: 'from-amber-400 to-orange-500' },
              ];
              const maxVal = Math.max(1, ...rows.map((r) => r.value));
              return (
                <div className="mt-3 space-y-2.5">
                  {rows.map((r) => (
                    <div key={r.label}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">{r.label}</span>
                        <span className="font-bold text-white">${formatUsdtDisplay(r.value)}</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-purple-950/70">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r ${r.bar}`}
                          style={{ width: `${Math.min(100, Math.max(2, (r.value / maxVal) * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                  <div className="pt-1 text-[11px] text-slate-400">
                    System Treasury Balance:{' '}
                    <strong className="text-slate-200">${formatUsdtDisplay(funds.treasuryBalance, 4)} USDT</strong>
                  </div>
                </div>
              );
            })()}
          </section>
        )}

        {/* 3. Control Modules Grid */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ADMIN_SECTIONS.map((s) => (
            <Link
              key={s.href}
              href={s.href}
              className="rixos-glass rounded-2xl p-4 transition hover:border-fuchsia-400/50"
            >
              <div className="text-sm font-bold text-white">{s.title}</div>
              <div className="mt-0.5 text-[11px] text-slate-400">{s.desc}</div>
            </Link>
          ))}
        </section>

        {/* 4. Latest Members + Quick Control Links */}
        {data && (
          <section className="rixos-glass rounded-2xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-300">
                  MEMBER DIRECTORY
                </div>
                <h2 className="text-base font-extrabold text-white">Recent accounts</h2>
              </div>
              <div className="flex gap-2">
                <Link
                  href="/admin/finance"
                  className="rounded-xl border border-purple-400/35 bg-[#120d26] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-purple-900/30"
                >
                  Open fund management
                </Link>
                <Link
                  href="/admin/members"
                  className="rounded-xl border border-fuchsia-400/45 bg-fuchsia-500/20 px-3 py-1.5 text-xs font-bold text-fuchsia-200 hover:bg-fuchsia-500/30"
                >
                  Manage members &rarr;
                </Link>
              </div>
            </div>

            <div className="mt-3 space-y-2">
              {data.users.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-col justify-between gap-1 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 sm:flex-row sm:items-center"
                >
                  <div className="text-[11px] text-slate-300">
                    <span className="font-bold text-white">{u.username}</span> · {u.email} · {u.role}
                    <span
                      className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        u.isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {u.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Combined: ${formatUsdtDisplay(u.combinedInvestmentUsdt)} · Directs: {u.activeDirectCount} · Rank: {u.differentialRankId}
                  </div>
                </div>
              ))}
              {data.users.length === 0 && (
                <p className="py-4 text-center text-xs text-slate-400">No members found.</p>
              )}
            </div>
          </section>
        )}
      </div>
    </PortalShell>
  );
}
