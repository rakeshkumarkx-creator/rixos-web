'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { AnimatedBar, AnimatedMoney } from '@/components/viz';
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
  announcementBanner?: string | null;
  promoBannerImageUrl?: string | null;
  directs?: Array<{ id: string }>;
}

interface TeamSummaryResponse {
  totalMembers: number;
  levels: Array<{ combinedInvestmentUsdt: string }>;
}

interface MemberPackagesResponse {
  activePackageCount: number;
  packages: Array<{
    id: string;
    amountUsdt?: string;
    status: string;
    activatedAt?: string;
    plan?: { name?: string; amountUsdt?: string };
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
  totalDeposited?: string;
  totalWithdrawn?: string;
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

function formatRoiDisplay(roiPct: string): string {
  const n = Number.parseFloat(roiPct);
  if (!Number.isFinite(n)) return '0.00';
  return n.toFixed(2);
}

const WHEEL_VALUES = [0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7];
const WHEEL_SEGMENT_DEG = 360 / WHEEL_VALUES.length;

function polarPoint(cx: number, cy: number, r: number, angleFromTopDeg: number) {
  const rad = (angleFromTopDeg * Math.PI) / 180;
  return { x: cx + r * Math.sin(rad), y: cy - r * Math.cos(rad) };
}

function describeSegment(cx: number, cy: number, rOuter: number, rInner: number, startDeg: number, endDeg: number) {
  const p1 = polarPoint(cx, cy, rOuter, startDeg);
  const p2 = polarPoint(cx, cy, rOuter, endDeg);
  const p3 = polarPoint(cx, cy, rInner, endDeg);
  const p4 = polarPoint(cx, cy, rInner, startDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${large} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${large} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

/** Nearest 0.05 segment index for a backend ROI string like "0.5000". */
function nearestWheelIndex(roiPct: string): number {
  const n = Number.parseFloat(roiPct);
  if (!Number.isFinite(n)) return 2;
  const idx = Math.round((n - 0.4) / 0.05);
  return Math.min(WHEEL_VALUES.length - 1, Math.max(0, idx));
}

/** Smallest rotation >= current + 2 full turns that lands segment `idx` under the top pointer. */
function wheelTargetRotation(idx: number, current: number): number {
  const centerDeg = idx * WHEEL_SEGMENT_DEG + WHEEL_SEGMENT_DEG / 2;
  const desiredMod = (360 - centerDeg) % 360;
  const currentMod = ((current % 360) + 360) % 360;
  const delta = (desiredMod - currentMod + 360) % 360;
  return current + 720 + delta;
}

function formatUsdtTrimmed(value?: string | number | null): string {
  if (value === null || value === undefined) return '0';
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  const trimmed = n.toFixed(4).replace(/\.?0+$/, '');
  return trimmed === '' ? '0' : trimmed;
}


/** Differential rank medallion (SVG): colour scales by rank tier; number is the real rankId. */
function rankTierColors(rankId: number): { a: string; b: string } {
  if (rankId >= 9) return { a: '#f0abfc', b: '#7c3aed' };
  if (rankId >= 7) return { a: '#a5f3fc', b: '#0e7490' };
  if (rankId >= 5) return { a: '#fde68a', b: '#b45309' };
  if (rankId >= 3) return { a: '#e2e8f0', b: '#64748b' };
  if (rankId >= 1) return { a: '#fdba74', b: '#9a3412' };
  return { a: '#94a3b8', b: '#334155' };
}

function DifferentialRankBadge({ rankId }: { rankId: number }) {
  const c = rankTierColors(rankId);
  const gid = `diff-rank-${rankId}`;
  return (
    <svg viewBox="0 0 120 120" className="h-28 w-28 sm:h-32 sm:w-32" role="img" aria-label={`Rank ${rankId} badge`}>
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

/** Monthly Differential sparkline from the already-loaded income summary rows. */
function DifferentialSparkline({ rows }: { rows: Array<{ period: string; differentialIncomeUsdt: string }> }) {
  const sorted = [...rows].sort((a, b) => a.period.localeCompare(b.period));
  const values = sorted.map((r) => Number(r.differentialIncomeUsdt) || 0);
  if (sorted.length < 2 || values.every((v) => v === 0)) return null;
  const W = 520, H = 110, PAD = 14;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => {
    const x = PAD + (i * (W - PAD * 2)) / (sorted.length - 1);
    const y = H - 16 - (v / max) * (H - 36);
    return [x, y] as const;
  });
  const line = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${H - 12} L${pts[0][0].toFixed(1)},${H - 12} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-24 w-full" role="img" aria-label="Monthly differential income trend">
      <defs>
        <linearGradient id="woDiffSpark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#A855F7" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#9333EA" stopOpacity="0.04" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#woDiffSpark)" />
      <path d={line} fill="none" stroke="#C084FC" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3" fill="#0b0618" stroke="#C084FC" strokeWidth="2" />)}
    </svg>
  );
}

function SpinWheelSvg({
  rotation,
  highlightedIndex,
  spinning,
  className,
}: {
  rotation: number;
  highlightedIndex: number | null;
  spinning: boolean;
  className?: string;
}) {
  const cx = 100;
  const cy = 100;
  return (
    <svg viewBox="0 0 200 200" className={className} role="img" aria-label="Daily ROI wheel">
      <defs>
        <linearGradient id="wheelGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="45%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
        <radialGradient id="wheelHub" cx="0.35" cy="0.35" r="0.9">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="60%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#92400e" />
        </radialGradient>
      </defs>
      <circle cx={cx} cy={cy} r={97} fill="#12082a" stroke="url(#wheelGold)" strokeWidth="5" />
      <g
        className={`spin-wheel-rotor${spinning ? '' : ' spin-wheel-idle'}`}
        style={{ transform: `rotate(${rotation}deg)` }}
      >
        {WHEEL_VALUES.map((value, i) => {
          const start = i * WHEEL_SEGMENT_DEG;
          const center = start + WHEEL_SEGMENT_DEG / 2;
          const isWinner = highlightedIndex === i;
          const dimmed = highlightedIndex !== null && !isWinner;
          const labelPos = polarPoint(cx, cy, 66, center);
          const flip = center > 90 && center < 270;
          return (
            <g key={value} opacity={dimmed ? 0.45 : 1}>
              <path
                d={describeSegment(cx, cy, 92, 30, start, start + WHEEL_SEGMENT_DEG)}
                fill={isWinner ? '#f59e0b' : i % 2 === 0 ? '#6d28d9' : '#2563eb'}
                stroke={isWinner ? '#fde68a' : '#0b0618'}
                strokeWidth={isWinner ? 2 : 1}
              />
              <text
                x={labelPos.x}
                y={labelPos.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize="11"
                fontWeight="800"
                fill="#ffffff"
                stroke="rgba(0,0,0,0.4)"
                strokeWidth="0.6"
                paintOrder="stroke"
                transform={`rotate(${flip ? center + 180 : center} ${labelPos.x.toFixed(2)} ${labelPos.y.toFixed(2)})`}
              >
                {`${value.toFixed(2)}%`}
              </text>
            </g>
          );
        })}
      </g>
      <circle cx={cx} cy={cy} r={27} fill="url(#wheelHub)" stroke="#fde68a" strokeWidth="2" />
      <text
        x={cx}
        y={cy}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize="20"
        fontWeight="900"
        fill="#1d0b38"
      >
        R
      </text>
      <polygon points="100,1 86,20 114,20" fill="#dc2626" stroke="#fbbf24" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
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
  const [copiedLink, setCopiedLink] = useState(false);
  const [hideBalance, setHideBalance] = useState(false);
  const [teamSummary, setTeamSummary] = useState<TeamSummaryResponse | null>(null);

  // Phase D tiles only: team totals are best-effort — a failure here must never
  // break the dashboard, so this fetch is separate from loadDashboard's Promise.all.
  useEffect(() => {
    let cancelled = false;
    apiFetch<TeamSummaryResponse>('/members/team')
      .then((v) => { if (!cancelled) setTeamSummary(v); })
      .catch(() => { if (!cancelled) setTeamSummary(null); });
    return () => { cancelled = true; };
  }, []);
  const [walletTab, setWalletTab] = useState<'main' | 'income'>('main');

  const [spinning, setSpinning] = useState(false);
  const [spinResult, setSpinResult] = useState<SpinActionResponse | null>(null);
  const [spinPopupOpen, setSpinPopupOpen] = useState(false);
  const [wheelRotation, setWheelRotation] = useState(0);
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);
  const wheelRotationRef = useRef(0);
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
  const referralLink =
    typeof window !== 'undefined' && overview?.user.referralCode
      ? `${window.location.origin}/portal/register?ref=${overview.user.referralCode}`
      : overview?.user.referralCode
        ? `/portal/register?ref=${overview.user.referralCode}`
        : '';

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

  const handleCopyLink = async () => {
    if (!referralLink || typeof navigator === 'undefined') return;
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setCopiedLink(false);
    }
  };

  const applyWheelRotation = (value: number) => {
    wheelRotationRef.current = value;
    setWheelRotation(value);
  };

  const handleSpinNow = async () => {
    if (spinning) return;
    setSpinning(true);
    setSpinError(null);
    setSpinResult(null);
    setHighlightedIndex(null);
    setSpinPopupOpen(true);
    // Provisional spin while the backend confirms the ROI.
    applyWheelRotation(wheelRotationRef.current + 1080);
    try {
      const res = await apiFetch<SpinActionResponse>('/daily-spin/spin', {
        method: 'POST',
      });
      const winnerIndex = nearestWheelIndex(res.spinCycle.roiPct);
      applyWheelRotation(wheelTargetRotation(winnerIndex, wheelRotationRef.current));
      await new Promise((resolve) => setTimeout(resolve, 3600));
      setHighlightedIndex(winnerIndex);
      setSpinResult(res);
      await loadDashboard();
    } catch (err) {
      setSpinError(err instanceof Error ? err.message : 'Daily spin failed.');
    } finally {
      setSpinning(false);
    }
  };

  const handleCloseSpinPopup = () => {
    if (spinning) return;
    setSpinPopupOpen(false);
  };

  const capConsumedUsdt = overview?.capSummary.consumedCapUsdt ?? '0';
  const capTotalUsdt = overview?.capSummary.totalCapUsdt ?? '0';
  const capProgressPct = Number(capTotalUsdt) > 0
    ? Math.min(100, Math.max(0, (Number(capConsumedUsdt) / Number(capTotalUsdt)) * 100))
    : 0;
  const unlockedGenPct = Math.min(
    100,
    Math.round(((overview?.user.unlockedGenerationLevels ?? 0) / 21) * 100),
  );
  const activePackages = (packagesData?.packages ?? []).filter((pkg) => pkg.status === 'ACTIVE');

  const selectedHoldingUsdt =
    walletTab === 'main'
      ? wallets?.mainUsdtBalance ?? '0'
      : lifetimeTotals.totalEarned;

  const walletCards = [
    {
      label: 'Main Wallet',
      sub: 'Deposit & Withdrawal Balance',
      amount: wallets?.mainUsdtBalance ?? '0.0000',
      tone: 'from-sky-500/25 to-blue-900/35 border-sky-400/40',
    },
    {
      label: 'Personal ROI',
      sub: 'Daily Spin & Auto ROI Wallet',
      amount: wallets?.personalRoiWallet ?? '0.0000',
      tone: 'from-blue-600/25 to-indigo-950/45 border-blue-400/40',
    },
    {
      label: 'Direct & Level Wallet',
      sub: 'Direct + Generation + Excellence',
      amount: wallets?.directLevelWallet ?? '0.0000',
      tone: 'from-violet-600/25 to-purple-950/45 border-violet-400/40',
    },
    {
      label: 'Differential Income',
      sub: `Blocked: $${formatUsdtDisplay(wallets?.blockedDifferential)}`,
      amount: wallets?.differentialWallet ?? '0.0000',
      tone: 'from-fuchsia-600/25 to-purple-950/45 border-fuchsia-400/40',
    },
    {
      label: 'Same Rank Extra (20%)',
      sub: 'Direct Same-Rank Match Wallet',
      amount: wallets?.sameRankExtraWallet ?? '0.0000',
      tone: 'from-amber-500/20 to-orange-950/40 border-amber-400/40',
    },
    {
      label: 'Reward & Pool Wallet',
      sub: 'Team Business Reward + Champion Pool',
      amount: wallets?.rewardPoolWallet ?? '0.0000',
      tone: 'from-emerald-500/20 to-teal-950/40 border-emerald-400/40',
    },
  ];

  const incomeStreams = [
    {
      title: 'PERSONAL DAILY SPIN ROI',
      sub: '0.40% – 0.70% / day',
      type: 'PERSONAL_ROI',
      amount: lifetimeTotals.personalRoi,
    },
    {
      title: 'DIRECT REFERRAL INCOME',
      sub: 'Instant Sponsor Bonus',
      type: 'DIRECT_REFERRAL',
      amount: lifetimeTotals.directReferral,
    },
    {
      title: 'GENERATION LEVEL INCOME',
      sub: overview && overview.user.unlockedGenerationLevels > 0 ? `L1 – L${overview.user.unlockedGenerationLevels} Unlocked` : 'L1 – L21 Tree',
      type: 'GENERATION_LEVEL',
      amount: lifetimeTotals.generationLevel,
    },
    {
      title: 'EXCELLENCE AWARD',
      sub: '25-Pair Matching Bonus',
      type: 'EXCELLENCE_AWARD',
      amount: lifetimeTotals.excellenceAward,
    },
    {
      title: 'TEAM BUSINESS REWARD',
      sub: `Fresh BV: ${formatUsdtDisplay(teamBv?.totalFreshBv)}`,
      type: 'TEAM_BUSINESS_REWARD',
      amount: lifetimeTotals.teamBusinessReward,
    },
    {
      title: 'DIFFERENTIAL INCOME',
      sub: overview?.user.rankName ?? `Rank ${overview?.user.differentialRankId ?? 0}`,
      type: 'DIFFERENTIAL_INCOME',
      amount: lifetimeTotals.differentialIncome,
    },
    {
      title: 'SAME RANK EXTRA (20%)',
      sub: 'Same-Rank Match',
      type: 'SAME_RANK_EXTRA_20',
      amount: lifetimeTotals.sameRankExtra,
    },
    {
      title: 'CHAMPION POOL (100D)',
      sub: '100-Day Pool Payout',
      type: 'CHAMPION_POOL_PAYOUT',
      amount: lifetimeTotals.championPoolPayout,
    },
  ];

  const shareText = encodeURIComponent(`Join RIXOS GLOBAL with my referral link: ${referralLink}`);

  return (
    <PortalShell>
      <div className="space-y-5">
        {loadError && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {loadError}
          </div>
        )}

        {/* 1. Wealth Orbit-Style Profile Hero Card */}
        <section className="rixos-glass rounded-2xl p-4 sm:p-5 rixos-enter" style={{ animationDelay: '0ms' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-purple-300">
              RIXOS GLOBAL · MEMBER HUB
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                overview?.user.isActive
                  ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                  : 'border-rose-400/50 bg-rose-500/20 text-rose-300'
              }`}
            >
              {overview?.user.isActive ? 'ACCOUNT ACTIVE' : 'ACCOUNT INACTIVE'}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-fuchsia-400/50 bg-gradient-to-br from-violet-600/70 to-blue-600/70 text-sm font-black text-white shadow-md shadow-purple-500/30">
                {overview ? overview.user.username.slice(0, 2).toUpperCase() : 'RX'}
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  WELCOME BACK
                </div>
                <h1 className="text-lg font-black text-white sm:text-xl">
                  Hello, {overview?.user.username ?? (loading ? 'Loading…' : 'Member')}
                </h1>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-purple-200/80">
                  <span>MEMBER ID: <strong>{overview?.user.referralCode ?? '—'}</strong></span>
                  <button
                    type="button"
                    onClick={handleCopyId}
                    className="rounded-md border border-purple-400/35 px-2 py-0.5 text-[10px] font-semibold text-purple-200 hover:bg-purple-500/20"
                  >
                    {copiedId ? 'Copied' : 'Copy ID'}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href="/dashboard/income"
                className="rounded-xl border border-purple-400/35 rixos-tile px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-purple-900/30"
              >
                Statistics
              </Link>
              <Link
                href="/dashboard/profile#change-password"
                className="rounded-xl border border-purple-400/35 rixos-tile px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-purple-900/30"
              >
                Edit Profile
              </Link>
            </div>
          </div>
        </section>

        {/* 1B. Investment Summary + Quick Actions (Phase B presentation) */}
        <section className="rixos-enter" style={{ animationDelay: '40ms' }} aria-label="Investment summary">
          <div className="rixos-glass grid gap-4 rounded-3xl p-4 sm:grid-cols-2 sm:gap-6 sm:p-5">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                <svg viewBox="0 0 24 24" className="h-5 w-5 text-amber-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <ellipse cx="8" cy="6" rx="6" ry="3" /><path d="M2 6v6c0 1.7 2.7 3 6 3s6-1.3 6-3V6M2 12v6c0 1.7 2.7 3 6 3s6-1.3 6-3v-6" /><path d="M18.5 15.5h5M21 13v5" />
                </svg>
                My Investment
              </div>
              <div className="mt-1.5 text-3xl font-black tracking-tight text-white sm:text-4xl">
                {hideBalance ? '••••••' : `$${formatUsdtDisplay(activePackageUsdt)}`}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                Active package{packagesData ? ` · ${packagesData.packages.filter((p) => p.status === 'ACTIVE').length} running` : ''}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 border-purple-400/20 sm:border-l sm:pl-6">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[11px] font-semibold text-slate-300">
                  <svg viewBox="0 0 24 24" className="h-4 w-4 text-fuchsia-300" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
                  Total ROI Earned
                </span>
                <span className="text-sm font-black text-emerald-300">
                  {hideBalance ? '••••••' : `$${formatUsdtDisplay(lifetimeTotals.personalRoi)}`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[11px] font-semibold text-slate-300">
                  <svg viewBox="0 0 24 24" className="h-4 w-4 text-violet-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h13v3M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z" /><path d="M16.5 13.5h.01" /></svg>
                  Total Withdrawal
                </span>
                <span className="text-sm font-black text-white">
                  {hideBalance ? '••••••' : `$${formatUsdtDisplay(wallets?.totalWithdrawn ?? '0')}`}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-4 gap-2 sm:gap-3">
            {[
              {
                label: 'Invest',
                href: '/dashboard/packages',
                icon: <><ellipse cx="9" cy="5.5" rx="6" ry="2.8" /><path d="M3 5.5v6c0 1.5 2.7 2.8 6 2.8s6-1.3 6-2.8v-6M3 11.5v6c0 1.5 2.7 2.8 6 2.8 1.2 0 2.3-.2 3.2-.5" /><path d="M18 15.5h4M20 13.5v4" /></>,
                tone: 'border-fuchsia-400/40 from-fuchsia-600/25 to-purple-950/60 text-fuchsia-100',
              },
              {
                label: 'Daily Spin',
                href: '#daily-roi-spin',
                icon: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="1.6" /><path d="M12 3v7.4M12 13.6V21M3 12h7.4M13.6 12H21M5.6 5.6l5.2 5.2M13.2 13.2l5.2 5.2M18.4 5.6l-5.2 5.2M10.8 13.2l-5.2 5.2" /></>,
                tone: 'border-violet-400/40 from-violet-600/25 to-indigo-950/60 text-violet-100',
              },
              {
                label: 'Casino Game',
                href: '/dashboard/game-zone',
                icon: <><path d="M6 11h4M8 9v4M15 12.5h.01M18 9.5h.01" /><path d="M17.3 5H6.7a4.7 4.7 0 0 0-4.6 5.6l.9 4.6A3 3 0 0 0 6 17.6c.8 0 1.6-.4 2.1-1L9.4 15h5.2l1.3 1.6c.5.6 1.3 1 2.1 1a3 3 0 0 0 3-2.4l.9-4.6A4.7 4.7 0 0 0 17.3 5z" /></>,
                tone: 'border-amber-400/40 from-amber-500/20 to-yellow-950/60 text-amber-100',
              },
              {
                label: 'Pool',
                href: '/champion-pool',
                icon: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
                tone: 'border-cyan-400/40 from-cyan-500/20 to-sky-950/60 text-cyan-100',
              },
            ].map((tile) => (
              <Link
                key={tile.label}
                href={tile.href}
                className={`wo-quick-tile flex flex-col items-center gap-1.5 rounded-2xl border bg-gradient-to-b px-2 py-3 text-center text-[11px] font-bold sm:py-4 ${tile.tone}`}
              >
                <svg viewBox="0 0 24 24" className="h-6 w-6 sm:h-7 sm:w-7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {tile.icon}
                </svg>
                {tile.label}
              </Link>
            ))}
          </div>
        </section>

        {/* 1C. Compact Daily ROI Spin Banner (Phase C presentation) */}
        <a
          href="#daily-roi-spin"
          aria-label="Go to Daily ROI Spin wheel"
          className="wo-roi-panel wo-spin-compact rixos-glass rixos-enter block rounded-3xl p-4 sm:p-5"
          style={{ animationDelay: '60ms' }}
        >
          <div className="flex items-center gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-black tracking-tight text-white sm:text-xl">
                Daily ROI <span className="bg-gradient-to-r from-fuchsia-300 to-violet-400 bg-clip-text text-transparent">Spin</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-300">Spin Daily &amp; Earn</p>
              <div className="mt-1.5 text-base font-black text-amber-300 sm:text-lg">0.40% – 0.70% ROI</div>
              <span className="mt-3 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-600 via-fuchsia-600 to-purple-600 px-5 py-2 text-xs font-black uppercase tracking-widest text-white shadow-[0_8px_24px_rgba(217,70,239,0.4)]">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true"><path d="M6 4.5v15l13-7.5-13-7.5z" /></svg>
                {spinning ? 'Spinning…' : latestSpin ? "Today's ROI" : 'Spin Now'}
              </span>
            </div>
            <div className="wo-roi-wheel-wrap relative h-24 w-24 shrink-0 sm:h-28 sm:w-28" aria-hidden="true">
              <SpinWheelSvg
                rotation={wheelRotation}
                highlightedIndex={highlightedIndex}
                spinning={spinning}
                className="h-full w-full drop-shadow-[0_0_14px_rgba(168,85,247,0.5)]"
              />
            </div>
          </div>
        </a>

        {/* 2. Casino Banner (Member Space Only) — top of dashboard */}
        <Link
          href="/dashboard/game-zone"
          aria-label="Open Game Zone"
          className="wo-casino-banner relative block w-full overflow-hidden rounded-2xl border border-fuchsia-400/40 shadow-lg shadow-purple-900/40"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={overview?.promoBannerImageUrl?.trim() || '/portal/assets/casino/rixos-casino-banner.png'}
            alt="RIXOS Casino — Play Casino, Win Big, Anytime. Enter Game."
            className="block h-auto w-full object-contain"
          />
          <span className="wo-casino-overlay" aria-hidden="true">
            <span className="wo-casino-play">Play Now →</span>
          </span>
        </Link>

{/* 3. Daily ROI Spin Wheel + 3X Income Capping (Side by Side on Desktop) */}
        <div className="space-y-4">
          {/* Daily ROI Spin Wheel — full-width banner (Phase A presentation) */}
          <section id="daily-roi-spin" className="wo-roi-panel rixos-glass rounded-3xl p-4 sm:p-6 rixos-enter" style={{ animationDelay: '210ms' }} aria-label="Daily ROI Spin">
            <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              {/* Left: title + range + auto-roi note */}
              <div className="order-1">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-fuchsia-400/40 bg-fuchsia-600/20 text-fuchsia-200">
                    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /><path d="m9 16 2 2 4-4" />
                    </svg>
                  </span>
                  <div>
                    <h2 className="text-xl font-black italic tracking-tight text-white sm:text-2xl">
                      Daily ROI <span className="bg-gradient-to-r from-fuchsia-300 to-violet-400 bg-clip-text text-transparent">Spin</span>
                    </h2>
                    <p className="text-xs text-slate-300">Spin Daily &amp; Earn Your ROI</p>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-3 rounded-2xl border border-purple-400/25 rixos-tile px-4 py-3">
                  <svg viewBox="0 0 24 24" className="h-8 w-8 shrink-0 text-fuchsia-300" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 20v-6M12 20V10M18 20v-10" />
                  </svg>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">ROI Range</div>
                    <div className="font-black text-amber-300 sm:text-lg">0.40% – 0.70%</div>
                  </div>
                </div>

                <div className="mt-3 flex items-start gap-3 rounded-2xl border border-purple-400/25 rixos-tile px-4 py-3">
                  <svg viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 shrink-0 text-fuchsia-200" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" />
                  </svg>
                  <p className="text-xs leading-relaxed text-slate-300">
                    If you don’t spin today, you will receive a default <strong className="text-amber-300">0.50% ROI</strong> for the day.
                  </p>
                </div>
              </div>

              {/* Center: wheel + pedestal + spin button */}
              <div className="order-2 mx-auto w-full max-w-xs text-center">
                <div className="wo-roi-wheel-wrap relative mx-auto h-56 w-56 sm:h-64 sm:w-64" aria-hidden="true">
                  <span className="wo-spin-pointer" />
                  <SpinWheelSvg
                    rotation={wheelRotation}
                    highlightedIndex={highlightedIndex}
                    spinning={spinning}
                    className="h-full w-full drop-shadow-[0_0_18px_rgba(168,85,247,0.5)]"
                  />
                </div>
                <div className="wo-spin-pedestal" aria-hidden="true" />
                <button
                  type="button"
                  disabled={spinning}
                  onClick={handleSpinNow}
                  className="wo-roi-spin-btn mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-600 via-fuchsia-600 to-purple-600 px-6 py-3.5 text-sm font-black uppercase tracking-widest text-white shadow-[0_10px_30px_rgba(217,70,239,0.4)] transition hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true"><path d="M6 4.5v15l13-7.5-13-7.5z" /></svg>
                  {spinning ? 'Spinning…' : 'Spin Now'}
                </button>
                <p className="mt-2 text-[10px] text-slate-500">{latestSpin ? `Last spin ${latestSpin.roiDate}` : 'Ready to spin'}</p>
              </div>

              {/* Right: today's result + countdown */}
              <div className="order-3">
                <div className="rounded-3xl border border-purple-400/30 rixos-tile px-5 py-4 text-center">
                  <div className="text-sm font-bold text-white">Today’s ROI Result</div>
                  {spinResult || latestSpin ? (
                    <>
                      <div className="mt-1 text-5xl font-black tracking-tight text-emerald-400" style={{ textShadow: '0 0 26px rgba(52,211,153,0.45)' }}>
                        {formatRoiDisplay((spinResult?.spinCycle ?? latestSpin)?.roiPct ?? '0')}%
                      </div>
                      <div className="mt-1 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-200">
                        <svg viewBox="0 0 24 24" className="h-4 w-4 text-emerald-400" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <circle cx="12" cy="12" r="10" /><path d="m8 12.5 2.5 2.5L16 9.5" />
                        </svg>
                        {spinResult ? `ROI Credited · $${formatUsdtTrimmed(spinResult.capResult.creditedUsdt)} USDT` : 'ROI Credited for Today'}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mt-1 text-4xl font-black tracking-tight text-amber-300">Ready</div>
                      <div className="mt-1 text-xs font-semibold text-slate-300">Spin now to reveal today’s ROI</div>
                    </>
                  )}
                  <div className="my-4 border-t border-purple-400/20" />
                  <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Next Spin In</div>
                  <div className="mx-auto mt-2 flex w-fit items-center gap-2 rounded-full border border-fuchsia-400/40 bg-gradient-to-r from-violet-700/70 to-fuchsia-700/70 px-5 py-2 shadow-[0_8px_22px_rgba(168,85,247,0.35)]">
                    <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" />
                    </svg>
                    <span className="font-mono text-lg font-black text-white">{countdown.hh}:{countdown.mm}:{countdown.ss}</span>
                  </div>
                </div>
              </div>
            </div>

            {spinResult && (
              <div className="mt-4 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                Spin Rate: <strong>{formatRoiDisplay(spinResult.spinCycle.roiPct)}%</strong> · Credited:{' '}
                <strong>${formatUsdtTrimmed(spinResult.capResult.creditedUsdt)} USDT</strong>
              </div>
            )}
            {spinError && (
              <div className="mt-4 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                {spinError}
              </div>
            )}
          </section>

          {/* 3X Income Capping Journey */}
          <section className="wo-roi-panel rixos-glass rounded-2xl p-4 sm:p-5 rixos-enter" style={{ animationDelay: '280ms' }}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-300">
                  EARNING CYCLE
                </div>
                <h2 className="text-sm font-bold text-white sm:text-base">
                  {overview?.capSummary.capMultiplier ?? 3}X Income Capping Progress
                </h2>
              </div>
              <span className="text-sm font-black text-fuchsia-300">
                {capProgressPct.toFixed(1)}%
              </span>
            </div>

            <div className="mt-3 flex items-baseline justify-between text-xs text-slate-300">
              <span>Consumed: <strong className="text-white">${formatUsdtDisplay(capConsumedUsdt)}</strong></span>
              <span>Max Cap: <strong className="text-white">${formatUsdtDisplay(capTotalUsdt)}</strong></span>
            </div>

            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-purple-950/70">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-sky-400 transition-all duration-500"
                style={{ width: `${capProgressPct}%` }}
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-purple-400/20 rixos-tile p-3">
                <div className="text-[10px] text-slate-400">Total Investment</div>
                <div className="mt-0.5 text-sm font-extrabold text-white">
                  ${formatUsdtDisplay(overview?.capSummary.combinedInvestmentUsdt ?? '0')}
                </div>
              </div>
              <div className="rounded-xl border border-purple-400/20 rixos-tile p-3">
                <div className="text-[10px] text-slate-400">Remaining Cap</div>
                <div className="mt-0.5 text-sm font-extrabold text-emerald-300">
                  ${formatUsdtDisplay(overview?.capSummary.remainingCapUsdt ?? '0')}
                </div>
              </div>
            </div>
          </section>
        </div>

{/* 4. Wealth Orbit-Style Current Holding + Wallet Tabs + Quick Actions */}
        <section className="rixos-glass portfolio-glow rounded-3xl p-4 sm:p-5 rixos-enter" style={{ animationDelay: '70ms' }} aria-label="Portfolio">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                CURRENT HOLDING
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-4xl font-black tracking-tight text-white sm:text-5xl">
                  {hideBalance ? '••••••' : <AnimatedMoney value={selectedHoldingUsdt} suffix="" />}
                </span>
                <span className="text-xs font-semibold text-fuchsia-300">USDT</span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                Member ID · {overview?.user.referralCode ?? '—'} · Mode:{' '}
                {overview?.user.isWorking ? 'Working' : 'Non-Working'}
              </div>
              {wallets?.totalDeposited && (
                <div className="mt-1 text-[11px] text-slate-300">
                  Overall deposited{' '}
                  <strong className="text-emerald-300">${formatUsdtDisplay(wallets.totalDeposited)}</strong>
                  {wallets.totalWithdrawn && (
                    <>
                      {' '}· Withdrawn{' '}
                      <strong className="text-sky-300">${formatUsdtDisplay(wallets.totalWithdrawn)}</strong>
                    </>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setHideBalance((v) => !v)}
              className="rounded-xl border border-purple-400/35 rixos-tile px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-purple-900/30"
            >
              {hideBalance ? 'Show Balance' : 'Hide Balance'}
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" aria-label="Wallet selector" className="inline-flex rounded-xl border border-purple-400/25 rixos-tile p-1">
              <button
                type="button"
                role="tab"
                aria-selected={walletTab === 'main'}
                onClick={() => setWalletTab('main')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  walletTab === 'main'
                    ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Main Wallet
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={walletTab === 'income'}
                onClick={() => setWalletTab('income')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  walletTab === 'income'
                    ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Total Income
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <Link
                href="/dashboard/wallets"
                className="rounded-xl bg-gradient-to-r from-white via-fuchsia-100 to-fuchsia-300 px-3 py-2.5 text-center text-xs font-black text-purple-950 shadow-lg shadow-fuchsia-500/40 transition hover:brightness-110 active:scale-[0.98]"
              >
                ↑ Deposit
              </Link>
              <Link
                href="/dashboard/wallets"
                className="rounded-xl border border-purple-400/35 rixos-tile px-3 py-2 text-center text-xs font-bold text-slate-200 hover:bg-purple-900/30"
              >
                Wallet
              </Link>
              <Link
                href="/dashboard/wallets"
                className="rounded-xl border border-violet-400/40 bg-violet-500/15 px-3 py-2 text-center text-xs font-bold text-violet-200 hover:bg-violet-500/25"
              >
                Withdraw
              </Link>
              <Link
                href="/dashboard/team"
                className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-center text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
              >
                Team
              </Link>
            </div>
          </div>

          {/* 4 Wealth Orbit-Style KPI Tiles */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Link href="/dashboard/packages" className="rounded-xl border border-purple-400/25 rixos-tile p-3 hover:border-fuchsia-400/45">
              <div className="text-[10px] text-slate-400">Active Package</div>
              <div className="mt-0.5 text-sm font-extrabold text-white">${formatUsdtDisplay(activePackageUsdt)}</div>
              <div className="mt-1 text-[10px] text-fuchsia-300">Open packages &rarr;</div>
            </Link>
            <Link href="/dashboard/wallets" className="rounded-xl border border-purple-400/25 rixos-tile p-3 hover:border-fuchsia-400/45">
              <div className="text-[10px] text-slate-400">Main Balance</div>
              <div className="mt-0.5 text-sm font-extrabold text-white">${formatUsdtDisplay(wallets?.mainUsdtBalance ?? '0')}</div>
              <div className="mt-1 text-[10px] text-sky-300">Open wallet &rarr;</div>
            </Link>
            <Link href="/dashboard/team" className="rounded-xl border border-purple-400/25 rixos-tile p-3 hover:border-fuchsia-400/45">
              <div className="text-[10px] text-slate-400">Unlocked Levels</div>
              <div className="mt-0.5 text-sm font-extrabold text-white">
                {overview && overview.user.unlockedGenerationLevels > 0 ? `L1 – L${overview.user.unlockedGenerationLevels}` : '0 / 21'}
              </div>
              <div className="mt-1 text-[10px] text-violet-300">{overview?.user.activeDirectCount ?? 0} active directs &rarr;</div>
            </Link>
            <Link href="/dashboard/team-rewards" className="rounded-xl border border-purple-400/25 rixos-tile p-3 hover:border-fuchsia-400/45">
              <div className="text-[10px] text-slate-400">Team Fresh BV</div>
              <div className="mt-0.5 text-sm font-extrabold text-white">{formatUsdtDisplay(teamBv?.totalFreshBv)} BV</div>
              <div className="mt-1 text-[10px] text-emerald-300">Open rewards &rarr;</div>
            </Link>
          </div>
        </section>

                {/* 3. Wealth Orbit-Style Earnings Breakdown (8 RIXOS Income Streams) */}
        {/* 4B. Team Overview + My Income Tiles (Phase D presentation) */}
        <section className="space-y-5" aria-label="Team overview and income summary">
          <div>
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2 className="flex items-center gap-2 text-sm font-black text-white sm:text-base">
                <svg viewBox="0 0 24 24" className="h-5 w-5 text-fuchsia-300" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
                Team Overview
              </h2>
              <Link href="/dashboard/team" className="text-[11px] font-bold text-fuchsia-300 hover:underline">View Team →</Link>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2 sm:gap-3">
              <Link href="/dashboard/team" className="wo-quick-tile flex items-center gap-2.5 rounded-2xl border border-fuchsia-400/35 bg-gradient-to-b from-fuchsia-600/20 to-purple-950/60 px-3 py-3 sm:px-4">
                <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 text-fuchsia-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
                <span className="min-w-0">
                  <span className="block truncate text-[10px] font-semibold text-slate-300">Direct</span>
                  <span className="block truncate text-base font-black text-white sm:text-lg">{overview?.directs?.length ?? overview?.user.activeDirectCount ?? '—'}</span>
                </span>
              </Link>
              <Link href="/dashboard/team" className="wo-quick-tile flex items-center gap-2.5 rounded-2xl border border-cyan-400/35 bg-gradient-to-b from-cyan-500/20 to-sky-950/60 px-3 py-3 sm:px-4">
                <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 text-cyan-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="5" r="2.5" /><circle cx="5" cy="19" r="2.5" /><circle cx="19" cy="19" r="2.5" /><path d="M12 7.5v3M12 10.5 6.2 16.8M12 10.5l5.8 6.3" /></svg>
                <span className="min-w-0">
                  <span className="block truncate text-[10px] font-semibold text-slate-300">All Team</span>
                  <span className="block truncate text-base font-black text-white sm:text-lg">{teamSummary ? teamSummary.totalMembers : '—'}</span>
                </span>
              </Link>
              <Link href="/dashboard/team" className="wo-quick-tile flex items-center gap-2.5 rounded-2xl border border-amber-400/35 bg-gradient-to-b from-amber-500/20 to-yellow-950/60 px-3 py-3 sm:px-4">
                <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 text-amber-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5z" /><path d="m3 13 9 5 9-5" /></svg>
                <span className="min-w-0">
                  <span className="block truncate text-[10px] font-semibold text-slate-300">Team Business</span>
                  <span className="block truncate text-base font-black text-white sm:text-lg">
                    {hideBalance || !teamSummary ? (hideBalance ? '••••' : '—') : `$${formatUsdtDisplay(sumUsdt4(teamSummary.levels.map((l) => l.combinedInvestmentUsdt)))}`}
                  </span>
                </span>
              </Link>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2 className="flex items-center gap-2 text-sm font-black text-white sm:text-base">
                <svg viewBox="0 0 24 24" className="h-5 w-5 text-fuchsia-300" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
                My Income
              </h2>
              <Link href="/dashboard/income" className="text-[11px] font-bold text-fuchsia-300 hover:underline">View Details →</Link>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
              {[
                { label: 'Direct Income', value: lifetimeTotals.directReferral, tone: 'border-fuchsia-400/35 from-fuchsia-600/20 to-purple-950/60', icon: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></> },
                { label: 'Level Income', value: lifetimeTotals.generationLevel, tone: 'border-sky-400/35 from-sky-500/20 to-blue-950/60', icon: <><path d="M12 3v4M12 7H5m7 0h7M5 7v4h14V7M12 11v4m0 0H8m4 0h4m-4 4v2" /><circle cx="12" cy="3" r="0.5" /></> },
                { label: 'Differential Income', value: lifetimeTotals.differentialIncome, tone: 'border-violet-400/35 from-violet-600/20 to-indigo-950/60', icon: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></> },
                { label: 'Excellence Award', value: lifetimeTotals.excellenceAward, tone: 'border-amber-400/35 from-amber-500/20 to-yellow-950/60', icon: <><circle cx="12" cy="14" r="5" /><path d="M8.5 9.5 6 3h4l2 3 2-3h4l-2.5 6.5M12 11.5l.8 1.6 1.8.3-1.3 1.2.3 1.8-1.6-.9-1.6.9.3-1.8-1.3-1.2 1.8-.3L12 11.5z" /></> },
                { label: 'Team Reward', value: lifetimeTotals.teamBusinessReward, tone: 'border-cyan-400/35 from-cyan-500/20 to-teal-950/60', icon: <><ellipse cx="8" cy="6" rx="6" ry="3" /><path d="M2 6v6c0 1.7 2.7 3 6 3s6-1.3 6-3V6M2 12v6c0 1.7 2.7 3 6 3s6-1.3 6-3v-6" /></> },
                { label: 'Champion Pool', value: lifetimeTotals.championPoolPayout, tone: 'border-indigo-400/35 from-indigo-600/20 to-blue-950/60', icon: <><path d="m12 3 9 5-9 5-9-5 9-5z" /><path d="m3 13 9 5 9-5" /></> },
              ].map((tile) => (
                <Link key={tile.label} href="/dashboard/income" className={`wo-quick-tile flex items-center gap-2.5 rounded-2xl border bg-gradient-to-b to-transparent px-3 py-3 sm:px-4 ${tile.tone}`}>
                  <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 text-white/85" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{tile.icon}</svg>
                  <span className="min-w-0">
                    <span className="block truncate text-[10px] font-semibold text-slate-300">{tile.label}</span>
                    <span className="block truncate text-sm font-black text-white sm:text-base">{hideBalance ? '••••••' : `$${formatUsdtDisplay(tile.value)}`}</span>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="rixos-glass rounded-2xl p-4 sm:p-5 rixos-enter" aria-label="Earnings breakdown" style={{ animationDelay: '140ms' }}>
          <div className="mb-3 flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-300">
                EARNINGS BREAKDOWN
              </div>
              <h2 className="text-base font-extrabold text-white">RIXOS 8 Income Streams</h2>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-slate-400">Total Earned</div>
              <div className="text-base font-black text-emerald-300">
                ${formatUsdtDisplay(lifetimeTotals.totalEarned)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {incomeStreams.map((stream) => (
              <Link
                key={stream.type}
                href={`/dashboard/income?type=${stream.type}`}
                className="flex flex-col justify-between rounded-xl border border-purple-400/25 rixos-tile p-3 transition hover:border-fuchsia-400/50"
              >
                <div>
                  <div className="text-[10px] font-bold tracking-wider text-slate-400">{stream.title}</div>
                  <div className="mt-1 text-base font-black text-white">
                    <AnimatedMoney value={stream.amount} suffix="" />
                  </div>
                </div>
                <div className="mt-1.5 text-[10px] text-purple-300">{stream.sub} &rarr;</div>
              </Link>
            ))}
          </div>
        </section>

        {/* 5. Dedicated Plan Sections (Generation, Differential, Excellence & Team Reward, Champion Pool) */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="rixos-glass rounded-2xl p-4 rixos-enter" style={{ animationDelay: '350ms' }}>
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-violet-300">GENERATION PLAN</div>
                <h2 className="text-sm font-bold text-white sm:text-base">Generation Level Income (L1–L21)</h2>
              </div>
              <Link href="/dashboard/team" className="text-xs font-semibold text-violet-300 hover:underline">
                View Tree &rarr;
              </Link>
            </div>
            <div className="mt-2.5 flex items-center justify-between text-xs">
              <span className="text-slate-300">Unlocked: <strong className="text-white">{overview?.user.unlockedGenerationLevels ?? 0} / 21</strong></span>
              <span className="font-bold text-violet-300">${formatUsdtDisplay(lifetimeTotals.generationLevel)}</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-purple-950/70">
              <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-sky-400" style={{ width: `${unlockedGenPct}%` }} />
            </div>
          </section>

          <section className="wo-diff-panel rixos-glass rixos-enter overflow-hidden rounded-3xl p-4 sm:p-5" style={{ animationDelay: '420ms' }} aria-label="Differential and same rank">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-300">DIFFERENTIAL &amp; SAME RANK</div>
                <h2 className="mt-0.5 text-sm font-black text-white sm:text-base">Differential &amp; Same Rank Extra (20%)</h2>
              </div>
              <Link href="/differential" className="shrink-0 text-xs font-semibold text-fuchsia-300 hover:underline">
                Details &rarr;
              </Link>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-[168px_minmax(0,1fr)]">
              {/* Rank medallion (reference-style framed badge) */}
              <div className="wo-diff-medallion flex flex-col items-center px-3 py-4 text-center">
                <DifferentialRankBadge rankId={overview?.user.differentialRankId ?? 0} />
                <div className="mt-2 max-w-full truncate text-sm font-black text-white">
                  {overview?.user.rankName ?? 'Unranked'}
                </div>
                <span className="mt-1.5 rounded-full border border-purple-400/45 bg-purple-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-[#e9d5ff]">
                  Rank {overview?.user.differentialRankId ?? 0} / 9
                </span>
              </div>

              {/* Stats + rank ladder + monthly sparkline */}
              <div className="min-w-0">
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-2xl bg-black/40 px-3 py-2.5">
                    <div className="text-[10px] font-semibold text-slate-400">Differential</div>
                    <div className="mt-0.5 truncate font-black text-emerald-300">${formatUsdtDisplay(lifetimeTotals.differentialIncome)}</div>
                  </div>
                  <div className="rounded-2xl bg-black/40 px-3 py-2.5">
                    <div className="text-[10px] font-semibold text-slate-400">Same Rank 20%</div>
                    <div className="mt-0.5 truncate font-black text-amber-300">${formatUsdtDisplay(lifetimeTotals.sameRankExtra)}</div>
                  </div>
                  <div className="rounded-2xl bg-black/40 px-3 py-2.5">
                    <div className="text-[10px] font-semibold text-slate-400">Blocked</div>
                    <div className="mt-0.5 truncate font-black text-rose-300">${formatUsdtDisplay(wallets?.blockedDifferential ?? '0')}</div>
                  </div>
                </div>

                <div className="mt-3">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    <span>Rank ladder</span>
                    <span className="text-fuchsia-300">{overview?.user.differentialRankId ?? 0} / 9 achieved</span>
                  </div>
                  <div className="relative mt-2.5 px-1">
                    <div className="h-2 overflow-hidden rounded-full bg-purple-950/80">
                      <AnimatedBar pct={((overview?.user.differentialRankId ?? 0) / 9) * 100} className="bg-gradient-to-r from-[#9333EA] via-[#A855F7] to-amber-300" />
                    </div>
                    <div className="mt-1.5 flex justify-between" aria-hidden="true">
                      {Array.from({ length: 9 }, (_, i) => (
                        <span key={i} className={`h-2 w-2 rounded-full border ${i < (overview?.user.differentialRankId ?? 0) ? 'border-amber-300 bg-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.7)]' : 'border-purple-400/50 bg-purple-950'}`} />
                      ))}
                    </div>
                  </div>
                </div>

                <DifferentialSparkline rows={incomeRows} />
                <p className="text-[10px] text-slate-500">Monthly differential income (from income summary)</p>
              </div>
            </div>

            <Link
              href="/differential"
              className="mt-4 block rounded-2xl bg-gradient-to-r from-[#9333EA] to-[#A855F7] px-3 py-2.5 text-center text-xs font-black uppercase tracking-wider text-white shadow-[0_10px_28px_rgba(147,51,234,0.4)] transition hover:brightness-110 active:scale-[0.99]"
            >
              Open Differential Dashboard →
            </Link>
          </section>

          <section className="rixos-glass rounded-2xl p-4 rixos-enter" style={{ animationDelay: '490ms' }}>
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">AWARDS &amp; BV</div>
                <h2 className="text-sm font-bold text-white sm:text-base">Excellence Award &amp; Team Business Reward</h2>
              </div>
              <Link href="/dashboard/team-rewards" className="text-xs font-semibold text-emerald-300 hover:underline">
                Open &rarr;
              </Link>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-xl rixos-tile p-2.5">
                <div className="text-[10px] text-slate-400">Excellence</div>
                <div className="mt-0.5 font-bold text-amber-300">${formatUsdtDisplay(lifetimeTotals.excellenceAward)}</div>
              </div>
              <div className="rounded-xl rixos-tile p-2.5">
                <div className="text-[10px] text-slate-400">Team Reward</div>
                <div className="mt-0.5 font-bold text-emerald-300">${formatUsdtDisplay(lifetimeTotals.teamBusinessReward)}</div>
              </div>
              <div className="rounded-xl rixos-tile p-2.5">
                <div className="text-[10px] text-slate-400">Fresh BV</div>
                <div className="mt-0.5 font-bold text-sky-300">{formatUsdtDisplay(teamBv?.totalFreshBv)}</div>
              </div>
            </div>
          </section>

          <section className="rixos-glass rounded-2xl p-4 rixos-enter" style={{ animationDelay: '560ms' }}>
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-yellow-300">100-DAY POOL</div>
                <h2 className="text-sm font-bold text-white sm:text-base">Champion Pool &amp; Game Zone</h2>
              </div>
              <Link href="/champion-pool" className="text-xs font-semibold text-yellow-300 hover:underline">
                Pool Status &rarr;
              </Link>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl rixos-tile p-2.5">
                <div className="text-[10px] text-slate-400">Champion Pool Payout</div>
                <div className="mt-0.5 font-bold text-yellow-300">${formatUsdtDisplay(lifetimeTotals.championPoolPayout)}</div>
              </div>
              <div className="rounded-xl rixos-tile p-2.5">
                <div className="text-[10px] text-slate-400">Game Zone</div>
                <div className="mt-0.5 truncate font-bold text-purple-200">{casinoStatus?.integrationStatus ?? 'READY'}</div>
              </div>
            </div>
          </section>
        </div>

        {/* 6. My Wallets (USDT) */}
        <section className="rixos-glass rounded-2xl p-4 rixos-enter" style={{ animationDelay: '560ms' }}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white sm:text-base">My Wallets (USDT)</h2>
            <Link
              href="/dashboard/wallets"
              className="rounded-lg border border-fuchsia-400/40 bg-purple-900/40 px-2.5 py-1 text-[11px] font-semibold text-fuchsia-200 hover:bg-purple-800/50"
            >
              Deposit / Withdraw &harr;
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {walletCards.map((card) => (
              <div key={card.label} className={`rixos-tile rounded-xl border bg-gradient-to-r p-3 backdrop-blur-md ${card.tone}`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-200">{card.label}</div>
                    <div className="text-[10px] text-slate-300/80">{card.sub}</div>
                  </div>
                  <div className="text-base font-extrabold text-white"><AnimatedMoney value={card.amount} suffix="" /></div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 7. Wealth Orbit-Style Referral Link Card (Copy + WhatsApp + Telegram) */}
        <section className="rixos-glass rounded-2xl p-4 sm:p-5 rixos-enter" style={{ animationDelay: '560ms' }}>
          <div className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-300">
            MY REFERRAL LINK
          </div>
          <h2 className="mt-0.5 text-base font-extrabold text-white">Invite &amp; grow your RIXOS network</h2>
          <p className="mt-1 text-xs text-slate-400">
            Members who register through this link join your sponsor network and unlock deeper generation levels.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              readOnly
              value={referralLink}
              aria-label="Referral link"
              className="flex-1 rounded-xl border border-purple-400/30 bg-[#0e091e] px-3 py-2 font-mono text-xs text-purple-200"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="rounded-xl border border-fuchsia-400/50 bg-fuchsia-500/20 px-4 py-2 text-xs font-bold text-fuchsia-200 hover:bg-fuchsia-500/30"
              >
                {copiedLink ? 'Copied' : 'Copy'}
              </button>
              <a
                href={`https://wa.me/?text=${shareText}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
              >
                WhatsApp
              </a>
              <a
                href={`https://t.me/share/url?url=${encodeURIComponent(referralLink)}&text=${encodeURIComponent('Join me on RIXOS GLOBAL')}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
              >
                Telegram
              </a>
            </div>
          </div>
        </section>

        {/* 8. Portfolio Activity & Recent ROI History */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="rixos-glass rounded-2xl p-4 rixos-enter" style={{ animationDelay: '560ms' }}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white sm:text-base">Active Packages</h2>
              <Link href="/dashboard/packages" className="text-xs font-semibold text-fuchsia-300 hover:underline">
                View all &rarr;
              </Link>
            </div>
            {activePackages.length === 0 ? (
              <p className="text-xs text-slate-400">No active packages yet.</p>
            ) : (
              <ul className="space-y-2">
                {activePackages.map((pkg) => (
                  <li key={pkg.id} className="flex items-center justify-between rounded-xl border border-fuchsia-400/25 rixos-tile px-3 py-2.5 text-xs">
                    <div>
                      <div className="font-extrabold text-white">
                        ${formatUsdtDisplay(pkg.amountUsdt ?? pkg.plan?.amountUsdt ?? '0')} USDT
                      </div>
                      <div className="text-[10px] text-slate-400">{pkg.plan?.name ?? 'Daily Spin ROI'}</div>
                    </div>
                    <span className="rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      {pkg.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rixos-glass rounded-2xl p-4 rixos-enter" style={{ animationDelay: '560ms' }}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white sm:text-base">Recent ROI History</h2>
              <Link href="/dashboard/income?type=PERSONAL_ROI" className="text-xs font-semibold text-fuchsia-300 hover:underline">
                Details &rarr;
              </Link>
            </div>
            {spinHistory.length === 0 ? (
              <p className="text-xs text-slate-400">No spins yet today.</p>
            ) : (
              <ul className="divide-y divide-purple-400/15">
                {spinHistory.slice(0, 5).map((spin) => (
                  <li key={spin.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                    <span className="text-slate-300">
                      {spin.roiDate} <span className="text-slate-500">· {spin.roiSource}</span>
                    </span>
                    <span className="text-right">
                      <strong className="text-white">{formatRoiDisplay(spin.roiPct)}%</strong>{' '}
                      <span className="text-fuchsia-300">${formatUsdtDisplay(spin.roiAmount)} USDT</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {overview?.announcementBanner && (
          <div className="rounded-2xl border border-fuchsia-400/35 bg-fuchsia-500/10 px-4 py-2.5 text-xs font-medium text-fuchsia-100">
            <span className="mr-2 rounded bg-fuchsia-500/30 px-1.5 py-0.5 text-[10px] font-bold uppercase text-fuchsia-200">
              Notice
            </span>
            {overview.announcementBanner}
          </div>
        )}
      </div>

      {spinPopupOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Daily ROI Spin"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#060312]/80 px-4 py-6 backdrop-blur-md"
        >
          {spinResult && (
            <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
              {[
                { left: '8%', delay: '0s', duration: '2.6s', color: '#e879f9', drift: '24px' },
                { left: '18%', delay: '0.15s', duration: '2.9s', color: '#fbbf24', drift: '-18px' },
                { left: '28%', delay: '0.05s', duration: '2.4s', color: '#38bdf8', drift: '30px' },
                { left: '40%', delay: '0.2s', duration: '3.1s', color: '#34d399', drift: '-22px' },
                { left: '52%', delay: '0.1s', duration: '2.5s', color: '#c084fc', drift: '16px' },
                { left: '64%', delay: '0.25s', duration: '2.8s', color: '#fbbf24', drift: '-26px' },
                { left: '76%', delay: '0.08s', duration: '2.7s', color: '#f472b6', drift: '20px' },
                { left: '88%', delay: '0.18s', duration: '3.0s', color: '#60a5fa', drift: '-16px' },
              ].map((piece, idx) => (
                <span
                  key={idx}
                  className="rixos-confetti fixed top-0 h-3 w-2 rounded-sm"
                  style={
                    {
                      left: piece.left,
                      backgroundColor: piece.color,
                      animationDelay: piece.delay,
                      animationDuration: piece.duration,
                      '--confetti-drift': piece.drift,
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          )}

          <div className="rixos-popup-in relative max-h-[92vh] w-full max-w-sm overflow-y-auto rounded-3xl border border-fuchsia-400/50 bg-gradient-to-b from-[#1d1136] via-[#130c28] to-[#0b071a] p-5 text-center shadow-2xl shadow-fuchsia-500/30 sm:p-6">
            <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-fuchsia-300">
              RIXOS Daily ROI
            </div>
            <h3 className="mt-1 text-lg font-black text-white">
              {spinResult ? 'Congratulations!' : 'Spinning…'}
            </h3>
            <p className="mt-0.5 text-[11px] text-purple-200/80">
              {spinResult
                ? 'The wheel stopped at the ROI confirmed by the server.'
                : 'Your ROI is being confirmed by the server…'}
            </p>

            <div className="mx-auto mt-3 w-full max-w-[280px]" aria-hidden="true">
              <SpinWheelSvg
                rotation={wheelRotation}
                highlightedIndex={spinResult ? highlightedIndex : null}
                spinning={spinning}
                className="block h-auto w-full"
              />
            </div>

            {spinResult ? (
              <div className="rixos-celebrate-pop mt-3">
                <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-300">
                  You Won
                </div>
                <div className="mt-0.5 text-2xl font-black text-white">
                  {formatRoiDisplay(spinResult.spinCycle.roiPct)}%
                </div>
                <p className="mt-1 text-xs text-emerald-200">
                  ROI Credited:{' '}
                  <strong>${formatUsdtTrimmed(spinResult.capResult.creditedUsdt)} USDT</strong>
                </p>
                {Number(spinResult.capResult.overflowUsdt) > 0 && (
                  <p className="mt-1 text-[11px] text-amber-300">
                    Cap Overflow: ${formatUsdtTrimmed(spinResult.capResult.overflowUsdt)} USDT
                    {spinResult.capResult.cappedOut ? ' (Cap Reached)' : ''}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleCloseSpinPopup}
                  className="mt-4 w-full rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-purple-500/30 transition hover:brightness-110"
                >
                  Continue
                </button>
              </div>
            ) : spinError ? (
              <div className="mt-3">
                <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  {spinError}
                </p>
                <button
                  type="button"
                  onClick={handleCloseSpinPopup}
                  className="mt-3 w-full rounded-xl border border-purple-400/40 rixos-tile px-4 py-2.5 text-xs font-bold text-white transition hover:bg-purple-800/40"
                >
                  Close
                </button>
              </div>
            ) : (
              <p className="mt-3 text-xs text-purple-200/80">Spinning…</p>
            )}
          </div>
        </div>
      )}
    </PortalShell>
  );
}
