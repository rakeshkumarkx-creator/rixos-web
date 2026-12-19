'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay } from '@/lib/api';

interface OverviewResponse {
  user: {
    id: string;
    username: string;
    email: string;
    role: string;
    referralCode: string;
    sponsorId: string | null;
    bep20WalletAddress: string | null;
    isWorking: boolean;
    activeDirectCount: number;
    differentialRankId: number;
    rankName: string | null;
    rankDifferentialPct: number;
    unlockedGenerationLevels: number;
    createdAt: string;
  };
  capSummary: {
    isWorking: boolean;
    capMultiplier: string;
    combinedInvestmentUsdt: string;
    maxCapUsdt: string;
    totalConsumedForCapUsdt: string;
    remainingCapUsdt: string;
  };
}

interface DifferentialDashboard {
  currentRank: number;
  currentRankName: string;
  currentRoiSlabPct: string;
  firstLegBusinessUsdt: string;
  secondLegBusinessUsdt: string;
  requiredSecondLegBusinessUsdt: string;
  nextRank: {
    rankId: number;
    rankName: string;
    firstLegUsdt: string;
    secondLegUsdt: string;
    roiSlabPct: string;
  } | null;
  blockedDifferentialUsdt: string;
  totalDifferentialIncomeUsdt: string;
  totalExtraIncomeUsdt: string;
}

interface ExcellencePair {
  id: string;
  packagePlanName: string;
  packageAmountUsdt: string;
  firstDirect: { userId: string; username: string };
  secondDirect: { userId: string; username: string };
  rewardAmountUsdt: string;
  matchedAt: string;
}

