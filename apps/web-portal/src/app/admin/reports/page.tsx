'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';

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

interface MemberMini {
  isActive: boolean;
  isWorking: boolean;
  createdAt: string;
  activeDirectCount: number;
}

const STREAMS: Array<{ key: string; label: string; field: keyof IncomeSummaryRow; simple: string }> = [
  { key: 'PERSONAL_ROI', label: 'Personal ROI', field: 'personalRoiUsdt', simple: 'Apne package se roz ki income' },
  { key: 'DIRECT_REFERRAL', label: 'Direct Referral', field: 'directReferralUsdt', simple: 'Jisne direct refer kiya usko mila' },
  { key: 'GENERATION_LEVEL', label: 'Generation Level', field: 'generationLevelUsdt', simple: 'Team ke neeche levels se mila' },
  { key: 'EXCELLENCE_AWARD', label: 'Excellence Award', field: 'excellenceAwardUsdt', simple: 'Rank achievement par bonus' },
  { key: 'TEAM_BUSINESS_REWARD', label: 'Team Business Reward', field: 'teamBusinessRewardUsdt', simple: 'Poori team ke business par reward' },
  { key: 'DIFFERENTIAL_INCOME', label: 'Differential Income', field: 'differentialIncomeUsdt', simple: 'Upar wale ranked member ko farak mila' },
  { key: 'SAME_RANK_EXTRA_20', label: 'Same Rank Extra', field: 'sameRankExtraUsdt', simple: 'Direct sponsor same rank par extra' },
  { key: 'CHAMPION_POOL_PAYOUT', label: 'Champion Pool', field: 'championPoolPayoutUsdt', simple: 'Pool se payout (Day-100)' },
];

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-3">
      <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">{children}</span>
      <span className="h-px flex-1 bg-white/10" />
    </div>
  );
}

type Period = 'all' | 'monthly' | 'daily';

