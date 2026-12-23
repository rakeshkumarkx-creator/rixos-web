'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import PortalShell from '@/components/PortalShell';
import { AnimatedBar } from '@/components/viz';
import { apiFetch, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';

interface TeamSlab {
  slabIndex: number;
  slabBv: number;
  powerLegBv: number;
  otherLegsBv: number;
  rewardUsdt: number;
  claimCount: number;
  lastClaimedAt: string | null;
  requalifyDeadlineAt: string | null;
  inCooldown: boolean;
  requiredPowerBv: string;
  requiredOtherBv: string;
  eligibleNow: boolean;
}

interface TeamRewardStatus {
  powerLegId: string | null;
  powerLegBv: string;
  otherLegsBv: string;
  totalFreshBv: string;
  slabs: TeamSlab[];
}

function pctOf(part: string, whole: string): number {
  const p = Number(part);
  const w = Number(whole);
  if (!Number.isFinite(p) || !Number.isFinite(w) || w <= 0) return 0;
  return Math.min(100, Math.max(0, (p / w) * 100));
}

function remainingBv(required: string, actual: string): string {
  const diff = Number(required) - Number(actual);
  return diff > 0 ? diff.toFixed(2) : '0.00';
}

/** Progress respects BOTH legs: the limiting leg caps overall progress. */
function rewardProgressPct(slab: TeamSlab, powerBv: string, otherBv: string): number {
  return Math.min(pctOf(powerBv, slab.requiredPowerBv), pctOf(otherBv, slab.requiredOtherBv));
}

function RewardGiftIcon({ className = 'h-16 w-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="woGift" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#C084FC" />
          <stop offset="55%" stopColor="#A855F7" />
          <stop offset="100%" stopColor="#6B21A8" />
        </linearGradient>
      </defs>
      <rect x="3.5" y="8" width="17" height="13" rx="2" fill="url(#woGift)" />
      <rect x="2.8" y="5.2" width="18.4" height="3.4" rx="1.2" fill="#9333EA" />
      <path d="M12 8.6v12.4" stroke="#ede9fe" strokeWidth="1.6" />
      <path d="M12 5.2C10.6 5.2 9.4 4.2 9.4 3c0-.8.6-1.5 1.4-1.5 1.5 0 1.7 2 1.2 3.7zm0 0c1.4 0 2.6-1 2.6-2.2 0-.8-.6-1.5-1.4-1.5-1.5 0-1.7 2-1.2 3.7z" fill="#C084FC" transform="translate(0 1.4)" />
      <ellipse cx="12" cy="22.2" rx="8" ry="1.3" fill="rgba(168,85,247,0.45)" />
    </svg>
  );
}

export default function MemberTeamRewardsPage() {
  const realMoneyEnabled = isRealMoneyOperationsEnabled();
  const [data, setData] = useState<TeamRewardStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [claimingSlab, setClaimingSlab] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await apiFetch<TeamRewardStatus>('/team-business-reward/status'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load team rewards.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleClaim = async (slabIndex: number) => {
    if (!realMoneyEnabled) return;
    setClaimingSlab(slabIndex);
    setNotice(null);
    try {
      await apiFetch('/team-business-reward/claim', {
        method: 'POST',
        body: JSON.stringify({ slabIndex }),
      });
      setNotice({ text: `Reward ${slabIndex} claimed successfully.` });
      await load();
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : 'Reward claim failed.',
        isError: true,
      });
    } finally {
      setClaimingSlab(null);
    }
  };

  const derived = useMemo(() => {
    if (!data) return null;
    const totalEarned = sumUsdt4(data.slabs.map((s) => (Number(s.rewardUsdt) * s.claimCount).toFixed(4)));
    const achievedCount = data.slabs.filter((s) => s.claimCount > 0).length;
    const eligibleCount = data.slabs.filter((s) => s.eligibleNow).length;
    const nextSlab = data.slabs.find((s) => s.claimCount === 0) ?? data.slabs[data.slabs.length - 1] ?? null;
    const power = Number(data.powerLegBv);
    const other = Number(data.otherLegsBv);
    const actualTotal = power + other;
    return {
      totalEarned,
      achievedCount,
      eligibleCount,
      nextSlab,
      powerPct: actualTotal > 0 ? (power / actualTotal) * 100 : 0,
      otherPct: actualTotal > 0 ? (other / actualTotal) * 100 : 0,
      history: data.slabs
        .filter((s) => s.claimCount > 0 && s.lastClaimedAt)
        .sort((a, b) => new Date(b.lastClaimedAt as string).getTime() - new Date(a.lastClaimedAt as string).getTime()),
    };
  }, [data]);

  return (
    <PortalShell>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-purple-400/40 bg-purple-500/15 text-[#C084FC]">
              <svg viewBox="0 0 24 24" className="h-5.5 w-5.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="8" width="17" height="13" rx="2" /><path d="M12 8v13M3 12.5h18M7.5 8a2.5 2.5 0 0 1 2.5-2.5c1.4 0 2 1.2 2 2.5m0 0c0-1.3.6-2.5 2-2.5A2.5 2.5 0 0 1 16.5 8" /></svg>
            </span>
            <div>
              <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">Rewards</h1>
              <p className="mt-0.5 text-xs text-slate-400">
                Track your team business rewards and qualification progress.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            aria-label="Refresh rewards"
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
        {notice && (
          <div
            className={`rounded-2xl border px-4 py-3 text-xs ${
              notice.isError
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
            }`}
          >
            {notice.text}
          </div>
        )}

        {loading ? (
          <div className="space-y-4" aria-label="Loading rewards">
            <div className="h-36 animate-pulse rounded-3xl border border-purple-500/20 bg-purple-950/30" />
            <div className="h-28 animate-pulse rounded-3xl border border-purple-500/20 bg-purple-950/20" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => <div key={i} className="h-40 animate-pulse rounded-3xl border border-purple-500/20 bg-purple-950/20" />)}
            </div>
          </div>
        ) : !data || !derived ? (
          <div className="rounded-3xl border border-purple-500/25 bg-black/40 p-8 text-center">
            <RewardGiftIcon className="mx-auto h-14 w-14 opacity-60" />
            <h2 className="mt-3 text-sm font-black text-white">No reward data available</h2>
            <p className="mx-auto mt-1 max-w-xs text-xs text-slate-400">
              Your team business rewards will appear here once data is available from the backend.
            </p>
          </div>
        ) : (
          <>
            {/* Hero Summary */}
            <section className="wo-reward-hero relative overflow-hidden rounded-3xl p-5 sm:p-6" aria-label="Reward summary">
              <div className="relative flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#C084FC]">Total Rewards Earned</div>
                  <div className="mt-1 truncate text-3xl font-black tracking-tight text-white sm:text-4xl">
                    ${formatUsdtDisplay(derived.totalEarned)}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-purple-100/80">USDT (BEP-20)</div>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/portal/assets/icon-gift.png" alt="" className="h-24 w-24 shrink-0 object-contain drop-shadow-[0_14px_30px_rgba(245,158,11,0.4)] sm:h-28 sm:w-28" />
              </div>
              <div className="relative mt-4 grid grid-cols-2 gap-2.5 border-t border-white/15 pt-4">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-purple-200/80">Rewards Achieved</div>
                  <div className="mt-0.5 text-lg font-black text-white">{derived.achievedCount} <span className="text-xs font-semibold text-purple-200/70">of 15</span></div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-purple-200/80">Eligible to Claim</div>
                  <div className="mt-0.5 text-lg font-black text-white">{derived.eligibleCount} <span className="text-xs font-semibold text-purple-200/70">now</span></div>
                </div>
              </div>
            </section>

            {/* 40:60 Ratio Visualization (actual business based) */}
            <section className="wo-reward-card rounded-3xl p-4 sm:p-5" aria-label="Team ratio">
              <h2 className="text-sm font-black text-white">Team Ratio — Actual Team Business</h2>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Target split is 40% Power Leg / 60% Weaker Leg. The bar below shows your actual business share.
              </p>
              <div className="relative mt-4">
                <div className="flex h-4 overflow-hidden rounded-full bg-black/60" role="img" aria-label={`Power leg ${derived.powerPct.toFixed(1)} percent, weaker leg ${derived.otherPct.toFixed(1)} percent of team business`}>
                  <AnimatedBar pct={derived.powerPct} className="bg-gradient-to-r from-violet-500 to-indigo-400" />
                  <AnimatedBar pct={derived.otherPct} className="bg-gradient-to-r from-sky-500 to-cyan-400" />
                </div>
                <span className="absolute -top-1 left-2/5 h-6 w-0.5 -translate-x-1/2 rounded bg-violet-300" aria-hidden="true" />
                <span className="absolute -top-5 left-2/5 -translate-x-1/2 text-[9px] font-bold uppercase tracking-wider text-violet-200">40% target</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-[#C084FC]">Power Leg · 40%</div>
                  <div className="mt-0.5 truncate text-sm font-black text-white sm:text-base">{formatUsdtDisplay(data.powerLegBv)} USDT</div>
                  <div className="text-[10px] text-slate-400">{derived.powerPct.toFixed(1)}% actual</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Total Team Business</div>
                  <div className="mt-0.5 truncate text-sm font-black text-white sm:text-base">{formatUsdtDisplay(data.totalFreshBv)} USDT</div>
                  <div className="text-[10px] text-slate-400">fresh available</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-[#C084FC]">Weaker Leg · 60%</div>
                  <div className="mt-0.5 truncate text-sm font-black text-white sm:text-base">{formatUsdtDisplay(data.otherLegsBv)} USDT</div>
                  <div className="text-[10px] text-slate-400">{derived.otherPct.toFixed(1)}% actual</div>
                </div>
              </div>
            </section>

            {/* Next Reward Progress */}
            {derived.nextSlab && (
              <section className="wo-reward-card rounded-3xl p-4 sm:p-5" aria-label="Next reward progress">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-sm font-black text-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/portal/assets/icon-gift.png" alt="" className="h-9 w-9 shrink-0 object-contain" />
                    <span>Next Reward — <span className="text-amber-300">Reward {String(derived.nextSlab.slabIndex).padStart(2, '0')}</span></span>
                  </h2>
                  <span className="text-sm font-black text-amber-300">{rewardProgressPct(derived.nextSlab, data.powerLegBv, data.otherLegsBv).toFixed(1)}%</span>
                </div>
                <div className="mt-3 h-3 overflow-hidden rounded-full bg-black/60">
                  <AnimatedBar pct={rewardProgressPct(derived.nextSlab, data.powerLegBv, data.otherLegsBv)} className="bg-gradient-to-r from-amber-300 via-amber-500 to-amber-600" />
                </div>
                <p className="mt-1.5 text-[10px] text-slate-500">Progress is limited by the weaker of the two legs — both requirements must be met.</p>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-black/40 px-2 py-2.5">
                    <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400">Power Leg needed</div>
                    <div className="mt-0.5 truncate text-xs font-black text-white">{formatUsdtDisplay(derived.nextSlab.requiredPowerBv)} USDT</div>
                    <div className="text-[10px] text-violet-300">left: {formatUsdtDisplay(remainingBv(derived.nextSlab.requiredPowerBv, data.powerLegBv))}</div>
                  </div>
                  <div className="rounded-xl bg-black/40 px-2 py-2.5">
                    <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400">Weaker Leg needed</div>
                    <div className="mt-0.5 truncate text-xs font-black text-white">{formatUsdtDisplay(derived.nextSlab.requiredOtherBv)} USDT</div>
                    <div className="text-[10px] text-violet-300">left: {formatUsdtDisplay(remainingBv(derived.nextSlab.requiredOtherBv, data.otherLegsBv))}</div>
                  </div>
                  <div className="rounded-xl bg-black/40 px-2 py-2.5">
                    <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400">Total needed</div>
                    <div className="mt-0.5 truncate text-xs font-black text-white">{formatUsdtDisplay(derived.nextSlab.slabBv, 0)} USDT</div>
                    <div className="text-[10px] text-violet-300">bonus ${formatUsdtDisplay(derived.nextSlab.rewardUsdt, 0)}</div>
                  </div>
                </div>
              </section>
            )}

            {/* All 15 Reward Cards */}
            <section aria-label="All 15 rewards">
              <h2 className="px-0.5 text-sm font-black text-white sm:text-base">All 15 Rewards</h2>
              <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.slabs.map((s) => {
                  const progress = rewardProgressPct(s, data.powerLegBv, data.otherLegsBv);
                  const status = s.inCooldown
                    ? { label: 'Cooldown', cls: 'border-violet-400/50 bg-violet-500/15 text-violet-200' }
                    : s.claimCount > 0
                      ? { label: s.eligibleNow ? 'Achieved · Eligible' : 'Achieved', cls: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200' }
                      : s.eligibleNow
                        ? { label: 'Eligible', cls: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200' }
                        : progress > 0
                          ? { label: 'In Progress', cls: 'border-purple-400/50 bg-purple-500/15 text-[#e9d5ff]' }
                          : { label: 'Locked', cls: 'border-white/15 bg-white/5 text-slate-400' };
                  return (
                    <article key={s.slabIndex} className="wo-reward-card wo-reward-tile rounded-3xl p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            {s.claimCount > 0 ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img src="/portal/assets/icon-trophy.png" alt="" className="h-10 w-10 shrink-0 object-contain" />
                            ) : s.eligibleNow ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img src="/portal/assets/icon-gift.png" alt="" className="h-10 w-10 shrink-0 object-contain" />
                            ) : progress > 0 ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img src="/portal/assets/icon-coins.png" alt="" className="h-10 w-10 shrink-0 object-contain" />
                            ) : (
                              <svg viewBox="0 0 24 24" className="h-9 w-9 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                            )}
                            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#C084FC]">Reward {String(s.slabIndex).padStart(2, '0')}</span>
                          </div>
                          <div className="mt-1 text-2xl font-black tracking-tight text-white">
                            ${formatUsdtDisplay(s.rewardUsdt, 0)}
                            <span className="ml-1 text-[11px] font-bold text-slate-400">USDT</span>
                          </div>
                        </div>
                        <span className={`rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${status.cls}`}>
                          {status.label}
                        </span>
                      </div>

                      <dl className="mt-3 space-y-1.5 text-[11px]">
                        <div className="flex justify-between gap-2"><dt className="text-slate-400">Power Leg Business (40%)</dt><dd className="font-bold text-slate-100">{formatUsdtDisplay(s.powerLegBv, 0)} USDT</dd></div>
                        <div className="flex justify-between gap-2"><dt className="text-slate-400">Other Legs Business (60%)</dt><dd className="font-bold text-slate-100">{formatUsdtDisplay(s.otherLegsBv, 0)} USDT</dd></div>
                        <div className="flex justify-between gap-2 border-t border-white/[0.07] pt-1.5"><dt className="text-slate-400">Total Business</dt><dd className="font-black text-white">{formatUsdtDisplay(s.slabBv, 0)} USDT</dd></div>
                      </dl>

                      <div className="mt-3">
                        <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400">
                          <span>Progress{s.claimCount > 0 ? ` · claimed ×${s.claimCount}` : ''}</span>
                          <span className="text-[#C084FC]">{progress.toFixed(1)}%</span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-black/60">
                          <AnimatedBar pct={progress} className={s.claimCount > 0 ? 'bg-gradient-to-r from-emerald-400 to-teal-300' : 'bg-gradient-to-r from-amber-300 to-amber-500'} delayMs={s.slabIndex * 40} />
                        </div>
                      </div>

                      {s.inCooldown && s.requalifyDeadlineAt && (
                        <p className="mt-2 text-[10px] text-violet-300">
                          Next claim unlocks {new Date(s.requalifyDeadlineAt).toLocaleDateString()}
                        </p>
                      )}
                      {s.lastClaimedAt && (
                        <p className="mt-2 text-[10px] text-slate-500">
                          Last claimed: {new Date(s.lastClaimedAt).toLocaleString()}
                        </p>
                      )}

                      {s.eligibleNow && (
                        <button
                          type="button"
                          disabled={!realMoneyEnabled || claimingSlab !== null}
                          onClick={() => void handleClaim(s.slabIndex)}
                          className="wo-reward-claim mt-3 w-full rounded-full px-3 py-3 text-xs font-black uppercase tracking-wider transition disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {claimingSlab === s.slabIndex ? 'Claiming…' : `Claim $${formatUsdtDisplay(s.rewardUsdt, 0)}`}
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>

            {/* Reward History */}
            <section className="wo-reward-card rounded-3xl p-4 sm:p-5" aria-label="Reward history">
              <h2 className="text-sm font-black text-white">Reward History</h2>
              {derived.history.length === 0 ? (
                <div className="mt-3 rounded-2xl border border-white/10 bg-black/40 p-6 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/portal/assets/icon-gift.png" alt="" className="mx-auto h-14 w-14 object-contain opacity-60" />
                  <p className="mt-2 text-xs text-slate-400">No rewards claimed yet. Complete a reward above to see it here.</p>
                </div>
              ) : (
                <div className="mt-2 divide-y divide-white/[0.06]">
                  {derived.history.map((s) => (
                    <div key={s.slabIndex} className="flex items-center gap-3 py-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/portal/assets/icon-trophy.png" alt="" className="h-11 w-11 shrink-0 object-contain" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-white">
                          Reward {String(s.slabIndex).padStart(2, '0')}
                          <span className="ml-1.5 text-[10px] font-semibold text-slate-400">×{s.claimCount} claim{s.claimCount === 1 ? '' : 's'}</span>
                        </div>
                        <div className="truncate text-[11px] text-slate-400">
                          Achieved {s.lastClaimedAt ? new Date(s.lastClaimedAt).toLocaleString() : '—'}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-sm font-black text-emerald-400">+${formatUsdtDisplay(s.rewardUsdt, 0)}</div>
                        <div className={`text-[10px] font-semibold ${s.inCooldown ? 'text-violet-300' : 'text-slate-400'}`}>
                          {s.inCooldown ? 'Claimed · Cooldown' : 'Claimed'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Additional 5% Commission Note */}
            <aside className="wo-reward-hero rounded-3xl p-4 sm:p-5" aria-label="Additional commission note">
              <h2 className="flex items-center gap-2 text-sm font-black text-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/portal/assets/icon-percentage.png" alt="" className="h-9 w-9 shrink-0 object-contain" />
                Additional Commission
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-purple-50/90">
                After the company turnover, an additional 5% commission is applicable.
              </p>
            </aside>
          </>
        )}
      </div>
    </PortalShell>
  );
}
