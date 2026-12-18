'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';

interface MemberOverviewResponse {
  user: {
    id: string;
    username: string;
    referralCode: string;
    isActive: boolean;
    isWorking: boolean;
    activeDirectCount: number;
    unlockedGenerationLevels: number;
    differentialRankId: number;
    rankName: string | null;
  };
  capSummary: {
    combinedInvestmentUsdt: string;
    capMultiplier: number;
    totalCapUsdt: string;
    consumedCapUsdt: string;
    remainingCapUsdt: string;
  };
}

interface MemberPackagesResponse {
  activePackageCount: number;
  packages: Array<{
    id: string;
    amountUsdt: string;
    status: string;
  }>;
}

interface WalletSummaryResponse {
  mainUsdtBalance: string;
  personalRoiWallet: string;
  directLevelWallet: string;
  differentialWallet: string;
  sameRankExtraWallet: string;
  rewardPoolWallet: string;
  blockedDifferential: string;
}

interface SpinCycleItem {
  id: string;
  roiDate: string;
  roiSource: string;
  roiPct: string;
  roiAmount: string;
  spunAt: string;
  nextSpinAt: string;
}

interface SpinActionResponse {
  deduplicated: boolean;
  spinCycle: SpinCycleItem;
  capResult: {
    creditedUsdt: string;
    overflowUsdt: string;
    cappedOut: boolean;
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

interface TeamRewardStatusResponse {
  totalFreshBv: string;
}

interface CasinoStatusResponse {
  realMoneyEnabled: boolean;
  integrationStatus: string;
}

function formatCountdown(targetIso?: string | null, nowMs?: number): { hh: string; mm: string; ss: string; ready: boolean } {
  if (!targetIso || !nowMs) return { hh: '00', mm: '00', ss: '00', ready: true };
  const diff = new Date(targetIso).getTime() - nowMs;
  if (!Number.isFinite(diff) || diff <= 0) {
    return { hh: '00', mm: '00', ss: '00', ready: true };
  }
  const totalSec = Math.floor(diff / 1000);
  const hh = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  return { hh, mm, ss, ready: false };
}

export default function MemberDashboardHomePage() {
  const [overview, setOverview] = useState<MemberOverviewResponse | null>(null);
  const [packagesData, setPackagesData] = useState<MemberPackagesResponse | null>(null);
  const [wallets, setWallets] = useState<WalletSummaryResponse | null>(null);
  const [spinHistory, setSpinHistory] = useState<SpinCycleItem[]>([]);
  const [incomeRows, setIncomeRows] = useState<IncomeSummaryRow[]>([]);
  const [teamBv, setTeamBv] = useState<TeamRewardStatusResponse | null>(null);
  const [casinoStatus, setCasinoStatus] = useState<CasinoStatusResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const [spinning, setSpinning] = useState(false);
  const [spinResult, setSpinResult] = useState<SpinActionResponse | null>(null);
  const [spinError, setSpinError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [ov, pkg, wal, spins, inc, bv, cas] = await Promise.all([
        apiFetch<MemberOverviewResponse>('/members/overview'),
        apiFetch<MemberPackagesResponse>('/packages/me'),
        apiFetch<WalletSummaryResponse>('/wallets/me'),
        apiFetch<SpinCycleItem[]>('/daily-spin/history'),
        apiFetch<IncomeSummaryRow[]>('/income-reports/summary?period=monthly'),
        apiFetch<TeamRewardStatusResponse>('/team-business-reward/status'),
        apiFetch<CasinoStatusResponse>('/casino/status'),
      ]);
      setOverview(ov);
      setPackagesData(pkg);
      setWallets(wal);
      setSpinHistory(Array.isArray(spins) ? spins : []);
      setIncomeRows(Array.isArray(inc) ? inc : []);
      setTeamBv(bv);
      setCasinoStatus(cas);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const activePackageUsdt = useMemo(() => {
    const active = (packagesData?.packages ?? []).filter((p) => p.status === 'ACTIVE');
    return sumUsdt4(active.map((p) => p.amountUsdt));
  }, [packagesData]);

  const lifetimeTotals = useMemo(() => {
    return {
      personalRoi: sumUsdt4(incomeRows.map((r) => r.personalRoiUsdt)),
      directReferral: sumUsdt4(incomeRows.map((r) => r.directReferralUsdt)),
      generationLevel: sumUsdt4(incomeRows.map((r) => r.generationLevelUsdt)),
      excellenceAward: sumUsdt4(incomeRows.map((r) => r.excellenceAwardUsdt)),
      teamBusinessReward: sumUsdt4(incomeRows.map((r) => r.teamBusinessRewardUsdt)),
      differentialIncome: sumUsdt4(incomeRows.map((r) => r.differentialIncomeUsdt)),
      sameRankExtra: sumUsdt4(incomeRows.map((r) => r.sameRankExtraUsdt)),
      championPoolPayout: sumUsdt4(incomeRows.map((r) => r.championPoolPayoutUsdt)),
      totalEarned: sumUsdt4(incomeRows.map((r) => r.totalIncomeUsdt)),
    };
  }, [incomeRows]);

  const latestSpin = spinHistory[0] ?? null;
  const countdown = formatCountdown(latestSpin?.nextSpinAt, nowMs);

  const handleCopyId = async () => {
    if (!overview?.user.referralCode || typeof navigator === 'undefined') return;
    try {
      await navigator.clipboard.writeText(overview.user.referralCode);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      setCopiedId(false);
    }
  };

  const handleSpinNow = async () => {
    setSpinning(true);
    setSpinError(null);
    try {
      const res = await apiFetch<SpinActionResponse>('/daily-spin/spin', {
        method: 'POST',
      });
      setSpinResult(res);
      await loadDashboard();
    } catch (err) {
      setSpinError(err instanceof Error ? err.message : 'Daily spin failed.');
    } finally {
      setSpinning(false);
    }
  };

  const walletCards = [
    {
      label: 'Main Wallet',
      sub: 'Deposit & Withdrawal Balance',
      amount: wallets?.mainUsdtBalance ?? '0.0000',
      tone: 'from-sky-500/25 to-blue-900/35 border-sky-400/40',
      badge: 'bg-sky-400/20 text-sky-300',
    },
    {
      label: 'Personal ROI',
      sub: 'Daily Spin & Auto ROI Wallet',
      amount: wallets?.personalRoiWallet ?? '0.0000',
      tone: 'from-blue-600/25 to-indigo-950/45 border-blue-400/40',
      badge: 'bg-blue-400/20 text-blue-300',
    },
    {
      label: 'Direct & Level Wallet',
      sub: 'Direct + Generation + Excellence',
      amount: wallets?.directLevelWallet ?? '0.0000',
      tone: 'from-violet-600/25 to-purple-950/45 border-violet-400/40',
      badge: 'bg-violet-400/20 text-violet-300',
    },
    {
      label: 'Differential Income',
      sub: `Blocked: $${formatUsdtDisplay(wallets?.blockedDifferential)}`,
      amount: wallets?.differentialWallet ?? '0.0000',
      tone: 'from-fuchsia-600/25 to-purple-950/45 border-fuchsia-400/40',
      badge: 'bg-fuchsia-400/20 text-fuchsia-300',
    },
    {
      label: 'Same Rank Extra (20%)',
      sub: 'Direct Same-Rank Match Wallet',
      amount: wallets?.sameRankExtraWallet ?? '0.0000',
      tone: 'from-amber-500/20 to-orange-950/40 border-amber-400/40',
      badge: 'bg-amber-400/20 text-amber-300',
    },
    {
      label: 'Reward & Pool Wallet',
      sub: 'Team Business Reward + Champion Pool',
      amount: wallets?.rewardPoolWallet ?? '0.0000',
      tone: 'from-emerald-500/20 to-teal-950/40 border-emerald-400/40',
      badge: 'bg-emerald-400/20 text-emerald-300',
    },
  ];

  const incomeCards = [
    {
      num: '1.',
      title: 'Personal Daily Spin ROI',
      type: 'PERSONAL_ROI',
      amount: lifetimeTotals.personalRoi,
      tone: 'border-fuchsia-400/50 bg-gradient-to-br from-violet-600/35 to-fuchsia-900/35',
    },
    {
      num: '2.',
      title: 'Direct Referral Income',
      type: 'DIRECT_REFERRAL',
      amount: lifetimeTotals.directReferral,
      tone: 'border-purple-400/35 bg-[#120d26]/90',
    },
    {
      num: '3.',
      title: 'Generation Level Income',
      type: 'GENERATION_LEVEL',
      amount: lifetimeTotals.generationLevel,
      tone: 'border-purple-400/35 bg-[#120d26]/90',
    },
    {
      num: '4.',
      title: 'Excellence Award',
      type: 'EXCELLENCE_AWARD',
      amount: lifetimeTotals.excellenceAward,
      tone: 'border-amber-400/35 bg-[#120d26]/90',
    },
    {
      num: '5.',
      title: 'Team Business Reward',
      type: 'TEAM_BUSINESS_REWARD',
      amount: lifetimeTotals.teamBusinessReward,
      tone: 'border-purple-400/35 bg-[#120d26]/90',
    },
    {
      num: '6.',
      title: 'Differential Income',
      type: 'DIFFERENTIAL_INCOME',
      amount: lifetimeTotals.differentialIncome,
      tone: 'border-emerald-400/35 bg-[#120d26]/90',
    },
    {
      num: '7.',
      title: 'Same Rank Extra (20%)',
      type: 'SAME_RANK_EXTRA_20',
      amount: lifetimeTotals.sameRankExtra,
      tone: 'border-amber-400/35 bg-[#120d26]/90',
    },
    {
      num: '8.',
      title: 'Champion Pool',
      type: 'CHAMPION_POOL_PAYOUT',
      amount: lifetimeTotals.championPoolPayout,
      tone: 'border-yellow-400/35 bg-[#120d26]/90',
    },
  ];

  return (
    <PortalShell>
      <div className="space-y-4">
        {loadError && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {loadError}
          </div>
        )}

        {/* 1. Member Hero Strip */}
        <section className="rixos-glass rounded-2xl p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full border border-fuchsia-400/50 bg-gradient-to-br from-violet-600/70 to-blue-600/70 text-sm font-black text-white">
                {overview ? overview.user.username.slice(0, 2).toUpperCase() : 'RX'}
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Welcome Back,</div>
                <div className="text-sm font-bold text-white sm:text-base">
                  {overview?.user.username ?? (loading ? 'Loading…' : 'Member')}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-purple-200/80">
                  <span>ID: {overview?.user.referralCode ?? '—'}</span>
                  <button
                    type="button"
                    onClick={handleCopyId}
                    className="rounded border border-purple-400/30 px-1.5 py-0.5 text-[10px] text-purple-200 hover:bg-purple-500/20"
                  >
                    {copiedId ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="rounded-xl border border-purple-400/30 bg-[#140e29] px-3 py-1.5 text-right">
                <div className="text-[10px] text-slate-400">Active Package</div>
                <div className="text-sm font-extrabold text-white">
                  ${formatUsdtDisplay(activePackageUsdt)}{' '}
                  <span className="text-[10px] font-semibold text-purple-300">USDT</span>
                </div>
                {overview && (
                  <div className="text-[9px] text-slate-400">
                    Combined: ${formatUsdtDisplay(overview.capSummary.combinedInvestmentUsdt)}
                  </div>
                )}
              </div>

              <span
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                  overview?.user.isActive
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                    : 'border-rose-400/50 bg-rose-500/20 text-rose-300'
                }`}
              >
                {overview?.user.isActive ? 'ACTIVE' : 'INACTIVE'}
              </span>
            </div>
          </div>
        </section>

        {/* 2. Casino Promotional Banner */}
        <section className="relative overflow-hidden rounded-2xl border border-fuchsia-400/45 bg-gradient-to-r from-[#1e0b3b] via-[#34115e] to-[#111944] p-4 shadow-lg shadow-purple-900/30">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <div className="text-lg font-black uppercase tracking-tight text-white sm:text-xl">
                PLAY <span className="text-fuchsia-300">CASINO</span>
              </div>
              <div className="text-sm font-extrabold uppercase tracking-wide text-amber-300">
                WIN BIG, ANYTIME!
              </div>
              <p className="mt-1 text-[11px] text-purple-200/80">
                Safety Gate: REAL_MONEY_OPERATIONS_ENABLED=
                {String(casinoStatus?.realMoneyEnabled ?? false)}
              </p>
            </div>

            <Link
              href="/dashboard/game-zone"
              className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-500 px-4 py-2 text-xs font-bold text-white shadow-md shadow-fuchsia-500/30 transition hover:brightness-110"
            >
              Enter Game &rarr;
            </Link>
          </div>
        </section>

        {/* 3. 24-Hour Daily ROI Spinner */}
        <section className="rixos-glass rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white sm:text-base">
              24-Hour Daily ROI Spinner
            </h2>
            <span className="text-[11px] text-purple-300">
              {latestSpin ? `Last: ${latestSpin.roiDate}` : 'Ready'}
            </span>
          </div>

          <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-between">
            <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
              <div
                className={`rixos-spin-glow absolute inset-0 rounded-full border-4 border-dashed border-fuchsia-400/70 bg-gradient-to-br from-violet-600/30 via-fuchsia-500/20 to-sky-500/30 ${
                  spinning ? 'rixos-ring-fast' : 'rixos-ring-spin'
                }`}
              />
              <div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-full border border-purple-300/50 bg-[#0d0820] text-2xl font-black text-fuchsia-300">
                R
              </div>
            </div>

            <div className="flex-1 text-center sm:text-left">
              <div className="text-[11px] text-slate-300">Next Spin In</div>
              <div className="mt-1.5 flex items-center justify-center gap-2 sm:justify-start">
                {[
                  { val: countdown.hh, unit: 'HH' },
                  { val: countdown.mm, unit: 'MM' },
                  { val: countdown.ss, unit: 'SS' },
                ].map((box, idx) => (
                  <React.Fragment key={box.unit}>
                    <div className="min-w-[48px] rounded-xl border border-purple-400/35 bg-[#120d26] px-2.5 py-1.5 text-center">
                      <div className="font-mono text-lg font-extrabold text-white">{box.val}</div>
                      <div className="text-[9px] text-slate-400">{box.unit}</div>
                    </div>
                    {idx < 2 && <span className="font-bold text-purple-300">:</span>}
                  </React.Fragment>
                ))}
              </div>

              <button
                type="button"
                disabled={spinning}
                onClick={handleSpinNow}
                className="mt-3 w-full rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-purple-500/30 transition hover:brightness-110 disabled:opacity-50 sm:max-w-xs"
              >
                {spinning ? 'Spinning…' : 'Spin Now'}
              </button>

              <p className="mt-2 text-[11px] text-slate-300">
                Daily ROI: 0.40% – 0.70% | Auto ROI (No Spin): 0.50%
              </p>
            </div>
          </div>

          {spinResult && (
            <div className="mt-3 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              Spin Rate: <strong>{spinResult.spinCycle.roiPct}%</strong> · Credited ROI:{' '}
              <strong>${formatUsdtDisplay(spinResult.capResult.creditedUsdt, 4)} USDT</strong>
              {Number(spinResult.capResult.overflowUsdt) > 0 && (
                <span>
                  {' '}
                  · Cap Overflow: ${formatUsdtDisplay(spinResult.capResult.overflowUsdt, 4)} USDT
                </span>
              )}
              {spinResult.capResult.cappedOut && ' · (Cap Reached)'}
            </div>
          )}

          {spinError && (
            <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              {spinError}
            </div>
          )}
        </section>

        {/* 4. My Wallets (USDT) */}
        <section className="rixos-glass rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white sm:text-base">My Wallets (USDT)</h2>
            <Link
              href="/dashboard/wallets"
              className="rounded-lg border border-fuchsia-400/40 bg-purple-900/40 px-2.5 py-1 text-[11px] font-semibold text-fuchsia-200 hover:bg-purple-800/50"
            >
              Transfer &harr;
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {walletCards.map((card) => (
              <div
                key={card.label}
                className={`rounded-xl border bg-gradient-to-r p-3 ${card.tone}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-200">{card.label}</div>
                    <div className="text-[10px] text-slate-300/80">{card.sub}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-extrabold text-white">
                      ${formatUsdtDisplay(card.amount)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Four-Stat Quick Strip */}
        <section className="rixos-glass grid grid-cols-2 gap-2.5 rounded-2xl p-3 sm:grid-cols-4">
          <div className="rounded-xl bg-[#120d24]/80 px-3 py-2">
            <div className="text-[10px] text-slate-400">Active Directs</div>
            <div className="mt-0.5 text-base font-extrabold text-white">
              {overview?.user.activeDirectCount ?? 0}
            </div>
          </div>
          <div className="rounded-xl bg-[#120d24]/80 px-3 py-2">
            <div className="text-[10px] text-slate-400">My Levels</div>
            <div className="mt-0.5 text-base font-extrabold text-white">
              {overview && overview.user.unlockedGenerationLevels > 0
                ? `L1 – L${overview.user.unlockedGenerationLevels}`
                : '0 Unlocked'}
            </div>
          </div>
          <div className="rounded-xl bg-[#120d24]/80 px-3 py-2">
            <div className="text-[10px] text-slate-400">Team BV</div>
            <div className="mt-0.5 text-base font-extrabold text-sky-300">
              {formatUsdtDisplay(teamBv?.totalFreshBv)} BV
            </div>
          </div>
          <div className="rounded-xl bg-[#120d24]/80 px-3 py-2">
            <div className="text-[10px] text-slate-400">Total Earned</div>
            <div className="mt-0.5 text-base font-extrabold text-fuchsia-300">
              ${formatUsdtDisplay(lifetimeTotals.totalEarned)}
            </div>
          </div>
        </section>

        {/* 6. Income Reports (8 Streams Grid) */}
        <section className="rixos-glass rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white sm:text-base">Income Reports</h2>
            <Link
              href="/dashboard/income"
              className="text-xs font-semibold text-fuchsia-300 hover:text-fuchsia-200"
            >
              View All &rarr;
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {incomeCards.map((card) => (
              <Link
                key={card.type}
                href={`/dashboard/income?type=${card.type}`}
                className={`flex flex-col justify-between rounded-xl border p-3 transition hover:brightness-110 ${card.tone}`}
              >
                <div className="text-[11px] font-semibold leading-tight text-slate-200">
                  {card.num} {card.title}
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-white">
                    ${formatUsdtDisplay(card.amount)}
                  </span>
                  <span className="text-xs text-purple-300">&rsaquo;</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </PortalShell>
  );
}