export default function AdminReportsPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [period, setPeriod] = useState<Period>('all');
  const [incomeRows, setIncomeRows] = useState<IncomeSummaryRow[]>([]);
  const [members, setMembers] = useState<MemberMini[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sm, inc, mem] = await Promise.all([
        apiFetch<DashboardSummary>('/admin/dashboard-summary').catch(() => null),
        apiFetch<IncomeSummaryRow[]>(`/admin/income-reports/summary?period=${period}`).catch(() => [] as IncomeSummaryRow[]),
        apiFetch<MemberMini[]>('/admin/members?limit=250').catch(() => [] as MemberMini[]),
      ]);
      setSummary(sm);
      setIncomeRows(Array.isArray(inc) ? inc : []);
      setMembers(Array.isArray(mem) ? mem : []);
      if (!sm) setError('Report data load nahi hua. Refresh karo.');
    } catch {
      setError('Report data load nahi hua. Refresh karo.');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void load();
  }, [load]);

  const streamTotals = useMemo(() => {
    return STREAMS.map((s) => ({
      ...s,
      amount: sumUsdt4(incomeRows.map((r) => String(r[s.field] ?? '0'))),
    }));
  }, [incomeRows]);
  const periodIncomeTotal = sumUsdt4(incomeRows.map((r) => r.totalIncomeUsdt));
  const streamMax = Math.max(1, ...streamTotals.map((s) => Number(s.amount) || 0));

  const memberFlow = useMemo(() => {
    const now = new Date();
    const todayKey = now.toISOString().slice(0, 10);
    const monthKey = now.toISOString().slice(0, 7);
    let joinedToday = 0;
    let joinedMonth = 0;
    let working = 0;
    let activeLogin = 0;
    let directs = 0;
    for (const m of members) {
      if (m.isWorking) working += 1;
      if (m.isActive) activeLogin += 1;
      directs += Number(m.activeDirectCount ?? 0);
      const d = String(m.createdAt ?? '').slice(0, 10);
      if (d === todayKey) joinedToday += 1;
      if (d.slice(0, 7) === monthKey) joinedMonth += 1;
    }
    return { joinedToday, joinedMonth, working, activeLogin, directs };
  }, [members]);

  const flowSteps = summary
    ? [
        {
          step: 'Step 1 · Deposit',
          title: 'Member ne paisa jama kiya',
          value: summary.wallets.totalInFundUsdt,
          note: `Aaj $${formatUsdtDisplay(summary.wallets.todayInFundUsdt)} jama hua`,
          href: '/admin/finance',
          cta: 'Deposits dekho',
        },
        {
          step: 'Step 2 · Package',
          title: 'Package laga, kaam shuru',
          value: summary.wallets.totalPackagesUsdt,
          note: `${summary.wallets.totalPackagesCount} packages · aaj $${formatUsdtDisplay(summary.wallets.todayPackagesUsdt)}`,
          href: '/admin/members',
          cta: 'Members dekho',
        },
        {
          step: 'Step 3 · Income',
          title: 'Income bani (saari types)',
          value: summary.incomes.totalIncomeUsdt,
          note: 'ROI + Direct + Level + Differential + sab',
          href: '/admin/income',
          cta: 'Har income alag dekho',
        },
        {
          step: 'Step 4 · Wallets',
          title: 'Income members ke wallets me',
          value: summary.wallets.totalInWalletsUsdt,
          note: 'Main + Earning wallets me abhi pada hai',
          href: '/admin/members',
          cta: 'Kis ke paas kitna hai',
        },
        {
          step: 'Step 5 · Withdrawal',
          title: 'Member ko paisa gaya',
          value: summary.withdrawals.totalNetUsdt,
          note: `Total maanga $${formatUsdtDisplay(summary.withdrawals.totalGrossUsdt)} · cut $${formatUsdtDisplay(summary.withdrawals.totalDeductionUsdt)} (Company 5% + Pool 5%)`,
          href: '/admin/finance',
          cta: 'Withdrawals dekho',
        },
      ]
    : [];

  const daysAsc = [...(summary?.dailyVolume.days ?? [])].reverse();
  const dayMax = Math.max(1, ...daysAsc.map((d) => Number(d.totalVolumeUsdt) || 0));

  return (
    <PortalShell requireAdmin>
      <div className="space-y-5">
        <section className="rixos-glass rounded-2xl p-4">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">Reports — Paisa Flow</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Deposit se withdrawal tak paisa kahan gaya, kis income me kitna bana, aur members ka flow — sab ek nazar me, bina member login kiye.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {([['all', 'All Time'], ['monthly', 'Is Month'], ['daily', 'Aaj']] as Array<[Period, string]>).map(([p, label]) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                aria-pressed={period === p}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-[0.98] ${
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
              onClick={() => void load()}
              disabled={loading}
              className="rounded-xl border border-purple-400/40 bg-purple-500/15 px-3.5 py-2 text-xs font-bold text-purple-100 transition hover:bg-purple-500/25 disabled:opacity-40"
            >
              {loading ? 'Loading…' : 'Refresh'}
            </button>
          </div>
        </section>

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">{error}</div>
        )}

        {loading && !summary ? (
          <p className="py-10 text-center text-xs text-slate-300">Report ban rahi hai…</p>
        ) : summary ? (
          <>
            <section aria-label="Money flow infographic">
              <SectionTitle>Paisa kahan se kahan jaata hai</SectionTitle>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                {flowSteps.map((s, i) => (
                  <div key={s.step} className="relative">
                    <Link href={s.href} className="block h-full rounded-2xl border border-white/10 bg-black/40 px-3.5 py-3.5 transition hover:border-amber-400/40">
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-500 to-orange-600 text-[11px] font-black text-white">{i + 1}</span>
                        <span className="text-[9px] font-black uppercase tracking-widest text-amber-300">{s.step}</span>
                      </div>
                      <div className="mt-2 text-xs font-bold text-slate-300">{s.title}</div>
                      <div className="mt-1 truncate text-lg font-black text-white">${formatUsdtDisplay(s.value)}</div>
                      <div className="mt-0.5 text-[10px] leading-snug text-slate-500">{s.note}</div>
                      <div className="mt-2 text-[10px] font-bold text-amber-300">{s.cta} &rsaquo;</div>
                    </Link>
                    {i < flowSteps.length - 1 && (
                      <div className="pointer-events-none absolute -right-1 top-1/2 z-10 hidden -translate-y-1/2 text-amber-400 lg:block" aria-hidden="true">&rsaquo;</div>
                    )}
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Withdrawal par: member ko 90% milta hai, 5% company ko, 5% Champion Pool me jaata hai.
              </p>
            </section>

            <section aria-label="Income by stream">
              <SectionTitle>
                Har income kitni bani — {period === 'all' ? 'All Time' : period === 'monthly' ? 'Is Month' : 'Aaj'} · Total ${formatUsdtDisplay(periodIncomeTotal)}
              </SectionTitle>
              <div className="rixos-glass space-y-2.5 rounded-2xl p-4">
                {streamTotals.map((s) => {
                  const amount = Number(s.amount) || 0;
                  const share = periodIncomeTotal !== '0.0000' && Number(periodIncomeTotal) > 0 ? ((amount / Number(periodIncomeTotal)) * 100).toFixed(1) : '0.0';
                  return (
                    <Link key={s.key} href={`/admin/income?type=${s.key}`} className="block rounded-xl px-2 py-1.5 transition hover:bg-white/[0.04]">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                        <span>
                          <span className="font-bold text-white">{s.label}</span>
                          <span className="ml-2 text-[10px] text-slate-500">{s.simple}</span>
                        </span>
                        <span className="font-black text-emerald-300">${formatUsdtDisplay(s.amount)} <span className="text-[10px] font-bold text-slate-400">({share}%)</span></span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/[0.07]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500"
                          style={{ width: `${Math.max(s.amount === '0.0000' ? 0 : 2, (amount / streamMax) * 100)}%` }}
                        />
                      </div>
                    </Link>
                  );
                })}
                <p className="pt-1 text-[11px] text-slate-500">Kisi bhi income par tap karo — uske saare members aur har credit ki detail khulegi.</p>
              </div>
            </section>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <section aria-label="Member flow">
                <SectionTitle>Member Flow — naye members aur team</SectionTitle>
                <div className="rixos-glass grid grid-cols-2 gap-2 rounded-2xl p-4 sm:grid-cols-3">
                  {[
                    ['Total Members', String(summary.members.total)],
                    ['Login Active', String(summary.members.active)],
                    ['Login Band (Frozen)', String(summary.members.inactive)],
                    ['Package Active (Working)', String(memberFlow.working || summary.members.active)],
                    ['Aaj naye jude', String(memberFlow.joinedToday)],
                    ['Is month naye jude', String(memberFlow.joinedMonth)],
                    ['Total Directs (sab ke)', String(memberFlow.directs)],
                    ['Withdrawal Blocked', String(summary.members.blocked)],
                    ['Pending Withdrawals', String(summary.withdrawals.pendingCount)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-[#120d24]/90 p-3">
                      <div className="truncate text-base font-extrabold text-white">{value}</div>
                      <div className="mt-0.5 text-[9px] font-bold uppercase tracking-widest text-slate-400">{label}</div>
                    </div>
                  ))}
                  <p className="col-span-full text-[11px] text-slate-500">
                    Kisi member ka poora data (kisne refer kiya, kitne directs, har income) chahiye to{' '}
                    <Link href="/admin/members" className="font-bold text-amber-300 hover:underline">Members</Link>{' '}
                    me uske naam par tap karo.
                  </p>
                </div>
              </section>

              <section aria-label="Daily volume 14 days">
                <SectionTitle>Pichhle 14 din — roz kitna naya package laga</SectionTitle>
                <div className="rixos-glass space-y-1.5 rounded-2xl p-4">
                  <div className="flex flex-wrap gap-2 pb-1 text-[11px] text-slate-400">
                    <span>14 din total: <b className="text-white">${formatUsdtDisplay(summary.dailyVolume.period14DaysUsdt)}</b></span>
                    <span>· Sabse bada din: <b className="text-white">{summary.dailyVolume.bestDay.date || '—'} (${formatUsdtDisplay(summary.dailyVolume.bestDay.totalVolumeUsdt)})</b></span>
                  </div>
                  {daysAsc.map((d) => (
                    <div key={d.date} className="flex items-center gap-2 text-[11px]">
                      <span className="w-20 shrink-0 font-mono text-slate-400">{d.date.slice(5)}</span>
                      <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                        <span
                          className="block h-full rounded-full bg-gradient-to-r from-violet-500 to-purple-500"
                          style={{ width: `${Math.max(Number(d.totalVolumeUsdt) > 0 ? 2 : 0, ((Number(d.totalVolumeUsdt) || 0) / dayMax) * 100)}%` }}
                        />
                      </span>
                      <span className="w-24 shrink-0 text-right font-bold text-white">${formatUsdtDisplay(d.totalVolumeUsdt)}</span>
                      <span className="hidden w-20 shrink-0 text-right text-slate-500 sm:block">{d.stakes} pkg · {d.clients} member</span>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <section aria-label="Aaj ka paisa">
              <SectionTitle>Aaj ka paisa</SectionTitle>
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                {[
                  ['Aaj Deposit aaya', summary.wallets.todayInFundUsdt],
                  ['Aaj Package laga', summary.wallets.todayPackagesUsdt],
                  ['Aaj Withdrawal gaya (member ko)', summary.withdrawals.todayNetUsdt],
                  ['Aaj Withdrawal maanga gaya (total)', summary.withdrawals.todayGrossUsdt],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-2xl bg-black/40 px-3 py-3">
                    <div className="truncate text-base font-black text-white">${formatUsdtDisplay(value)}</div>
                    <div className="mt-0.5 text-[9px] font-bold uppercase tracking-widest text-slate-400">{label}</div>
                  </div>
                ))}
              </div>
            </section>
          </>
        ) : null}
      </div>
    </PortalShell>
  );
}
