'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ActionMenu, AnimatedBar, AnimatedMoney, AnimatedNumber, ProgressRing, TrophySvg } from '@/components/viz';
import PortalShell from '@/components/PortalShell';
import MemberHumanIcon from '@/components/MemberHumanIcon';

interface RankLeaderInfo {
  userId: string;
  email: string;
  differentialRankId: number;
  rankName: string;
  cumulativeLegBusinessUsdt: string;
  frozenAt?: string | null;
  isFrozen?: boolean;
}

interface PoolDistributionItem {
  cycleId: string;
  cycleNumber: number;
  totalCollectedUsdt: string;
  startedAt: string | null;
  endsAt: string | null;
  frozenAt: string | null;
  releasedAt: string | null;
  releasedByAdminId: string | null;
  winner: {
    userId: string;
    email: string;
    rankId: number;
    rankName: string;
    amountUsdt: string;
    splitPct: string;
    releasedAt: string;
  } | null;
}

interface ChampionPoolStatusResponse {
  activeCycle: {
    id: string;
    cycleNumber: number;
    status: 'AWAITING_FIRST_CONTRIBUTION' | 'COLLECTING' | 'PENDING_ADMIN_APPROVAL' | 'RELEASED';
    totalPoolCollectionUsdt: string;
    startedAt: string | null;
    endsAt: string | null;
    frozenAt: string | null;
    remainingDaysCountdown: number;
    remainingMs: number;
    day100Completed: boolean;
  } | null;
  currentHighestRankHolder: RankLeaderInfo | null;
  winnerDetails: RankLeaderInfo | null;
  distributionHistory: PoolDistributionItem[];
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
}

function FlowArrow({ label }: { label: string }) {
  return (
    <div className="flex shrink-0 flex-col items-center gap-1 px-1" aria-hidden="true">
      <svg viewBox="0 0 48 20" className="h-4 w-10 min-w-8">
        <path d="M2 10 H38" stroke="url(#poolArrowGrad)" strokeWidth="3" strokeLinecap="round" className="flow-line" fill="none" />
        <path d="M36 3 L46 10 L36 17 Z" fill="#f59e0b" />
        <defs>
          <linearGradient id="poolArrowGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#a855f7" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
        </defs>
      </svg>
      <span className="text-[9px] font-bold uppercase tracking-wide text-violet-200">{label}</span>
    </div>
  );
}

