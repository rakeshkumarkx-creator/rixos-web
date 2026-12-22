'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { AnimatedMoney, AnimatedBar, ProgressRing } from '@/components/viz';
import { apiFetch } from '@/lib/api';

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

/** Rank medallion colour scale — same tiers as the dashboard differential section. */
function rankTierColors(rankId: number): { a: string; b: string } {
  if (rankId >= 9) return { a: '#f0abfc', b: '#7c3aed' };
  if (rankId >= 7) return { a: '#a5f3fc', b: '#0e7490' };
  if (rankId >= 5) return { a: '#fde68a', b: '#b45309' };
  if (rankId >= 3) return { a: '#e2e8f0', b: '#64748b' };
  if (rankId >= 1) return { a: '#fdba74', b: '#9a3412' };
  return { a: '#94a3b8', b: '#334155' };
}

function DifferentialRankBadge({ rankId, className = 'h-32 w-32' }: { rankId: number; className?: string }) {
  const c = rankTierColors(rankId);
  const gid = `diff-page-rank-${rankId}`;
  return (
    <svg viewBox="0 0 120 120" className={className} role="img" aria-label={`Rank ${rankId} badge`}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={c.a} />
          <stop offset="100%" stopColor={c.b} />
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="56" fill="#0b0618" stroke={`url(#${gid})`} strokeWidth="2" />
      <circle cx="60" cy="60" r="49" fill="none" stroke={`url(#${gid})`} strokeWidth="1.2" strokeDasharray="3 4" opacity="0.8" />
      <path d="M60 22 L88 34 V58 C88 78 76 92 60 100 C44 92 32 78 32 58 V34 Z" fill={`url(#${gid})`} opacity="0.22" stroke={`url(#${gid})`} strokeWidth="2" strokeLinejoin="round" />
      <path d="M60 30 L80 39 V58 C80 73 71 84 60 91 C49 84 40 73 40 58 V39 Z" fill="none" stroke={`url(#${gid})`} strokeWidth="1.4" opacity="0.7" />
      <text x="60" y="66" textAnchor="middle" fontSize="30" fontWeight="900" fill="#ffffff">{rankId}</text>
      <path d="M47 76h26" stroke={`url(#${gid})`} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M60 14l1.8 3.8 4.2.5-3 3 .7 4.2-3.7-2-3.7 2 .7-4.2-3-3 4.2-.5L60 14z" fill={`url(#${gid})`} />
    </svg>
  );
}

