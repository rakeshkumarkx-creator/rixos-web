'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { ActionMenu, AnimatedMoney, AnimatedBar, MedalSvg, ProgressRing } from '@/components/viz';

interface DifferentialDashboard {
  currentRank: number;
  currentRankName: string;
  currentRoiSlabPct: string;
  firstLegBusinessUsdt: string;
  secondLegBusinessUsdt: string;
  requiredSecondLegBusinessUsdt: string;
  blockedDifferentialUsdt: string;
  totalDifferentialIncomeUsdt: string;
  totalExtraIncomeUsdt: string;
  totalBlockedDifferentialUsdt?: string;
  nextRank?: {
    rankId: number;
    rankName: string;
    firstLegUsdt: string;
    secondLegUsdt: string;
    roiSlabPct: string;
  } | null;
  directSameRank: { status: boolean; sameRankDirectCount: number; extraIncomeRatePct: string };
  recentEvents: Array<{
    id: string;
    incomeType: string;
    entryStatus: string;
    downlineRankName: string | null;
    downlineRoiPct: string | null;
    eligibleRoiBase: string;
    appliedDifferentialPct: string | null;
    incomeAmount: string;
    transactionDate: string;
    qualificationStatus?: string;
  }>;
}

function num(v: string | number | undefined): number {
  const n = Number.parseFloat(String(v ?? '0'));
  return Number.isFinite(n) ? n : 0;
}

function fmtPct(n: number): string {
  return `${n.toFixed(1)}%`;
}