export default function ChampionPoolMemberPage() {
  const [data, setData] = useState<ChampionPoolStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
      const res = await fetch(`${apiUrl}/champion-pool/status`, { credentials: 'include' });
      if (!res.ok) {
        throw new Error(`Failed to load Champion Pool status (${res.status})`);
      }
      const json = (await res.json()) as ChampionPoolStatusResponse;
      setData(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load Champion Pool status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  if (loading) {
    return (
      <PortalShell>
        <main className="mx-auto w-full max-w-4xl px-4 py-8">
          <h1 className="text-2xl font-black tracking-tight text-white">LEADERSHIP CHAMPION POOL (100 DAYS)</h1>
          <p className="mt-4 text-sm text-slate-300">Loading pool data…</p>
        </main>
      </PortalShell>
    );
  }

  if (error) {
    return (
      <PortalShell>
        <main className="mx-auto w-full max-w-4xl px-4 py-8">
          <h1 className="text-2xl font-black tracking-tight text-white">LEADERSHIP CHAMPION POOL (100 DAYS)</h1>
          <div className="rixos-glass mt-4 rounded-2xl p-4 text-sm text-violet-200">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void loadStatus()}
            className="mt-3 rounded-xl bg-gradient-to-r from-violet-600 to-violet-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-purple-500/30 transition hover:brightness-110"
          >
            Retry
          </button>
          </div>
        </main>
      </PortalShell>
    );
  }

  const cycle = data?.activeCycle ?? null;
  const latestReleased = data?.distributionHistory[0] ?? null;
  const holder = data?.currentHighestRankHolder ?? null;
  const remainingDays = cycle
    ? cycle.status === 'AWAITING_FIRST_CONTRIBUTION'
      ? 100
      : cycle.day100Completed
        ? 0
        : cycle.remainingDaysCountdown
    : 100;
  const elapsedPct = Math.max(0, Math.min(100, ((100 - remainingDays) / 100) * 100));

  return (
    <PortalShell>
    <main className="mx-auto w-full max-w-4xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
      {/* Trophy hero */}
      <section className="rixos-glass rixos-enter relative overflow-hidden rounded-3xl p-5 text-center sm:p-7" aria-label="Champion pool hero">
        <div className="flex items-center justify-between gap-3 text-left">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-violet-300">Leadership Champion Pool</div>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-4xl">100-Day Champion Pool</h1>
            <p className="mt-1 text-xs text-slate-300 sm:text-sm">
              5% of every approved withdrawal · 100% awarded to the Day-100 highest active rank holder
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void loadStatus()}
              className="rounded-xl border border-purple-400/40 bg-purple-950/50 px-3 py-1.5 text-xs font-semibold text-purple-100 transition hover:bg-purple-800/50"
            >
              Refresh
            </button>
            <ActionMenu
              items={[
                { label: 'Refresh Pool Data', onClick: () => void loadStatus() },
                { label: 'Differential Income', href: '/differential' },
                { label: 'Dashboard Home', href: '/dashboard' },
              ]}
            />
          </div>
        </div>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/portal/assets/champion-trophy.webp" alt="Champion trophy" className="mx-auto mt-3 h-60 w-60 rounded-[2rem] object-cover shadow-[0_24px_60px_rgba(245,158,11,0.35)] ring-1 ring-amber-200/25 sm:h-72 sm:w-72" />

        {cycle ? (
          <>
            <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-slate-400">
              Total Pool Collection · Cycle #{cycle.cycleNumber}
            </div>
            <div className="mt-1 text-4xl font-black text-emerald-300 sm:text-5xl">
              <AnimatedMoney value={cycle.totalPoolCollectionUsdt} />
            </div>
            <div className="mt-3 flex items-center justify-center gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-200">
                <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
                {cycle.status.replaceAll('_', ' ')}
              </span>
              <span className="text-xs text-slate-400">Ends {formatDate(cycle.endsAt)}</span>
            </div>
            <div className="mx-auto mt-4 max-w-md">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-slate-400">
                <span>Day 0</span>
                <span className="text-violet-200">{elapsedPct.toFixed(0)}% collected journey</span>
                <span>Day 100</span>
              </div>
              <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-purple-950/80">
                <AnimatedBar pct={elapsedPct} className="bg-gradient-to-r from-amber-300 via-amber-500 to-amber-600" />
              </div>
            </div>
          </>
        ) : (
          <p className="mt-3 text-sm text-slate-300">No active Champion Pool cycle is currently initialized.</p>
        )}
      </section>

      {/* 100-day circular countdown + collection flow */}
      {cycle && (
        <section className="rixos-glass rixos-enter rounded-3xl p-5 sm:p-6" style={{ animationDelay: '90ms' }} aria-label="Countdown and flow">
          <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[auto_1fr]">
            <div className="mx-auto text-center">
              <ProgressRing pct={elapsedPct} size={176} stroke={13} gradientId="poolRing" from="#8b5cf6" to="#f59e0b">
                <div className="text-4xl font-black text-white">
                  <AnimatedNumber value={remainingDays} />
                </div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-violet-200">days remaining</div>
                <div className="mt-0.5 text-[10px] text-slate-400">of 100-day cycle</div>
              </ProgressRing>
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold uppercase tracking-widest text-violet-300">How The Pool Builds</h2>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-1 md:justify-start">
                <div className="rixos-tile min-w-[104px] rounded-2xl px-3 py-2.5 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-money-bag.png" alt="" className="mx-auto mb-1.5 h-9 w-9 object-contain" />
                  <div className="text-[10px] font-bold uppercase tracking-wide text-sky-300">Withdrawal</div>
                  <div className="mt-0.5 text-sm font-extrabold text-white">Approved</div>
                </div>
                <FlowArrow label="5% in" />
                <div className="rixos-tile min-w-[104px] rounded-2xl px-3 py-2.5 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-coins.png" alt="" className="mx-auto mb-1.5 h-9 w-9 object-contain" />
                  <div className="text-[10px] font-bold uppercase tracking-wide text-violet-300">Pool</div>
                  <div className="mt-0.5 text-sm font-extrabold text-white">
                    <AnimatedMoney value={cycle.totalPoolCollectionUsdt} />
                  </div>
                </div>
                <FlowArrow label="Day 100" />
                <div className="rixos-tile min-w-[104px] rounded-2xl px-3 py-2.5 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-trophy.png" alt="" className="mx-auto mb-1.5 h-9 w-9 object-contain" />
                  <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-300">Winner</div>
                  <div className="mt-0.5 text-sm font-extrabold text-white">100% payout</div>
                </div>
              </div>
              <p className="mt-4 text-xs leading-relaxed text-slate-300">
                Every approved withdrawal contributes <strong className="text-violet-200">5%</strong> to the pool. On Day 100 the
                highest active rank holder wins <strong className="text-emerald-200">100% of the collected pool</strong>.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rixos-tile rounded-xl px-3 py-2">
                  <div className="text-slate-400">Started</div>
                  <div className="mt-0.5 font-semibold text-white">{formatDate(cycle.startedAt)}</div>
                </div>
                <div className="rixos-tile rounded-xl px-3 py-2">
                  <div className="text-slate-400">Ends</div>
                  <div className="mt-0.5 font-semibold text-white">{formatDate(cycle.endsAt)}</div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Leadership podium: current highest rank holder */}
      {holder && (
        <section className="rixos-glass rixos-enter rounded-3xl p-5 text-center sm:p-6" style={{ animationDelay: '180ms' }} aria-label="Leading rank holder">
          <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-violet-300">Current Highest Rank Holder</div>
          <div className="mx-auto mt-4 w-full max-w-sm">
            <svg viewBox="0 0 320 190" className="w-full" role="img" aria-label="Leadership podium">
              <defs>
                <linearGradient id="podiumGold" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#7c3aed" />
                  <stop offset="100%" stopColor="#3b1470" />
                </linearGradient>
                <linearGradient id="podiumTop" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fde68a" />
                  <stop offset="100%" stopColor="#f59e0b" />
                </linearGradient>
              </defs>
              <circle cx="160" cy="52" r="30" fill="rgba(245,158,11,0.18)" stroke="#f59e0b" strokeWidth="2" />
              <path d="M150 30l3.5 7 7.8 1.1-5.6 5.5 1.3 7.7-7-3.7-7 3.7 1.3-7.7-5.6-5.5 7.8-1.1L150 30z" fill="#fde68a" />
              <text x="160" y="98" textAnchor="middle" fontSize="20" fontWeight="900" fill="#f59e0b">1</text>
              <path d="M96 92h128l10 74H86L96 92z" fill="url(#podiumGold)" stroke="#a855f7" strokeWidth="1.5" />
              <rect x="96" y="92" width="128" height="12" rx="4" fill="url(#podiumTop)" opacity="0.9" />
              <text x="160" y="140" textAnchor="middle" fontSize="17" fontWeight="900" fill="#ffffff">
                {holder.rankName}
              </text>
              <text x="160" y="158" textAnchor="middle" fontSize="11" fill="#e9d5ff">
                Rank #{holder.differentialRankId} · ${holder.cumulativeLegBusinessUsdt}
              </text>
            </svg>
          </div>
          <MemberHumanIcon className="mx-auto -mt-2 h-16 w-16" />
          <p className="mt-1 truncate text-xs text-slate-300">{holder.email}</p>
          <p className="mt-1 text-[11px] text-slate-400">
            Leading the pool right now — the Day-100 holder takes the full collection.
          </p>
        </section>
      )}

      {/* Winner / latest released */}
      {(data?.winnerDetails || latestReleased?.winner) && (
        <section className="rixos-glass rixos-enter rounded-3xl border-emerald-400/40 p-5 sm:p-6" style={{ animationDelay: '240ms' }} aria-label="Winner">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-emerald-300">
            {/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-trophy.png" alt="" className="h-8 w-8 object-contain" />
            <span>
            {data?.winnerDetails?.isFrozen
              ? 'Day-100 Frozen Winner (Pending Admin Release)'
              : data?.winnerDetails
                ? 'Day-100 Winner Details'
                : `Latest Released Winner (Cycle #${latestReleased?.cycleNumber})`}
          </span></h2>
          {data?.winnerDetails ? (
            <div className="mt-3 grid grid-cols-1 gap-2.5 text-sm sm:grid-cols-3">
              <div className="rixos-tile rounded-xl px-3 py-2.5"><div className="text-[11px] text-slate-400">Winner</div><div className="mt-0.5 font-semibold text-white">{data.winnerDetails.email}</div></div>
              <div className="rixos-tile rounded-xl px-3 py-2.5"><div className="text-[11px] text-slate-400">Rank</div><div className="mt-0.5 font-semibold text-white">{data.winnerDetails.rankName} (#{data.winnerDetails.differentialRankId})</div></div>
              <div className="rixos-tile rounded-xl px-3 py-2.5"><div className="text-[11px] text-slate-400">Qualifying Business</div><div className="mt-0.5 font-semibold text-white">${data.winnerDetails.cumulativeLegBusinessUsdt}</div></div>
            </div>
          ) : (
            latestReleased?.winner && (
              <div className="mt-3 grid grid-cols-1 gap-2.5 text-sm sm:grid-cols-4">
                <div className="rixos-tile rounded-xl px-3 py-2.5"><div className="text-[11px] text-slate-400">Winner</div><div className="mt-0.5 font-semibold text-white">{latestReleased.winner.email}</div></div>
                <div className="rixos-tile rounded-xl px-3 py-2.5"><div className="text-[11px] text-slate-400">Rank</div><div className="mt-0.5 font-semibold text-white">{latestReleased.winner.rankName}</div></div>
                <div className="rixos-tile rounded-xl px-3 py-2.5"><div className="text-[11px] text-slate-400">Released Payout</div><div className="mt-0.5 font-semibold text-emerald-300">${latestReleased.winner.amountUsdt} USDT ({latestReleased.winner.splitPct}%)</div></div>
                <div className="rixos-tile rounded-xl px-3 py-2.5"><div className="text-[11px] text-slate-400">Released At</div><div className="mt-0.5 font-semibold text-white">{formatDate(latestReleased.winner.releasedAt)}</div></div>
              </div>
            )
          )}
        </section>
      )}

      {/* Distribution history */}
      <section className="rixos-glass rixos-enter rounded-3xl p-5 sm:p-6" style={{ animationDelay: '300ms' }} aria-label="Distribution history">
        <h2 className="text-sm font-bold uppercase tracking-widest text-violet-300">Pool Distribution History</h2>
        {!data || data.distributionHistory.length === 0 ? (
          <p className="rixos-tile mt-3 rounded-2xl px-4 py-3 text-sm text-slate-300">
            No Champion Pool cycles have been released yet — the first winner will be crowned on Day 100.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-slate-400">
                <tr className="border-b border-purple-400/20">
                  <th className="px-3 py-2.5">Cycle</th>
                  <th className="px-3 py-2.5">Winner</th>
                  <th className="px-3 py-2.5">Rank</th>
                  <th className="px-3 py-2.5">Pool Released</th>
                  <th className="px-3 py-2.5">Share</th>
                  <th className="px-3 py-2.5">Released Date</th>
                </tr>
              </thead>
              <tbody>
                {data.distributionHistory.map((item) => (
                  <tr key={item.cycleId} className="border-b border-purple-400/10">
                    <td className="px-3 py-2.5 font-medium text-white">#{item.cycleNumber}</td>
                    <td className="px-3 py-2.5 text-slate-200"><span className="flex items-center gap-2">{/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-trophy.png" alt="" className="h-6 w-6 shrink-0 object-contain" />{item.winner?.email ?? '—'}</span></td>
                    <td className="px-3 py-2.5 text-slate-200">
                      {item.winner ? `${item.winner.rankName} (#${item.winner.rankId})` : '—'}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-emerald-400">
                      ${item.winner ? item.winner.amountUsdt : item.totalCollectedUsdt} USDT
                    </td>
                    <td className="px-3 py-2.5 text-slate-200">{item.winner ? `${item.winner.splitPct}%` : '—'}</td>
                    <td className="px-3 py-2.5 text-slate-300">{formatDate(item.winner?.releasedAt ?? item.releasedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
    </PortalShell>
  );
}