export default function DifferentialDashboardPage() {
  const [data, setData] = useState<DifferentialDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await apiFetch<DifferentialDashboard>('/differential/dashboard'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <PortalShell>
        <main className="mx-auto w-full max-w-4xl px-4 py-8">
          <h1 className="text-2xl font-black tracking-tight text-white">Differential Income</h1>
          <div className="wo-diff-panel mt-4 rounded-3xl p-6 text-center" role="alert">
            <svg viewBox="0 0 24 24" className="mx-auto h-12 w-12 text-rose-400" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3zM12 10v4.5M12 17.5h.01" /></svg>
            <h2 className="mt-2 text-sm font-black text-white">Failed to Load Data</h2>
            <p className="mx-auto mt-1 max-w-xs text-xs text-slate-400">{error}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-4 rounded-xl bg-gradient-to-r from-[#9333EA] to-[#A855F7] px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-[0_8px_22px_rgba(147,51,234,0.4)] transition hover:brightness-110 active:scale-[0.98]"
            >
              Retry
            </button>
          </div>
        </main>
      </PortalShell>
    );
  }

  if (!data) {
    return (
      <PortalShell>
        <main className="mx-auto w-full max-w-4xl space-y-4 px-4 py-8" aria-label="Loading differential dashboard">
          <div className="h-10 w-64 animate-pulse rounded-xl bg-purple-500/20" />
          <div className="h-44 animate-pulse rounded-3xl border border-purple-500/20 bg-purple-950/30" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="h-40 animate-pulse rounded-3xl border border-purple-500/20 bg-purple-950/20" />
            <div className="h-40 animate-pulse rounded-3xl border border-purple-500/20 bg-purple-950/20" />
          </div>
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
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-percentage.png" alt="" className="h-12 w-12 shrink-0 object-contain" />
            <div>
            <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">Differential Income</h1>
            <p className="mt-0.5 text-xs text-slate-400">
              Your rank slab, leg qualification and differential earnings — calculated on eligible ROI base.
            </p>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Link href="/dashboard/income" className="hidden items-center rounded-full bg-white px-4 py-2 text-[11px] font-black text-[#17102c] shadow-[0_8px_20px_rgba(0,0,0,0.35)] transition hover:bg-violet-100 active:scale-[0.98] sm:inline-flex">
              Income Reports
            </Link>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              aria-label="Refresh differential data"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-white/5 text-slate-200 transition hover:bg-white/10 active:scale-95 disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" className={`h-4.5 w-4.5 ${loading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5" /></svg>
            </button>
          </div>
        </div>

        {/* Golden rank-ladder artwork */}
        <div className="rixos-enter relative overflow-hidden rounded-3xl shadow-[0_18px_44px_rgba(0,0,0,0.5)] ring-1 ring-amber-200/20" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/portal/assets/diff-ladder.webp" alt="" className="h-44 w-full object-cover sm:h-56" />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-4 pb-3 pt-12">
            <div className="text-[10px] font-black uppercase tracking-[0.22em] text-amber-200">Rank Ladder · 9 Ranks</div>
            <div className="mt-0.5 text-sm font-bold text-white">Every step unlocks a higher differential slab</div>
          </div>
        </div>

        {/* Hero: rank medallion + stats (infographic profile layout) */}
        <section className="wo-diff-panel rixos-enter overflow-hidden rounded-3xl p-4 sm:p-5" aria-label="Rank summary">
          <div className="grid items-center gap-5 sm:grid-cols-[180px_minmax(0,1fr)]">
            <div className="wo-diff-medallion flex flex-col items-center px-3 py-5 text-center">
              <div className="wo-diff-float">
                <DifferentialRankBadge rankId={data.currentRank} />
              </div>
              <div className="mt-2 max-w-full truncate text-base font-black text-white">{data.currentRankName}</div>
              <div className="mt-1.5 space-y-0.5 text-center">
                <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                  ROI Slab {data.currentRoiSlabPct}%
                </div>
                {data.nextRank && (
                  <div className="text-[10px] font-bold text-slate-400">
                    Next: {data.nextRank.rankName} · {data.nextRank.roiSlabPct}%
                  </div>
                )}
              </div>
              <div className="mt-3 w-full px-1">
                <div className="flex justify-between text-[9px] font-bold uppercase tracking-widest text-slate-500">
                  <span>Rank ladder</span>
                  <span className="text-violet-300">{data.currentRank} / 9</span>
                </div>
                <div className="mt-2 flex justify-between" aria-hidden="true">
                  {Array.from({ length: 9 }, (_, i) => (
                    <span key={i} style={{ animationDelay: `${i * 70}ms` }} className={`wo-ladder-dot h-2.5 w-2.5 rounded-full border ${i < data.currentRank ? 'border-amber-300 bg-amber-300' : 'border-purple-400/50 bg-purple-950'}`} />
                  ))}
                </div>
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-[#C084FC]">{/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/token-usdt.png" alt="" className="h-6 w-6 rounded-full object-contain" />Total Differential Earned</div>
              <div className="mt-1 truncate text-3xl font-black tracking-tight text-emerald-300 sm:text-4xl">
                <AnimatedMoney value={data.totalDifferentialIncomeUsdt} />
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded-2xl bg-black/40 px-3.5 py-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">{/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-crown.png" alt="" className="h-6 w-6 object-contain" />Same-Rank Extra (+{data.directSameRank.extraIncomeRatePct}%)</div>
                  <div className="mt-0.5 text-base font-black text-violet-300">
                    <AnimatedMoney value={data.totalExtraIncomeUsdt} />
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {data.directSameRank.status
                      ? `${data.directSameRank.sameRankDirectCount} direct(s) at your rank`
                      : 'No direct downline at your rank yet'}
                  </p>
                </div>
                <div className="rounded-2xl bg-black/40 px-3.5 py-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400"><svg viewBox="0 0 24 24" className="h-4 w-4 text-rose-300" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>Blocked Differential</div>
                  <div className="mt-0.5 text-base font-black text-rose-300">
                    <AnimatedMoney value={data.blockedDifferentialUsdt} />
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">Blocked by intermediate rank — audit record only</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Qualification ring + leg comparison */}
        <section className="wo-diff-panel rixos-enter rounded-3xl p-5 sm:p-6" style={{ animationDelay: '90ms' }} aria-label="Leg qualification">
          <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[auto_1fr]">
            <div className="mx-auto text-center">
              <ProgressRing pct={qualificationPct} size={176} stroke={13} gradientId="qualRing" from="#8b5cf6" to="#f59e0b">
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
                  <span className="text-xs font-bold uppercase tracking-widest text-[#C084FC]">First Leg Business</span>
                  <span className="text-base font-extrabold text-white">
                    <AnimatedMoney value={data.firstLegBusinessUsdt} />
                  </span>
                </div>
                <div className="h-4 overflow-hidden rounded-full bg-black/60">
                  <AnimatedBar pct={(firstLeg / barScale) * 100} className="bg-gradient-to-r from-violet-500 to-indigo-400" />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-widest text-violet-300">Second Leg Business</span>
                  <span className="text-base font-extrabold text-white">
                    <AnimatedMoney value={data.secondLegBusinessUsdt} />
                  </span>
                </div>
                <div className="relative">
                  <div className="h-4 overflow-hidden rounded-full bg-black/60">
                    <AnimatedBar pct={(secondLeg / barScale) * 100} className="bg-gradient-to-r from-sky-500 to-cyan-400" delayMs={120} />
                  </div>
                  <div
                    className="absolute -top-1 h-6 w-0.5 rounded bg-violet-300"
                    style={{ left: `${Math.min(100, (requiredSecond / barScale) * 100)}%` }}
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-400">
                  <span>
                    Second leg is <strong className="text-violet-200">{fmtPct(secondOfFirstPct)}</strong> of first leg
                  </span>
                  <span>
                    Required target: <strong className="text-white">${data.requiredSecondLegBusinessUsdt}</strong>
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-purple-200/70">
                  Rank rule: the second-leg target is <strong className="text-violet-200">25% of the first-leg target</strong> for the
                  next rank — the gold marker shows that target.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Flow diagram: downline ROI -> differential -> credited/blocked */}
        <section className="wo-diff-panel rixos-enter rounded-3xl p-5 sm:p-6" style={{ animationDelay: '180ms' }} aria-label="Differential flow">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-violet-300">{/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-percentage.png" alt="" className="h-8 w-8 object-contain" />How Differential Flows</h2>
          <svg viewBox="0 0 640 170" className="mt-4 w-full" role="img" aria-label="Differential income flow diagram">
            <defs>
              <linearGradient id="flowGold" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#A855F7" />
                <stop offset="100%" stopColor="#C084FC" />
              </linearGradient>
              <marker id="flowArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0 0L8 4L0 8z" fill="#C084FC" />
              </marker>
              <marker id="flowArrowAmber" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0 0L8 4L0 8z" fill="#f59e0b" />
              </marker>
            </defs>
            <path d="M150 62 L238 62" stroke="url(#flowGold)" strokeWidth="3" fill="none" markerEnd="url(#flowArrow)" className="flow-line" />
            <path d="M402 62 L490 62" stroke="url(#flowGold)" strokeWidth="3" fill="none" markerEnd="url(#flowArrow)" className="flow-line" />
            <path d="M402 88 C 450 118, 470 118, 518 104" stroke="#f59e0b" strokeWidth="2.5" fill="none" markerEnd="url(#flowArrowAmber)" className="flow-line" opacity="0.85" />
            <g>
              <rect x="10" y="26" width="140" height="72" rx="16" fill="rgba(147,51,234,0.22)" stroke="#A855F7" strokeWidth="1.5" />
              <text x="80" y="52" textAnchor="middle" fontSize="12" fontWeight="800" fill="#C084FC">DOWNLINE ROI</text>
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
        <section className="wo-diff-panel rixos-enter rounded-3xl p-5 sm:p-6" style={{ animationDelay: '270ms' }} aria-label="Credited versus blocked">
          <h2 className="text-sm font-bold uppercase tracking-widest text-violet-300">Credited vs Blocked</h2>
          <div className="mt-4 grid grid-cols-1 items-center gap-5 md:grid-cols-[auto_1fr]">
            <div className="mx-auto">
              <ProgressRing pct={creditedShare} size={150} stroke={14} gradientId="splitRing" from="#10b981" to="#34d399">
                <div className="text-2xl font-black text-emerald-300">{fmtPct(creditedShare)}</div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-slate-300">credited</div>
              </ProgressRing>
            </div>
            <div className="space-y-3">
              <div className="rounded-2xl bg-black/40 px-4 py-3">
                <div className="flex items-baseline justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-emerald-300">{/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-coins.png" alt="" className="h-6 w-6 object-contain" />Credited Differential</span>
                  <AnimatedMoney value={data.totalDifferentialIncomeUsdt} />
                </div>
              </div>
              <div className="rounded-2xl bg-black/40 px-4 py-3">
                <div className="flex items-baseline justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-violet-300"><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>Blocked Differential</span>
                  <AnimatedMoney value={data.blockedDifferentialUsdt} />
                </div>
              </div>
              <div className="rounded-2xl bg-black/40 px-4 py-3">
                <div className="flex items-baseline justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[#C084FC]">{/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-crown.png" alt="" className="h-6 w-6 object-contain" />Same-Rank Extra (+{data.directSameRank.extraIncomeRatePct}%)</span>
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
        <section className="wo-diff-panel rixos-enter rounded-3xl p-5 sm:p-6" style={{ animationDelay: '360ms' }} aria-label="Recent events">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-widest text-violet-300">Recent Differential / Extra Income</h2>
            <Link href="/dashboard/income" className="text-xs font-semibold text-violet-300 hover:text-violet-200">
              Income Reports &rarr;
            </Link>
          </div>
          {data.recentEvents.length === 0 ? (
            <div className="mt-3 rounded-2xl border border-white/10 bg-black/40 p-6 text-center">
              <p className="text-sm font-bold text-white">No differential events yet</p>
              <p className="mt-1 text-xs text-slate-400">When your downline earns ROI, differential entries will appear here.</p>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-white/[0.06]">
              {data.recentEvents.slice(0, 8).map((e) => {
                const isCredited = e.entryStatus === 'CREDITED';
                return (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                    <span className="flex min-w-0 items-center gap-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
{/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={e.incomeType === 'SAME_RANK_EXTRA_20' ? '/portal/assets/icon-crown.png' : '/portal/assets/icon-percentage.png'} alt="" className="h-9 w-9 shrink-0 object-contain" /> 
                      <span className="min-w-0">
                        <strong className="text-white">{e.incomeType === 'SAME_RANK_EXTRA_20' ? 'Same-Rank Extra' : 'Differential'}</strong>{' '}
                        <span className="text-slate-400">· {e.downlineRankName ?? '—'} · {new Date(e.transactionDate).toLocaleDateString()}</span>
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={`text-[10px] font-black uppercase tracking-wider ${isCredited ? 'text-emerald-300' : 'text-violet-300'}`}>
                        {isCredited ? 'Completed' : e.entryStatus}
                      </span>
                      <strong className={isCredited ? 'text-emerald-300' : 'text-violet-200'}>${e.incomeAmount}</strong>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </PortalShell>
  );
}
