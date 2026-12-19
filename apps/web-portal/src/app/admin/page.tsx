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

const ADMIN_SECTIONS = [
  { href: '/admin/finance', title: 'Deposits & Withdrawals', desc: 'Verify deposits, approve/reject withdrawals (90/5/5).' },
  { href: '/admin/champion-pool', title: 'Champion Pool (100D)', desc: 'Pool status, Day-100 freeze and admin release.' },
  { href: '/admin/income', title: 'Income Monitoring', desc: 'Platform income reports by member and stream.' },
  { href: '/admin/settings', title: 'System Settings', desc: 'Company wallet, RPC, caps and fee configuration.' },
  { href: '/admin/audit-logs', title: 'Audit Logs', desc: 'Full administrative audit trail.' },
];

export default function SuperAdminPanelPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<AdminOverview>('/admin/overview')
      .then(setData)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Unable to load admin overview.'),
      )
      .finally(() => setLoading(false));
  }, []);

  const stats = data
    ? [
        ['Total Members', String(data.stats.totalUsers)],
        ['Active Members', String(data.stats.activeUsers)],
        ['Total Deposited', `$${formatUsdtDisplay(data.stats.totalDeposited)}`],
        ['Total Withdrawn', `$${formatUsdtDisplay(data.stats.totalWithdrawn)}`],
        ['User Main Balances', `$${formatUsdtDisplay(data.stats.totalUserMainBalances)}`],
        ['Active Packages', `${data.stats.activePackagesCount} · $${formatUsdtDisplay(data.stats.activePackagesVolume)}`],
        ['Pending Deposits', String(data.stats.pendingDepositsCount)],
        ['Pending Withdrawals', String(data.stats.pendingWithdrawalsCount)],
      ]
    : [];

  return (
    <PortalShell requireAdmin>
      <div className="space-y-4">
        <section className="rixos-glass rounded-2xl p-4">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">Super Admin Panel</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Master control — platform overview and management sections.
          </p>
          {error && <p className="mt-3 text-xs text-rose-300">{error}</p>}
          {loading ? (
            <p className="py-6 text-center text-xs text-slate-300">Loading platform overview…</p>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {stats.map(([label, value]) => (
                <div key={label} className="rounded-xl bg-[#120d24]/90 p-3 text-center">
                  <div className="text-[10px] text-slate-400">{label}</div>
                  <div className="mt-0.5 text-sm font-extrabold text-white">{value}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ADMIN_SECTIONS.map((s) => (
            <Link
              key={s.href}
              href={s.href}
              className="rixos-glass rounded-2xl p-4 transition hover:brightness-125"
            >
              <div className="text-sm font-bold text-white">{s.title}</div>
              <div className="mt-0.5 text-[11px] text-slate-400">{s.desc}</div>
            </Link>
          ))}
        </section>

        {data && (
          <section className="rixos-glass rounded-2xl p-4">
            <h2 className="text-sm font-bold text-white">Members (latest 100)</h2>
            <div className="mt-3 space-y-2">
              {data.users.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-col justify-between gap-1 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 sm:flex-row sm:items-center"
                >
                  <div className="text-[11px] text-slate-300">
                    <span className="font-bold text-white">{u.username}</span> · {u.email} ·{' '}
                    {u.role}
                    <span
                      className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        u.isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {u.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                    {u.isWorking && (
                      <span className="ml-1 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                        WORKING
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Combined: ${formatUsdtDisplay(u.combinedInvestmentUsdt)} · Directs:{' '}
                    {u.activeDirectCount} · Rank: {u.differentialRankId}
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