export default function MemberRankRewardsPage() {
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [differential, setDifferential] = useState<DifferentialDashboard | null>(null);
  const [pairs, setPairs] = useState<ExcellencePair[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [pwSaving, setPwSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      apiFetch<OverviewResponse>('/members/overview'),
      apiFetch<DifferentialDashboard>('/differential/dashboard').catch(() => null),
      apiFetch<ExcellencePair[]>('/excellence/pairs').catch(() => [] as ExcellencePair[]),
    ])
      .then(([ov, diff, prs]) => {
        setOverview(ov);
        setDifferential(diff);
        setPairs(Array.isArray(prs) ? prs : []);
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Unable to load rank & rewards.'),
      )
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <PortalShell>
        <p className="py-8 text-center text-xs text-slate-300">Loading rank &amp; rewards…</p>
      </PortalShell>
    );
  }

  const stats: Array<[string, string]> = overview
    ? [
        ['Username', overview.user.username],
        ['Member ID', overview.user.id],
        ['Email', overview.user.email],
        ['Referral Code', overview.user.referralCode],
        ['Bound BEP-20 Wallet', overview.user.bep20WalletAddress ?? 'Not set'],
        ['Status', overview.user.isWorking ? 'Working (5X cap)' : 'Non-Working (3X cap)'],
        ['Active Directs', String(overview.user.activeDirectCount)],
        ['Unlocked Generation Levels', `${overview.user.unlockedGenerationLevels} / 21`],
        ['Sponsor ID', overview.user.sponsorId ?? '—'],
      ]
    : [];

  return (
    <PortalShell>
      <div className="space-y-4">
        <section className="rixos-glass rounded-2xl p-4">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">Rank &amp; Rewards</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Differential rank comes from cumulative leg business (First Leg + Second Leg at 25% of
            First Leg target). Ranks only move up — never down.
          </p>
          {error && <p className="mt-3 text-xs text-rose-300">{error}</p>}
          {overview && (
            <>
              <div className="mt-4 rounded-xl border border-fuchsia-400/40 bg-[#140e29] p-4 text-center">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Current Rank</div>
                <div className="mt-1 text-2xl font-black text-white">
                  {overview.user.differentialRankId} — {overview.user.rankName ?? 'Unranked'}
                </div>
                <div className="text-xs text-fuchsia-300">
                  ROI Slab: {overview.user.rankDifferentialPct}% · Cap:{' '}
                  {overview.capSummary.capMultiplier}X ({overview.capSummary.isWorking ? 'Working' : 'Non-Working'})
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {stats.map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-[#120d24]/90 px-3 py-2">
                    <dt className="text-[10px] text-slate-400">{k}</dt>
                    <dd className="break-all text-xs font-semibold text-slate-100">{v}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </section>

        {differential && (
          <section className="rixos-glass rounded-2xl p-4">
            <h2 className="text-sm font-bold text-white">Rank Legs &amp; Differential Totals</h2>
            <div className="mt-2 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">First Leg Business</div>
                <div className="text-sm font-extrabold text-white">
                  ${formatUsdtDisplay(differential.firstLegBusinessUsdt)}
                </div>
              </div>
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Second Leg Business</div>
                <div className="text-sm font-extrabold text-emerald-300">
                  ${formatUsdtDisplay(differential.secondLegBusinessUsdt)}
                </div>
              </div>
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Required Second Leg (next rank)</div>
                <div className="text-sm font-extrabold text-sky-300">
                  ${formatUsdtDisplay(differential.requiredSecondLegBusinessUsdt)}
                </div>
              </div>
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Blocked Differential</div>
                <div className="text-sm font-extrabold text-rose-300">
                  ${formatUsdtDisplay(differential.blockedDifferentialUsdt)}
                </div>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Total Differential Income</div>
                <div className="text-sm font-extrabold text-fuchsia-300">
                  ${formatUsdtDisplay(differential.totalDifferentialIncomeUsdt)}
                </div>
              </div>
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Total Same-Rank Extra (20%)</div>
                <div className="text-sm font-extrabold text-amber-300">
                  ${formatUsdtDisplay(differential.totalExtraIncomeUsdt)}
                </div>
              </div>
            </div>
            <Link href="/differential" className="mt-3 inline-block text-xs font-bold text-fuchsia-300 underline">
              Open full Differential Income dashboard →
            </Link>
          </section>
        )}

        <section className="rixos-glass rounded-2xl p-4">
          <h2 className="text-sm font-bold text-white">Excellence Award Pairs (Matching)</h2>
          <p className="mt-0.5 text-[11px] text-slate-400">
            1:1 FIFO pairs of distinct direct members on the same plan within 24 hours.
          </p>
          {pairs.length === 0 ? (
            <p className="mt-3 text-xs text-slate-400">No Excellence pair matches yet.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {pairs.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-col justify-between gap-1 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 sm:flex-row sm:items-center"
                >
                  <div className="text-[11px] text-slate-300">
                    <span className="font-bold text-white">{p.packagePlanName}</span> ·{' '}
                    {p.firstDirect.username} + {p.secondDirect.username} ·{' '}
                    {new Date(p.matchedAt).toLocaleString()}
                  </div>
                  <div className="text-xs font-extrabold text-amber-300">
                    +${formatUsdtDisplay(p.rewardAmountUsdt)} USDT
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rixos-glass rounded-2xl p-4">
          <h2 className="text-sm font-bold text-white">Cap Summary</h2>
          {overview ? (
            <div className="mt-2 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Combined Investment</div>
                <div className="text-sm font-extrabold text-white">
                  ${formatUsdtDisplay(overview.capSummary.combinedInvestmentUsdt)}
                </div>
              </div>
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Max Cap</div>
                <div className="text-sm font-extrabold text-sky-300">
                  ${formatUsdtDisplay(overview.capSummary.maxCapUsdt)}
                </div>
              </div>
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Consumed</div>
                <div className="text-sm font-extrabold text-amber-300">
                  ${formatUsdtDisplay(overview.capSummary.totalConsumedForCapUsdt)}
                </div>
              </div>
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Remaining</div>
                <div className="text-sm font-extrabold text-emerald-300">
                  ${formatUsdtDisplay(overview.capSummary.remainingCapUsdt)}
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-400">Cap data unavailable.</p>
          )}
        </section>

        <section className="rixos-glass rounded-2xl p-4">
          <h2 className="text-sm font-bold text-white">Security · Change Password</h2>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Update your account password (minimum 8 characters).
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setPwSaving(true);
              setPwMsg(null);
              setPwErr(null);
              try {
                await apiFetch('/auth/change-password', {
                  method: 'POST',
                  body: JSON.stringify({ currentPassword, newPassword }),
                });
                setPwMsg('Password updated successfully.');
                setCurrentPassword('');
                setNewPassword('');
              } catch (err) {
                setPwErr(err instanceof Error ? err.message : 'Unable to change password.');
              } finally {
                setPwSaving(false);
              }
            }}
            className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3"
          >
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              className="rounded-xl border border-purple-400/30 bg-[#120d26] px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (8+ chars)"
              className="rounded-xl border border-purple-400/30 bg-[#120d26] px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={pwSaving}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
            >
              {pwSaving ? 'Updating…' : 'Update Password'}
            </button>
          </form>
          {pwMsg && <p className="mt-2 text-xs text-emerald-300">{pwMsg}</p>}
          {pwErr && <p className="mt-2 text-xs text-rose-300">{pwErr}</p>}
        </section>
      </div>
    </PortalShell>
  );
}