export default function DifferentialDashboardPage() {
  const [data, setData] = useState<DifferentialDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token =
      typeof window !== 'undefined'
        ? window.localStorage.getItem('accessToken') ?? window.localStorage.getItem('rixosAccessToken')
        : null;
    if (!token) {
      setError('Login required to view Differential Income dashboard.');
      return;
    }
    const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
    fetch(`${apiUrl}/differential/dashboard`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Dashboard request failed (${res.status})`);
        return (await res.json()) as DifferentialDashboard;
      })
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load dashboard.'));
  }, []);

  if (error) {
    return (
      <PortalShell>
        <main className="mx-auto w-full max-w-4xl px-4 py-8">
          <h1 className="text-2xl font-black tracking-tight text-white">DIFFERENTIAL INCOME</h1>
          <p className="rixos-glass mt-4 rounded-2xl px-4 py-3 text-sm text-amber-200">{error}</p>
        </main>
      </PortalShell>
    );
  }
  if (!data) {
    return (
      <PortalShell>
        <main className="mx-auto w-full max-w-4xl px-4 py-8">
          <h1 className="text-2xl font-black tracking-tight text-white">DIFFERENTIAL INCOME</h1>
          <p className="mt-4 text-sm text-slate-300">Loading…</p>
        </main>
      </PortalShell>
    );
  }

  const firstLeg = num(data.firstLegBusinessUsdt);
  const secondLeg = num(data.secondLegBusinessUsdt);
  const requiredSecond = num(data.requiredSecondLegBusinessUsdt);
  const qualificationPct = requiredSecond > 0 ? Math.min(100, (secondLeg / requiredSecond) * 100) : 0;
  const remainingSecond = Math.max(0, requiredSecond - secondLeg);
  const secondOfFirstPct = firstLeg > 0 ? (secondLeg / firstLeg) * 100 : 0;
  const credited = num(data.totalDifferentialIncomeUsdt);
  const blocked = num(data.totalBlockedDifferentialUsdt ?? data.blockedDifferentialUsdt);
  const splitTotal = credited + blocked;
  const creditedShare = splitTotal > 0 ? (credited / splitTotal) * 100 : 0;
  const barScale = Math.max(firstLeg, requiredSecond, secondLeg, 1);

  return (
    <PortalShell>
    <main className="mx-auto w-full max-w-4xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
      {/* Hero: rank medal + slab + total differential */}
      <section className="rixos-glass rixos-enter overflow-hidden rounded-3xl p-5 sm:p-6" aria-label="Rank summary">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-fuchsia-300">Member Hub</div>
          <ActionMenu
            items={[
              { label: 'Refresh Data', onClick: () => window.location.reload() },
              { label: 'Income Reports', href: '/dashboard/income' },
              { label: 'Dashboard Home', href: '/dashboard' },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <MedalSvg rank={data.currentRank} className="h-24 w-20 shrink-0 drop-shadow-[0_0_18px_rgba(245,158,11,0.45)]" />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-fuchsia-300">Differential Income</div>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
              Rank {data.currentRank} — {data.currentRankName}
            </h1>
            <div className="mt-2 flex flex-wrap gap-2">
              <span className="rounded-full border border-fuchsia-400/50 bg-fuchsia-500/15 px-3 py-1 text-xs font-bold text-fuchsia-200">
                ROI Slab {data.currentRoiSlabPct}%
              </span>
              {data.nextRank && (
                <span className="rounded-full border border-sky-400/40 bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-200">
                  Next: {data.nextRank.rankName} · {data.nextRank.roiSlabPct}%
                </span>
              )}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Total Differential Earned</div>
            <div className="mt-1 text-2xl font-black text-emerald-300 sm:text-3xl">
              <AnimatedMoney value={data.totalDifferentialIncomeUsdt} />
            </div>
            <div className="mt-1 text-xs text-slate-400">
              Same-rank extra (+{data.directSameRank.extraIncomeRatePct}%):{' '}
              <AnimatedMoney value={data.totalExtraIncomeUsdt} />
            </div>
          </div>
        </div>
      </section>

      {/* Qualification ring + leg comparison */}
      <section className="rixos-glass rixos-enter rounded-3xl p-5 sm:p-6" style={{ animationDelay: '90ms' }} aria-label="Leg qualification">
        <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[auto_1fr]">
          <div className="mx-auto text-center">
            <ProgressRing pct={qualificationPct} size={176} stroke={13} gradientId="qualRing">
              <div className="text-3xl font-black text-white">{fmtPct(qualificationPct)}</div>
              <div className="mt-0.5 text-[10px] font-bold uppercase tracking-widest text-purple-300">
                Second-leg
                <br />
                qualification
              </div>
            </ProgressRing>
            <div className="mt-1 text-xs text-slate-300">
              <AnimatedMoney value={data.secondLegBusinessUsdt} /> of <AnimatedMoney value={data.requiredSecondLegBusinessUsdt} />
            </div>
            <div className="text-[11px] text-slate-400">
              {remainingSecond > 0 ? (
                <>
                  <AnimatedMoney value={String(remainingSecond)} suffix="" /> USDT to go
                </>
              ) : (
                'Target reached'
              )}
            </div>
          </div>

          <div className="min-w-0 space-y-5">
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-widest text-sky-300">First Leg Business</span>
                <span className="text-base font-extrabold text-white">
                  <AnimatedMoney value={data.firstLegBusinessUsdt} />
                </span>
              </div>
              <div className="h-4 overflow-hidden rounded-full bg-purple-950/70">
                <AnimatedBar pct={(firstLeg / barScale) * 100} className="bg-gradient-to-r from-sky-500 to-blue-500" />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-widest text-fuchsia-300">Second Leg Business</span>
                <span className="text-base font-extrabold text-white">
                  <AnimatedMoney value={data.secondLegBusinessUsdt} />
                </span>
              </div>
              <div className="relative">
                <div className="h-4 overflow-hidden rounded-full bg-purple-950/70">
                  <AnimatedBar pct={(secondLeg / barScale) * 100} className="bg-gradient-to-r from-violet-500 to-fuchsia-500" delayMs={120} />
                </div>
                {/* 25% rule marker: second-leg target is 25% of the first-leg target for the next rank */}
                <div
                  className="absolute -top-1 h-6 w-0.5 rounded bg-amber-300 shadow-[0_0_8px_rgba(245,158,11,0.8)]"
                  style={{ left: `${Math.min(100, (requiredSecond / barScale) * 100)}%` }}
                  aria-hidden="true"
                />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-400">
                <span>
                  Second leg is <strong className="text-amber-200">{fmtPct(secondOfFirstPct)}</strong> of first leg
                </span>
                <span>
                  Required target: <strong className="text-white">${data.requiredSecondLegBusinessUsdt}</strong>
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-purple-200/70">
                Rank rule: the second-leg target is <strong className="text-amber-200">25% of the first-leg target</strong> for the
                next rank — the gold marker shows that target.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Flow diagram: downline ROI -> differential -> credited/blocked */}
      <section className="rixos-glass rixos-enter rounded-3xl p-5 sm:p-6" style={{ animationDelay: '180ms' }} aria-label="Differential flow">
        <h2 className="text-sm font-bold uppercase tracking-widest text-fuchsia-300">How Differential Flows</h2>
        <svg viewBox="0 0 640 170" className="mt-4 w-full" role="img" aria-label="Differential income flow diagram">
          <defs>
            <linearGradient id="flowGold" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#a855f7" />
              <stop offset="100%" stopColor="#d946ef" />
            </linearGradient>
            <marker id="flowArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0 0L8 4L0 8z" fill="#d946ef" />
            </marker>
            <marker id="flowArrowAmber" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0 0L8 4L0 8z" fill="#f59e0b" />
            </marker>
          </defs>
          <path d="M150 62 L238 62" stroke="url(#flowGold)" strokeWidth="3" fill="none" markerEnd="url(#flowArrow)" className="flow-line" />
          <path d="M402 62 L490 62" stroke="url(#flowGold)" strokeWidth="3" fill="none" markerEnd="url(#flowArrow)" className="flow-line" />
          <path d="M402 88 C 450 118, 470 118, 518 104" stroke="#f59e0b" strokeWidth="2.5" fill="none" markerEnd="url(#flowArrowAmber)" className="flow-line" opacity="0.85" />
          <g>
            <rect x="10" y="26" width="140" height="72" rx="16" fill="rgba(37,99,235,0.22)" stroke="#60a5fa" strokeWidth="1.5" />
            <text x="80" y="52" textAnchor="middle" fontSize="12" fontWeight="800" fill="#93c5fd">DOWNLINE ROI</text>
            <text x="80" y="76" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">
              {data.recentEvents[0]?.downlineRoiPct ? `${Number(data.recentEvents[0].downlineRoiPct).toFixed(2)}%` : '—'}
            </text>
          </g>
          <g>
            <rect x="240" y="26" width="162" height="72" rx="16" fill="rgba(168,85,247,0.22)" stroke="#c084fc" strokeWidth="1.5" />
            <text x="321" y="52" textAnchor="middle" fontSize="12" fontWeight="800" fill="#d8b4fe">DIFFERENTIAL RATE</text>
            <text x="321" y="76" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">
              {data.recentEvents[0]?.appliedDifferentialPct ? `${Number(data.recentEvents[0].appliedDifferentialPct).toFixed(2)}%` : '—'}
            </text>
          </g>
          <g>
            <rect x="492" y="26" width="138" height="72" rx="16" fill="rgba(16,185,129,0.2)" stroke="#34d399" strokeWidth="1.5" />
            <text x="561" y="52" textAnchor="middle" fontSize="12" fontWeight="800" fill="#6ee7b7">CREDITED</text>
            <text x="561" y="76" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">${data.totalDifferentialIncomeUsdt}</text>
          </g>
          <g>
            <rect x="462" y="112" width="168" height="46" rx="14" fill="rgba(245,158,11,0.16)" stroke="#f59e0b" strokeWidth="1.5" />
            <text x="546" y="132" textAnchor="middle" fontSize="11" fontWeight="800" fill="#fcd34d">BLOCKED (until qualified)</text>
            <text x="546" y="150" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">${data.blockedDifferentialUsdt}</text>
          </g>
          <text x="320" y="162" textAnchor="middle" fontSize="11" fill="#c4b5fd">
            Eligible ROI base flows through your rank slab — the gap vs downline slab is credited, the rest stays blocked.
          </text>
        </svg>
      </section>

      {/* Credited vs blocked split + same-rank */}
      <section className="rixos-glass rixos-enter rounded-3xl p-5 sm:p-6" style={{ animationDelay: '270ms' }} aria-label="Credited versus blocked">
        <h2 className="text-sm font-bold uppercase tracking-widest text-fuchsia-300">Credited vs Blocked</h2>
        <div className="mt-4 grid grid-cols-1 items-center gap-5 md:grid-cols-[auto_1fr]">
          <div className="mx-auto">
            <ProgressRing pct={creditedShare} size={150} stroke={14} gradientId="splitRing" from="#10b981" to="#34d399">
              <div className="text-2xl font-black text-emerald-300">{fmtPct(creditedShare)}</div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-300">credited</div>
            </ProgressRing>
          </div>
          <div className="space-y-3">
            <div className="rixos-tile rounded-2xl px-4 py-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-bold uppercase tracking-widest text-emerald-300">Credited Differential</span>
                <AnimatedMoney value={data.totalDifferentialIncomeUsdt} />
              </div>
            </div>
            <div className="rixos-tile rounded-2xl px-4 py-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-bold uppercase tracking-widest text-amber-300">Blocked Differential</span>
                <AnimatedMoney value={data.blockedDifferentialUsdt} />
              </div>
            </div>
            <div className="rixos-tile rounded-2xl px-4 py-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-bold uppercase tracking-widest text-sky-300">Same-Rank Extra (+{data.directSameRank.extraIncomeRatePct}%)</span>
                <AnimatedMoney value={data.totalExtraIncomeUsdt} />
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                {data.directSameRank.status
                  ? `${data.directSameRank.sameRankDirectCount} direct(s) at your rank`
                  : 'No direct downline at your rank yet'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Recent events */}
      <section className="rixos-glass rixos-enter rounded-3xl p-5 sm:p-6" style={{ animationDelay: '360ms' }} aria-label="Recent events">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-widest text-fuchsia-300">Recent Differential / Extra Income</h2>
          <Link href="/dashboard/income" className="text-xs font-semibold text-fuchsia-300 hover:text-fuchsia-200">
            Income Reports &rarr;
          </Link>
        </div>
        {data.recentEvents.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">No differential events yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-purple-400/15">
            {data.recentEvents.slice(0, 8).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                <span className="min-w-0">
                  <strong className="text-white">{e.incomeType === 'SAME_RANK_EXTRA_20' ? 'Same-Rank Extra' : 'Differential'}</strong>{' '}
                  <span className="text-slate-400">· {e.downlineRankName ?? '—'} · {new Date(e.transactionDate).toLocaleDateString()}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${e.entryStatus === 'CREDITED' ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200' : 'border-amber-400/50 bg-amber-500/15 text-amber-200'}`}>
                    {e.entryStatus}
                  </span>
                  <strong className="text-white">${e.incomeAmount}</strong>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
    </PortalShell>
  );
}
