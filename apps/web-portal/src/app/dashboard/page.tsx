'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { AnimatedBar, TrophySvg } from '@/components/viz';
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
    capMultiplier: string | number;
    maxCapUsdt?: string;
    totalConsumedForCapUsdt?: string;
    roiCapConsumedUsdt?: string;
    workingCapConsumedUsdt?: string;
    totalCapUsdt?: string;
    consumedCapUsdt?: string;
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
  earningWithdrawn?: string;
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
  demoRepeat?: boolean;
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
  powerLegBv?: string;
  otherLegsBv?: string;
  slabs?: Array<{
    slabIndex: number;
    slabBv?: number;
    rewardUsdt: number;
    claimCount: number;
    eligibleNow: boolean;
    inCooldown?: boolean;
    requiredPowerBv?: string;
    requiredOtherBv?: string;
  }>;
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

function DifferentialRankBadge({ rankId, className = 'h-28 w-28 sm:h-32 sm:w-32' }: { rankId: number; className?: string }) {
  const c = rankTierColors(rankId);
  const gid = `diff-rank-${rankId}`;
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
        <linearGradient id="wheelWinner" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="55%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
        <radialGradient id="wheelSheen" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.20" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx={cx} cy={cy} r={97} fill="#12082a" stroke="url(#wheelGold)" strokeWidth="5" />
      {Array.from({ length: 8 }, (_, i) => {
        const dot = polarPoint(cx, cy, 97, i * 45 + 22.5);
        return <circle key={i} cx={dot.x} cy={dot.y} r="2.1" fill="#fde68a" opacity="0.9" />;
      })}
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
                fill={isWinner ? 'url(#wheelWinner)' : ['#7c3aed', '#c026d3', '#4f46e5', '#9333ea'][i % 4]}
                stroke={isWinner ? '#fde68a' : 'rgba(8,4,20,0.85)'}
                strokeWidth={isWinner ? 2.5 : 1.5}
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
      <ellipse cx="72" cy="64" rx="58" ry="30" fill="url(#wheelSheen)" transform="rotate(-28 72 64)" pointerEvents="none" />
      <circle cx={cx} cy={cy} r={31} fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1" strokeDasharray="2 3" />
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
      <polygon points="100,0 85,21 115,21" fill="url(#wheelGold)" stroke="#92400e" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="100" cy="13" r="3.2" fill="#fff7ed" stroke="#92400e" strokeWidth="1.2" />
    </svg>
  );
}

function PfSvg({ children, size = 24 }: { children: React.ReactNode; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

function PfCardChip() {
  return (
    <svg viewBox="0 0 56 40" className="h-9 w-12 sm:h-11 sm:w-14" aria-hidden="true">
      <defs>
        <linearGradient id="pfChipGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="55%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
      </defs>
      <rect x="2" y="4" width="52" height="32" rx="7" fill="url(#pfChipGold)" stroke="#92400e" strokeWidth="1.6" />
      <rect x="17" y="12" width="22" height="16" rx="3" fill="none" stroke="#92400e" strokeWidth="1.4" />
      <path d="M17 20h22M28 12v16M17 16.5h6M33 16.5h6M17 23.5h6M33 23.5h6" stroke="#92400e" strokeWidth="1.3" fill="none" />
    </svg>
  );
}

const PfIcons = {
  eye: (<><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>),
  eyeOff: (<><path d="M3 3l18 18" /><path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a17.6 17.6 0 0 1-2.9 3.6M6.6 7.6A16.8 16.8 0 0 0 2.5 12S6 18 12 18c1.2 0 2.3-.2 3.3-.6" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>),
  wallet: (<><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h11.2L19 3.2A1.5 1.5 0 0 1 20.4 4.7V7" /><path d="M3 7.5V18a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2H5.6A2.6 2.6 0 0 1 3 5.4" /><circle cx="16.6" cy="14.6" r="1.3" fill="currentColor" stroke="none" /></>),
  layers: (<><path d="M12 3 3 8l9 5 9-5-9-5Z" /><path d="m3.5 13 8.5 4.7L20.5 13" /></>),
  balance: (<><rect x="2.8" y="6" width="18.4" height="13" rx="3" /><path d="M2.8 10.2h18.4" /><circle cx="16.8" cy="14.6" r="1.3" fill="currentColor" stroke="none" /></>),
  roi: (<><path d="M4 20h16" /><path d="M7.5 16.5v-4M12 16.5v-8M16.5 16.5v-6" /><path d="m5 9.5 4-3.5 3 2.5 4.5-4.5" /><path d="M16.8 3.8h2.9v2.9" /></>),
  withdrawn: (<><path d="M12 3v11" /><path d="m7.5 9.5 4.5 4.5 4.5-4.5" /><path d="M4 15v3.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V15" /></>),
  package: (<><path d="M12 3 4 7v10l8 4 8-4V7l-8-4Z" /><path d="M4 7l8 4 8-4" /><path d="M12 11v9" /></>),
  percent: (<><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-7 7" /><circle cx="9.2" cy="9.2" r="1.15" fill="currentColor" stroke="none" /><circle cx="14.8" cy="14.8" r="1.15" fill="currentColor" stroke="none" /></>),
  deposit: (<><path d="M12 3v10" /><path d="m8 9 4 4 4-4" /><path d="M4 16.5V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.5" /></>),
  withdraw: (<><path d="M6.5 17.5 17 7" /><path d="M8.5 7H17v8.5" /></>),
  withdrawOut: (<><path d="M4 10V6a2 2 0 0 1 2-2h8.5" /><path d="M4 10v8a2 2 0 0 0 2 2h8" /><path d="M13.5 4.5H20V11" /><path d="M19.5 4.5 11 13" /></>),
  banknote: (<><rect x="2.5" y="5.5" width="19" height="13" rx="2.5" /><circle cx="12" cy="12" r="3.2" /><path d="M6 9.2v.01M18 14.8v.01" /></>),
};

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
  const [portfolioVisible, setPortfolioVisible] = useState(false);
  const [walletSide, setWalletSide] = useState<'main' | 'earning'>('main');
  const [completedWithdrawn, setCompletedWithdrawn] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Array<{ status: string; grossAmount: string }>>('/withdrawals')
      .then((v) => {
        if (cancelled || !Array.isArray(v)) return;
        setCompletedWithdrawn(
          sumUsdt4(v.filter((w) => w.status === 'COMPLETED').map((w) => String(w.grossAmount))),
        );
      })
      .catch(() => { if (!cancelled) setCompletedWithdrawn(null); });
    return () => { cancelled = true; };
  }, []);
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

  const [diffFlow, setDiffFlow] = useState<{
    blockedDifferentialUsdt: string;
    totalDifferentialIncomeUsdt: string;
    recentEvents: Array<{ downlineRoiPct: string | null; appliedDifferentialPct: string | null }>;
  } | null>(null);
  const [incomeTxs, setIncomeTxs] = useState<Array<{
    id: string;
    incomeType: string;
    incomeAmount: string;
    entryStatus: string;
    transactionDate: string;
    levelNumber?: number | null;
  }>>([]);

  useEffect(() => {
    let cancelled = false;
    apiFetch<typeof diffFlow>('/differential/dashboard')
      .then((v) => { if (!cancelled) setDiffFlow(v); })
      .catch(() => { if (!cancelled) setDiffFlow(null); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<typeof incomeTxs>('/income-reports/transactions?take=500')
      .then((v) => { if (!cancelled) setIncomeTxs(Array.isArray(v) ? v : []); })
      .catch(() => { if (!cancelled) setIncomeTxs([]); });
    return () => { cancelled = true; };
  }, []);

  const [excellencePlans, setExcellencePlans] = useState<Array<{ amountUsdt: string; excellenceAward?: string }>>([]);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Array<{ amountUsdt: string; excellenceAward?: string }>>('/packages/plans')
      .then((v) => { if (!cancelled) setExcellencePlans(Array.isArray(v) ? v : []); })
      .catch(() => { if (!cancelled) setExcellencePlans([]); });
    return () => { cancelled = true; };
  }, []);

  const [poolData, setPoolData] = useState<{
    activeCycle: {
      cycleNumber: number;
      status: string;
      totalPoolCollectionUsdt: string;
      startedAt: string | null;
      endsAt: string | null;
      remainingDaysCountdown: number;
    } | null;
    currentHighestRankHolder: { email: string; rankName: string; differentialRankId: number; cumulativeLegBusinessUsdt: string } | null;
    winnerDetails: { email: string; rankName: string; differentialRankId: number } | null;
    distributionHistory: Array<{
      cycleNumber: number;
      totalCollectedUsdt: string;
      releasedAt: string | null;
      winner: { email: string; rankName: string; amountUsdt: string; releasedAt: string } | null;
    }>;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<typeof poolData>('/champion-pool/status')
      .then((v) => { if (!cancelled) setPoolData(v); })
      .catch(() => { if (!cancelled) setPoolData(null); });
    return () => { cancelled = true; };
  }, []);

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
  const todayKeyUtc = new Date(nowMs).toISOString().slice(0, 10);
  const spinsToday = spinHistory.filter(
    (s) =>
      (s.roiDate || '').slice(0, 10) === todayKeyUtc ||
      (s.spunAt || '').slice(0, 10) === todayKeyUtc,
  ).length;
  const todayRoiFromTxsUsdt = sumUsdt4(
    incomeTxs
      .filter(
        (tx) =>
          tx.incomeType === 'PERSONAL_ROI' &&
          tx.entryStatus === 'CREDITED' &&
          (tx.transactionDate || '').slice(0, 10) === todayKeyUtc,
      )
      .map((tx) => tx.incomeAmount),
  );
  const todayRoiEarningUsdt =
    spinResult &&
    !spinResult.demoRepeat &&
    (spinResult.spinCycle.roiDate || '').slice(0, 10) === todayKeyUtc &&
    Number(todayRoiFromTxsUsdt || 0) === 0
      ? spinResult.capResult.creditedUsdt
      : todayRoiFromTxsUsdt;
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
      apiFetch<typeof incomeTxs>('/income-reports/transactions?take=500')
        .then((v) => { if (Array.isArray(v)) setIncomeTxs(v); })
        .catch(() => undefined);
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

  const capConsumedUsdt = overview?.capSummary.totalConsumedForCapUsdt ?? overview?.capSummary.consumedCapUsdt ?? '0';
  const capTotalUsdt = overview?.capSummary.maxCapUsdt ?? overview?.capSummary.totalCapUsdt ?? '0';
  const capProgressPct = Number(capTotalUsdt) > 0
    ? Math.min(100, Math.max(0, (Number(capConsumedUsdt) / Number(capTotalUsdt)) * 100))
    : 0;
  const totalInvestmentUsdt = overview?.capSummary.combinedInvestmentUsdt ?? activePackageUsdt;
  const availableBalanceUsdt = sumUsdt4([
    wallets?.mainUsdtBalance ?? '0',
    wallets?.personalRoiWallet ?? '0',
    wallets?.directLevelWallet ?? '0',
    wallets?.differentialWallet ?? '0',
    wallets?.sameRankExtraWallet ?? '0',
    wallets?.rewardPoolWallet ?? '0',
  ]);
  const totalWithdrawnDisplay = completedWithdrawn ?? wallets?.totalWithdrawn ?? '0';
  const totalEarningWithdrawnDisplay = wallets?.earningWithdrawn ?? completedWithdrawn ?? wallets?.totalWithdrawn ?? '0';
  const totalEarningUsdt = sumUsdt4([
    wallets?.personalRoiWallet ?? '0',
    wallets?.directLevelWallet ?? '0',
    wallets?.differentialWallet ?? '0',
    wallets?.sameRankExtraWallet ?? '0',
    wallets?.rewardPoolWallet ?? '0',
  ]);
  const totalPortfolioUsdt = sumUsdt4([availableBalanceUsdt, activePackageUsdt]);
  const earningCapUsedX = Number(totalInvestmentUsdt) > 0
    ? Number(capConsumedUsdt) / Number(totalInvestmentUsdt)
    : 0;
  const unlockedGenPct = Math.min(
    100,
    Math.round(((overview?.user.unlockedGenerationLevels ?? 0) / 21) * 100),
  );
  const shareText = encodeURIComponent(`Join RIXOS GLOBAL with my referral link: ${referralLink}`);

  const poolElapsedPct = (() => {
    const started = poolData?.activeCycle?.startedAt ? new Date(poolData.activeCycle.startedAt).getTime() : NaN;
    const ends = poolData?.activeCycle?.endsAt ? new Date(poolData.activeCycle.endsAt).getTime() : NaN;
    if (!Number.isFinite(started) || !Number.isFinite(ends) || ends <= started) return 0;
    return Math.min(100, Math.max(0, ((Date.now() - started) / (ends - started)) * 100));
  })();
  const poolRecentWinners = (poolData?.distributionHistory ?? []).filter((d) => d.winner).slice(0, 3);
  const maskEmail = (email: string) => {
    const at = email.indexOf('@');
    if (at < 1) return email;
    return `${email.slice(0, 1)}***${email.slice(at)}`;
  };

  const incomeTimeBars = [...incomeRows]
    .sort((a, b) => a.period.localeCompare(b.period))
    .slice(-6)
    .map((r) => {
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const m = Number.parseInt(r.period.slice(5, 7), 10);
      return {
        label: monthNames[m - 1] ?? r.period.slice(2),
        value: Number(r.totalIncomeUsdt) || 0,
      };
    });
  const incomeTimeMax = Math.max(...incomeTimeBars.map((b) => b.value), 0);
  const levelIncomeByLevel = new Map<number, number>();
  for (const tx of incomeTxs) {
    if (tx.incomeType !== 'GENERATION_LEVEL' || tx.entryStatus !== 'CREDITED' || !tx.levelNumber) continue;
    levelIncomeByLevel.set(tx.levelNumber, (levelIncomeByLevel.get(tx.levelNumber) ?? 0) + (Number(tx.incomeAmount) || 0));
  }
  const maxPresentLevel = levelIncomeByLevel.size ? Math.max(...levelIncomeByLevel.keys()) : 0;
  const levelBars = Array.from({ length: maxPresentLevel }, (_, i) => ({
    label: `L${i + 1}`,
    value: levelIncomeByLevel.get(i + 1) ?? 0,
  }));
  const levelMax = Math.max(...levelBars.map((b) => b.value), 0);
  const excellenceRows = excellencePlans.length > 0
    ? excellencePlans.map((pl) => ({ pair: String(pl.amountUsdt), reward: String(pl.excellenceAward ?? '0') }))
    : [
        { pair: '100', reward: '25' },
        { pair: '500', reward: '100' },
        { pair: '1000', reward: '200' },
        { pair: '2500', reward: '500' },
        { pair: '5000', reward: '1000' },
      ];
  const rewardSlabs = teamBv?.slabs ?? [];
  const rewardAchieved = rewardSlabs.filter((s) => s.claimCount > 0).length;
  const rewardPowerNum = Number(teamBv?.powerLegBv ?? 0) || 0;
  const rewardOtherNum = Number(teamBv?.otherLegsBv ?? 0) || 0;
  const rewardPowerPct = rewardPowerNum + rewardOtherNum > 0
    ? (rewardPowerNum / (rewardPowerNum + rewardOtherNum)) * 100
    : 0;
  const earningRows = [
    { label: 'Personal ROI', amount: lifetimeTotals.personalRoi, tone: 'text-emerald-300' },
    {
      label: 'Direct & Level Income',
      amount: sumUsdt4([lifetimeTotals.directReferral, lifetimeTotals.generationLevel, lifetimeTotals.excellenceAward]),
      tone: 'text-sky-300',
    },
    { label: 'Differential Income', amount: lifetimeTotals.differentialIncome, tone: 'text-violet-300' },
    { label: 'Same Rank Extra', amount: lifetimeTotals.sameRankExtra, tone: 'text-amber-300' },
    {
      label: 'Reward Pool',
      amount: sumUsdt4([lifetimeTotals.teamBusinessReward, lifetimeTotals.championPoolPayout]),
      tone: 'text-fuchsia-300',
    },
  ];
  const recentTxRows = incomeTxs.slice(0, 5).map((tx) => ({
    ...tx,
    label: tx.incomeType
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase()),
    levelLabel: tx.incomeType === 'GENERATION_LEVEL' && tx.levelNumber ? `L${tx.levelNumber}` : null,
  }));

  return (
    <PortalShell>
      <div className="space-y-3">
        {loadError && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {loadError}
          </div>
        )}

        {/* Casino banner — top of the portfolio home */}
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


        {/* My Portfolio — 3D flip wallet (Main front / Earning back) */}
        <section className="rixos-portfolio rixos-enter" aria-label="My Portfolio">
          <div className="flex items-center gap-2.5">
            <span className="h-7 w-1.5 rounded-full bg-gradient-to-b from-fuchsia-400 to-violet-600 shadow-[0_0_12px_rgba(217,70,246,0.8)]" aria-hidden="true" />
            <h2 className="text-xl font-black tracking-wide text-white sm:text-2xl">MY PORTFOLIO</h2>
          </div>

          <div className="pf-switch mt-2.5" role="tablist" aria-label="Wallet switch">
            <button
              type="button"
              role="tab"
              aria-selected={walletSide === 'main'}
              onClick={() => setWalletSide('main')}
              className={`pf-switch-btn ${walletSide === 'main' ? 'is-active' : ''}`}
            >
              <PfSvg size={16}>{PfIcons.wallet}</PfSvg>
              Main Wallet
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={walletSide === 'earning'}
              onClick={() => setWalletSide('earning')}
              className={`pf-switch-btn ${walletSide === 'earning' ? 'is-active' : ''}`}
            >
              <PfSvg size={16}>{PfIcons.roi}</PfSvg>
              Earning Wallet
            </button>
          </div>

          <div className="pf-flip-scene mt-2.5">
            <div className={`pf-flip-inner ${walletSide === 'earning' ? 'is-flipped' : ''}`}>
              {/* FRONT — Main Wallet */}
              <div className="pf-flip-face pf-flip-front flex flex-col" role="tabpanel" aria-label="Main wallet">
                <div className="pf-hero px-4 py-2.5 sm:px-6 sm:py-3">
                  <div className="flex items-start gap-3">
                    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/60 to-fuchsia-700/40 sm:h-14 sm:w-14" aria-hidden="true">
                      <PfCardChip />
                      <span className="absolute -bottom-1.5 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-amber-200/80 bg-gradient-to-br from-amber-300 to-yellow-600 text-[10px] font-black text-amber-900 shadow-[0_0_14px_rgba(245,158,11,0.6)]">
                        ₮
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-black text-white sm:text-base">
                        Hi, {overview?.user.username ?? (loading ? 'Loading…' : 'Member')}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-purple-200/80">
                        <span className="truncate">ID: <strong>{overview?.user.referralCode ?? '—'}</strong></span>
                        <button
                          type="button"
                          onClick={handleCopyId}
                          className="shrink-0 rounded-md border border-purple-400/35 px-2 py-0.5 text-[9px] font-semibold text-purple-200 transition hover:bg-purple-500/20 active:scale-[0.97]"
                        >
                          {copiedId ? 'Copied' : 'Copy ID'}
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 flex items-end justify-between gap-3 border-t border-white/15 pt-2.5">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-purple-200/90 sm:text-xs">
                        Total Portfolio Value
                      </div>
                      <div className="mt-1 whitespace-nowrap text-[clamp(18px,5.4vw,24px)] font-black tracking-tight text-white sm:text-3xl">
                        {portfolioVisible ? `$${formatUsdtDisplay(totalPortfolioUsdt)}` : '$••••••'}{' '}
                        <span className="text-base font-black text-purple-200 sm:text-2xl">USDT</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPortfolioVisible((v) => !v)}
                      aria-pressed={portfolioVisible}
                      aria-label={portfolioVisible ? 'Hide total portfolio value' : 'Show total portfolio value'}
                      className="pf-eye-btn shrink-0"
                    >
                      <PfSvg size={16}>{portfolioVisible ? PfIcons.eyeOff : PfIcons.eye}</PfSvg>
                      {portfolioVisible ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                                <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:gap-3">
                  <div className="pf-glass flex items-center gap-2.5 p-2.5 sm:p-3">
                    <span className="pf-icon pf-icon--violet"><PfSvg>{PfIcons.layers}</PfSvg></span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold leading-tight text-slate-300">Total Investment</div>
                      <div className="whitespace-nowrap text-[15px] font-black text-white sm:text-lg">${formatUsdtDisplay(totalInvestmentUsdt)}</div>
                    </div>
                  </div>
                  <div className="pf-glass flex items-center gap-2.5 p-2.5 sm:p-3">
                    <span className="pf-icon pf-icon--cyan"><PfSvg>{PfIcons.balance}</PfSvg></span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold leading-tight text-slate-300">Available Balance</div>
                      <div className="whitespace-nowrap text-[15px] font-black text-white sm:text-lg">${formatUsdtDisplay(availableBalanceUsdt)}</div>
                    </div>
                  </div>
                  <div className="pf-glass flex items-center gap-2.5 p-2.5 sm:p-3">
                    <span className="pf-icon pf-icon--pink"><PfSvg>{PfIcons.banknote}</PfSvg></span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold leading-tight text-slate-300">Total Withdrawn</div>
                      <div className="whitespace-nowrap text-[15px] font-black text-white sm:text-lg">${formatUsdtDisplay(totalWithdrawnDisplay)}</div>
                    </div>
                  </div>
                  <div className="pf-glass flex items-center gap-2.5 p-2.5 sm:p-3">
                    <span className="pf-icon pf-icon--amber"><PfSvg>{PfIcons.package}</PfSvg></span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold leading-tight text-slate-300">Active Package</div>
                      <div className="whitespace-nowrap text-[15px] font-black text-white sm:text-lg">${formatUsdtDisplay(activePackageUsdt)}</div>
                    </div>
                  </div>
                </div>

                <div className="mt-auto grid grid-cols-3 gap-2.5 pt-2 sm:gap-3">
                  <Link href="/dashboard/wallets#wallet-deposit" className="pf-action">
                    <PfSvg size={20}>{PfIcons.deposit}</PfSvg>
                    Deposit
                  </Link>
                  <Link href="/dashboard/packages" className="pf-action pf-action--pink">
                    <PfSvg size={20}>{PfIcons.package}</PfSvg>
                    Buy Package
                  </Link>
                  <Link href="/dashboard/wallets#wallet-withdraw" className="pf-action">
                    <PfSvg size={20}>{PfIcons.withdrawOut}</PfSvg>
                    Withdraw
                  </Link>
                </div>
              </div>

              {/* BACK — Earning Wallet */}
              <div className="pf-flip-face pf-flip-back flex flex-col" role="tabpanel" aria-label="Earning wallet" aria-hidden={walletSide !== 'earning'}>
                <div className="pf-hero flex items-center gap-4 px-4 py-2 sm:px-6">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/60 to-fuchsia-700/40 sm:h-14 sm:w-14" aria-hidden="true">
                    <PfCardChip />
                  </div>
                  <div className="h-12 w-px shrink-0 bg-purple-200/30 sm:h-14" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-purple-200/90 sm:text-xs">
                      Total Earning
                    </div>
                    <div className="mt-1 whitespace-nowrap text-[clamp(17px,5.4vw,24px)] font-black tracking-tight text-white sm:text-3xl">
                      ${formatUsdtDisplay(lifetimeTotals.totalEarned)}{' '}
                      <span className="text-base font-black text-purple-200 sm:text-xl">USDT</span>
                    </div>
                  </div>
                </div>

                <div className="pf-glass mt-2 px-4 py-0.5">
                  {earningRows.map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-3 border-b border-white/5 py-1 text-xs last:border-b-0">
                      <span className="min-w-0 truncate font-semibold text-slate-300">{row.label}</span>
                      <span className={`shrink-0 font-black ${row.tone}`}>${formatUsdtDisplay(row.amount)}</span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-3 border-t border-dashed border-amber-400/25 py-1.5 text-xs">
                    <span className="flex min-w-0 items-center gap-2 font-semibold text-slate-400">
                      Blocked Differential
                      <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-amber-300">Blocked</span>
                    </span>
                    <span className="shrink-0 font-black text-amber-300">${formatUsdtDisplay(wallets?.blockedDifferential ?? '0')}</span>
                  </div>
                </div>

                <div className="pf-glass mt-2 flex items-center justify-between gap-3 px-3.5 py-1.5">
                  <div className="min-w-0">
                    <div className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-400">Withdrawal Amount</div>
                    <div className="text-[9px] font-semibold text-slate-500">Available to withdraw</div>
                  </div>
                  <div className="whitespace-nowrap text-base font-black text-emerald-300 sm:text-lg">${formatUsdtDisplay(totalEarningUsdt)}</div>
                </div>

                <Link href="/dashboard/wallets#wallet-withdraw" className="pf-action mt-auto w-full" style={{ minHeight: 56 }}>
                  <PfSvg size={22}>{PfIcons.withdrawOut}</PfSvg>
                  Withdraw Now
                </Link>
              </div>
            </div>
          </div>
        </section>

                {/* Daily ROI Spin — the only spin section on the dashboard */}
        <section
          id="daily-roi-spin"
          aria-label="Daily ROI Spin"
          className="wo-roi-panel rixos-glass rixos-enter rounded-3xl p-4 sm:p-5"
          style={{ animationDelay: '60ms' }}
        >
          <div className="flex items-center gap-4">
            <div className="wo-roi-wheel-wrap rixos-glow-pulse relative h-28 w-28 shrink-0 sm:h-32 sm:w-32" aria-hidden="true">
              <SpinWheelSvg
                rotation={wheelRotation}
                highlightedIndex={highlightedIndex}
                spinning={spinning}
                className="h-full w-full drop-shadow-[0_0_14px_rgba(168,85,247,0.5)]"
              />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-black tracking-tight text-white sm:text-xl">
                Daily ROI <span className="bg-gradient-to-r from-fuchsia-300 to-violet-400 bg-clip-text text-transparent">Spin</span>
              </h2>
              <div className="mt-1 flex items-center gap-1.5 text-sm font-black text-amber-300 sm:text-base">
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-fuchsia-300" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M4 20h16" /><path d="M7.5 16.5v-4M12 16.5v-8M16.5 16.5v-6" />
                </svg>
                0.40% – 0.70% ROI
              </div>
              {spinResult ? (
                <p className="mt-1 text-[11px] font-semibold text-emerald-300">
                  {spinResult.demoRepeat
                    ? 'Demo repeat · no new credit'
                    : `ROI Credited · $${formatUsdtTrimmed(spinResult.capResult.creditedUsdt)} USDT`}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-400">
                  {spinning ? 'Spinning…' : latestSpin ? `Last spin ${latestSpin.roiDate}` : 'Ready to spin'}
                </p>
              )}
              {!countdown.ready && !spinning && (
                <p className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-purple-200/90">
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" />
                  </svg>
                  Next spin in <span className="spin-count-text font-mono font-black text-white">{countdown.hh}:{countdown.mm}:{countdown.ss}</span>
                </p>
              )}
              <button
                type="button"
                disabled={spinning}
                onClick={handleSpinNow}
                aria-haspopup="dialog"
                className="mt-3 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-600 via-fuchsia-600 to-purple-600 px-5 py-2.5 text-xs font-black uppercase tracking-widest text-white shadow-[0_8px_24px_rgba(217,70,239,0.4)] transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
              >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true"><path d="M6 4.5v15l13-7.5-13-7.5z" /></svg>
                {spinning ? 'Spinning…' : 'Spin Now'}
              </button>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-white/10 bg-black/30 px-2 py-2 text-center">
              <div className="truncate text-[9px] font-bold uppercase tracking-wider text-slate-400">Today's Earning</div>
              <div className="mt-0.5 truncate text-sm font-black text-emerald-300">${formatUsdtDisplay(todayRoiEarningUsdt)}</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/30 px-2 py-2 text-center">
              <div className="truncate text-[9px] font-bold uppercase tracking-wider text-slate-400">Spins Today</div>
              <div className="mt-0.5 truncate text-sm font-black text-white">{spinsToday}</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/30 px-2 py-2 text-center">
              <div className="truncate text-[9px] font-bold uppercase tracking-wider text-slate-400">Last ROI</div>
              <div className="mt-0.5 truncate text-sm font-black text-fuchsia-300">{latestSpin ? `${formatRoiDisplay(latestSpin.roiPct)}%` : '—'}</div>
            </div>
          </div>
        </section>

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
                  <span className="block text-[10px] font-semibold leading-tight text-slate-300">Direct</span>
                  <span className="block truncate text-base font-black text-white sm:text-lg">{overview?.directs?.length ?? overview?.user.activeDirectCount ?? '—'}</span>
                </span>
              </Link>
              <Link href="/dashboard/team" className="wo-quick-tile flex items-center gap-2.5 rounded-2xl border border-cyan-400/35 bg-gradient-to-b from-cyan-500/20 to-sky-950/60 px-3 py-3 sm:px-4">
                <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 text-cyan-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="5" r="2.5" /><circle cx="5" cy="19" r="2.5" /><circle cx="19" cy="19" r="2.5" /><path d="M12 7.5v3M12 10.5 6.2 16.8M12 10.5l5.8 6.3" /></svg>
                <span className="min-w-0">
                  <span className="block text-[10px] font-semibold leading-tight text-slate-300">All Team</span>
                  <span className="block truncate text-base font-black text-white sm:text-lg">{teamSummary ? teamSummary.totalMembers : '—'}</span>
                </span>
              </Link>
              <Link href="/dashboard/team" className="wo-quick-tile flex items-center gap-2.5 rounded-2xl border border-amber-400/35 bg-gradient-to-b from-amber-500/20 to-yellow-950/60 px-3 py-3 sm:px-4">
                <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 text-amber-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5z" /><path d="m3 13 9 5 9-5" /></svg>
                <span className="min-w-0">
                  <span className="block text-[10px] font-semibold leading-tight text-slate-300">Team Business</span>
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
                { label: 'Differential Income', value: lifetimeTotals.differentialIncome, href: '/differential', tone: 'border-violet-400/35 from-violet-600/20 to-indigo-950/60', icon: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></> },
                { label: 'Excellence Award', value: lifetimeTotals.excellenceAward, tone: 'border-amber-400/35 from-amber-500/20 to-yellow-950/60', icon: <><circle cx="12" cy="14" r="5" /><path d="M8.5 9.5 6 3h4l2 3 2-3h4l-2.5 6.5M12 11.5l.8 1.6 1.8.3-1.3 1.2.3 1.8-1.6-.9-1.6.9.3-1.8-1.3-1.2 1.8-.3L12 11.5z" /></> },
                { label: 'Team Reward', value: lifetimeTotals.teamBusinessReward, tone: 'border-cyan-400/35 from-cyan-500/20 to-teal-950/60', icon: <><ellipse cx="8" cy="6" rx="6" ry="3" /><path d="M2 6v6c0 1.7 2.7 3 6 3s6-1.3 6-3V6M2 12v6c0 1.7 2.7 3 6 3s6-1.3 6-3v-6" /></> },
                { label: 'Champion Pool', value: lifetimeTotals.championPoolPayout, tone: 'border-indigo-400/35 from-indigo-600/20 to-blue-950/60', icon: <><path d="m12 3 9 5-9 5-9-5 9-5z" /><path d="m3 13 9 5 9-5" /></> },
              ].map((tile) => (
                <Link key={tile.label} href={('href' in tile && tile.href) || '/dashboard/income'} className={`wo-quick-tile flex items-center gap-2.5 rounded-2xl border bg-gradient-to-b to-transparent px-3 py-3 sm:px-4 ${tile.tone}`}>
                  <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 text-white/85" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{tile.icon}</svg>
                  <span className="min-w-0">
                    <span className="block text-[10px] font-semibold leading-tight text-slate-300">{tile.label}</span>
                    <span className="block truncate text-sm font-black text-white sm:text-base">{hideBalance ? '••••••' : `$${formatUsdtDisplay(tile.value)}`}</span>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Differential income workflow infographic */}
        {/* Generation income animated workflow infographic */}
        <section className="wo-diff-panel rixos-glass rixos-enter overflow-hidden rounded-3xl p-4 sm:p-5" aria-label="Generation level income">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-violet-300">GENERATION PLAN</div>
              <h2 className="mt-0.5 text-sm font-black text-white sm:text-base">Generation Level Income (L1–L21)</h2>
            </div>
            <Link href="/dashboard/team" className="shrink-0 text-xs font-semibold text-violet-300 hover:underline">
              View Tree →
            </Link>
          </div>

          <svg viewBox="0 0 640 150" className="mt-4 w-full" role="img" aria-label="Generation income flow diagram">
            <defs>
              <linearGradient id="genFlowGold" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#A855F7" />
                <stop offset="100%" stopColor="#C084FC" />
              </linearGradient>
              <marker id="genFlowArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0 0L8 4L0 8z" fill="#C084FC" />
              </marker>
            </defs>
            <path d="M150 62 L238 62" stroke="url(#genFlowGold)" strokeWidth="3" fill="none" markerEnd="url(#genFlowArrow)" className="flow-line" />
            <path d="M402 62 L490 62" stroke="url(#genFlowGold)" strokeWidth="3" fill="none" markerEnd="url(#genFlowArrow)" className="flow-line" />
            <g>
              <rect x="10" y="26" width="140" height="72" rx="16" fill="rgba(147,51,234,0.22)" stroke="#A855F7" strokeWidth="1.5" />
              <text x="80" y="52" textAnchor="middle" fontSize="12" fontWeight="800" fill="#C084FC">SPIN ROI</text>
              <text x="80" y="76" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">
                {latestSpin ? `${Number(latestSpin.roiPct).toFixed(2)}%` : '—'}
              </text>
            </g>
            <g>
              <rect x="240" y="26" width="162" height="72" rx="16" fill="rgba(168,85,247,0.22)" stroke="#c084fc" strokeWidth="1.5" />
              <text x="321" y="52" textAnchor="middle" fontSize="12" fontWeight="800" fill="#d8b4fe">UNLOCKED LEVELS</text>
              <text x="321" y="76" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">
                {(overview?.user.unlockedGenerationLevels ?? 0) > 0 ? `L1 – L${overview?.user.unlockedGenerationLevels}` : '—'}
              </text>
            </g>
            <g>
              <rect x="492" y="26" width="138" height="72" rx="16" fill="rgba(16,185,129,0.2)" stroke="#34d399" strokeWidth="1.5" />
              <text x="561" y="52" textAnchor="middle" fontSize="12" fontWeight="800" fill="#6ee7b7">CREDITED</text>
              <text x="561" y="76" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">${formatUsdtDisplay(lifetimeTotals.generationLevel)}</text>
            </g>
            <text x="320" y="132" textAnchor="middle" fontSize="11" fill="#c4b5fd">
              2 active directs unlock 2 more levels, up to L21.
            </text>
          </svg>

          <div className="mt-1 flex items-center justify-between text-xs">
            <span className="text-slate-300">Unlocked: <strong className="text-white">{overview?.user.unlockedGenerationLevels ?? 0} / 21</strong></span>
            <span className="font-bold text-violet-300">${formatUsdtDisplay(lifetimeTotals.generationLevel)}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-purple-950/70">
            <AnimatedBar pct={unlockedGenPct} className="bg-gradient-to-r from-violet-500 to-sky-400" />
          </div>
        </section>

                <section className="wo-diff-panel rixos-glass rixos-enter overflow-hidden rounded-3xl p-4 sm:p-5" aria-label="Differential income overview">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-300">DIFFERENTIAL &amp; SAME RANK</div>
              <h2 className="mt-0.5 text-sm font-black text-white sm:text-base">Differential &amp; Same Rank Extra (20%)</h2>
            </div>
            <Link href="/differential" className="shrink-0 text-xs font-semibold text-fuchsia-300 hover:underline">
              Details &rarr;
            </Link>
          </div>

          <svg viewBox="0 0 640 170" className="mt-4 w-full" role="img" aria-label="Differential income flow diagram">
            <defs>
              <linearGradient id="homeFlowGold" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#A855F7" />
                <stop offset="100%" stopColor="#C084FC" />
              </linearGradient>
              <marker id="homeFlowArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0 0L8 4L0 8z" fill="#C084FC" />
              </marker>
              <marker id="homeFlowArrowAmber" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0 0L8 4L0 8z" fill="#f59e0b" />
              </marker>
            </defs>
            <path d="M150 62 L238 62" stroke="url(#homeFlowGold)" strokeWidth="3" fill="none" markerEnd="url(#homeFlowArrow)" className="flow-line" />
            <path d="M402 62 L490 62" stroke="url(#homeFlowGold)" strokeWidth="3" fill="none" markerEnd="url(#homeFlowArrow)" className="flow-line" />
            <path d="M402 88 C 450 118, 470 118, 518 104" stroke="#f59e0b" strokeWidth="2.5" fill="none" markerEnd="url(#homeFlowArrowAmber)" className="flow-line" opacity="0.85" />
            <g>
              <rect x="10" y="26" width="140" height="72" rx="16" fill="rgba(147,51,234,0.22)" stroke="#A855F7" strokeWidth="1.5" />
              <text x="80" y="52" textAnchor="middle" fontSize="12" fontWeight="800" fill="#C084FC">DOWNLINE ROI</text>
              <text x="80" y="76" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">
                {diffFlow?.recentEvents[0]?.downlineRoiPct ? `${Number(diffFlow.recentEvents[0].downlineRoiPct).toFixed(2)}%` : '—'}
              </text>
            </g>
            <g>
              <rect x="240" y="26" width="162" height="72" rx="16" fill="rgba(168,85,247,0.22)" stroke="#c084fc" strokeWidth="1.5" />
              <text x="321" y="52" textAnchor="middle" fontSize="12" fontWeight="800" fill="#d8b4fe">DIFFERENTIAL RATE</text>
              <text x="321" y="76" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">
                {diffFlow?.recentEvents[0]?.appliedDifferentialPct ? `${Number(diffFlow.recentEvents[0].appliedDifferentialPct).toFixed(2)}%` : '—'}
              </text>
            </g>
            <g>
              <rect x="492" y="26" width="138" height="72" rx="16" fill="rgba(16,185,129,0.2)" stroke="#34d399" strokeWidth="1.5" />
              <text x="561" y="52" textAnchor="middle" fontSize="12" fontWeight="800" fill="#6ee7b7">CREDITED</text>
              <text x="561" y="76" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">${formatUsdtDisplay(diffFlow?.totalDifferentialIncomeUsdt ?? lifetimeTotals.differentialIncome)}</text>
            </g>
            <g>
              <rect x="462" y="112" width="168" height="46" rx="14" fill="rgba(245,158,11,0.16)" stroke="#f59e0b" strokeWidth="1.5" />
              <text x="546" y="132" textAnchor="middle" fontSize="11" fontWeight="800" fill="#fcd34d">BLOCKED (until qualified)</text>
              <text x="546" y="150" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">${formatUsdtDisplay(diffFlow?.blockedDifferentialUsdt ?? wallets?.blockedDifferential ?? '0')}</text>
            </g>
            <text x="320" y="162" textAnchor="middle" fontSize="11" fill="#c4b5fd">
              Gap vs downline slab is credited; the rest stays blocked.
            </text>
          </svg>

          <div className="mt-4 grid gap-4 sm:grid-cols-[168px_minmax(0,1fr)]">
            <div className="wo-diff-medallion flex flex-col items-center px-3 py-4 text-center">
              <DifferentialRankBadge rankId={overview?.user.differentialRankId ?? 0} />
              <div className="mt-2 max-w-full truncate text-sm font-black text-white">
                {overview?.user.rankName ?? 'Unranked'}
              </div>
              <span className="mt-1.5 rounded-full border border-purple-400/45 bg-purple-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-[#e9d5ff]">
                Rank {overview?.user.differentialRankId ?? 0} / 9
              </span>
            </div>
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
              <p className="text-[10px] text-slate-500">Monthly differential income</p>
            </div>
          </div>

          <Link
            href="/differential"
            className="mt-4 block rounded-2xl bg-gradient-to-r from-[#9333EA] to-[#A855F7] px-3 py-2.5 text-center text-xs font-black uppercase tracking-wider text-white shadow-[0_10px_28px_rgba(147,51,234,0.4)] transition hover:brightness-110 active:scale-[0.99]"
          >
            Open Differential Dashboard →
          </Link>
        </section>

        {/* Income over time + level business charts */}
        <section className="grid gap-4 sm:grid-cols-2" aria-label="Income charts">
          <div className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-black text-white">Income Over Time</h2>
              <span className="text-xs font-black text-emerald-300">${formatUsdtDisplay(lifetimeTotals.totalEarned)}</span>
            </div>
            {incomeTimeBars.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">No income recorded yet.</p>
            ) : (
              <div className="mt-4 flex h-28 items-end gap-2" aria-hidden="true">
                {incomeTimeBars.map((b, i) => (
                  <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                    <div
                      className="pf-bar w-full rounded-t-lg bg-gradient-to-t from-violet-700/70 to-fuchsia-500/90"
                      style={{ height: `${incomeTimeMax > 0 ? Math.max(6, (b.value / incomeTimeMax) * 100) : 4}%`, minHeight: '4px', animationDelay: `${i * 70}ms` }}
                      title={`$${formatUsdtDisplay(String(b.value))}`}
                    />
                    <span className="text-[9px] font-bold text-slate-500">{b.label}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-black text-white">Level Income by Level</h2>
              <span className="text-[10px] font-bold text-slate-400">L1 – L{levelBars.length}</span>
            </div>
            {levelBars.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">No level income yet.</p>
            ) : (
              <div className="mt-4 flex h-28 items-end gap-2" aria-hidden="true">
                {levelBars.map((b, bi) => (
                  <div key={b.label} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                    <div
                      className="pf-bar w-full rounded-t-lg bg-gradient-to-t from-sky-700/70 to-cyan-400/90"
                      style={{ height: `${levelMax > 0 ? Math.max(6, (b.value / levelMax) * 100) : 4}%`, minHeight: '4px', animationDelay: `${bi * 70}ms` }}
                      title={`$${formatUsdtDisplay(String(b.value))}`}
                    />
                    <span className="text-[9px] font-bold text-slate-500">{b.label}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Excellence Leadership Award (9 ranks) + Business Reward (15 levels) */}
        {/* Excellence Leadership Award — direct matching (separate section) */}
        <section className="rixos-glass rixos-enter overflow-hidden rounded-3xl p-4 sm:p-5" aria-label="Excellence leadership award" style={{ animationDelay: '490ms' }}>
          <div className="grid gap-4 sm:grid-cols-[1fr_1.25fr] sm:items-center">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-red-400">Direct Matching Business</div>
              <h2 className="mt-1 text-xl font-black leading-tight text-white sm:text-2xl">
                EXCELLENCE<br />
                <span className="bg-gradient-to-r from-red-500 to-rose-400 bg-clip-text text-transparent">LEADERSHIP</span> AWARD
              </h2>
              <div className="mt-3 flex items-center justify-center gap-3" aria-hidden="true">
                <svg viewBox="0 0 48 48" className="h-14 w-14 shrink-0">
                  <circle cx="24" cy="24" r="21" fill="rgba(245,158,11,0.12)" stroke="#f59e0b" strokeWidth="2" />
                  <circle cx="24" cy="18" r="6" fill="#e9d5ff" />
                  <path d="M10 38c3-6 8-9 14-9s11 3 14 9" fill="#e9d5ff" />
                </svg>
                <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 text-red-400" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 8h13M14 4l4 4-4 4" /><path d="M20 16H7m4 4-4-4 4-4" />
                </svg>
                <svg viewBox="0 0 48 48" className="h-14 w-14 shrink-0">
                  <circle cx="24" cy="24" r="21" fill="rgba(245,158,11,0.12)" stroke="#f59e0b" strokeWidth="2" />
                  <circle cx="24" cy="18" r="6" fill="#e9d5ff" />
                  <path d="M10 38c3-6 8-9 14-9s11 3 14 9" fill="#e9d5ff" />
                </svg>
              </div>
              <div className="mt-2 text-center text-[10px] font-black uppercase tracking-[0.25em] text-slate-300">Direct Matching</div>
              <div className="mt-3 flex items-center justify-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/10 px-3 py-1.5">
                <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-amber-300" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 12c-2-2.6-4-4.2-6.2-4.2a4.2 4.2 0 1 0 0 8.4C8 16.2 10 14.6 12 12Zm0 0c2-2.6 4-4.2 6.2-4.2a4.2 4.2 0 1 1 0 8.4C16 16.2 14 14.6 12 12Z" />
                </svg>
                <span className="text-[11px] font-black uppercase tracking-wider text-amber-200">Multiple Matching · Unlimited Rewards</span>
              </div>
              <div className="mt-3 text-center text-xs text-slate-400">
                Excellence earned: <strong className="text-amber-300">${formatUsdtDisplay(lifetimeTotals.excellenceAward)}</strong>
              </div>
            </div>

            <div>
              <div className="flex justify-end">
                <span className="rounded-full bg-gradient-to-r from-red-600 to-rose-500 px-4 py-1 text-[11px] font-black uppercase tracking-widest text-white shadow-[0_6px_18px_rgba(225,29,72,0.45)]">
                  24 Hours
                </span>
              </div>
              <div className="mt-3 divide-y divide-red-400/15 rounded-2xl border border-red-400/25 bg-black/40">
                {excellenceRows.map((row) => (
                  <div key={row.pair} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Direct Matching Business</div>
                      <div className="truncate text-base font-black text-white sm:text-lg">
                        ${formatUsdtDisplay(row.pair, 0)} <span className="text-slate-500">:</span> ${formatUsdtDisplay(row.pair, 0)}
                      </div>
                    </div>
                    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-red-400" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 12h15M14 6l6 6-6 6" />
                    </svg>
                    <div className="shrink-0 text-right">
                      <div className="text-lg font-black text-amber-300 sm:text-xl">${formatUsdtDisplay(row.reward, 0)}</div>
                      <span className="rounded bg-red-600 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-widest text-white">Reward</span>
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-2.5 text-[11px] leading-relaxed text-slate-400">
                <strong className="text-red-300">Note:</strong> Multiple matchings in the same package allowed.
              </p>
            </div>
          </div>
        </section>

        {/* Business Reward Income — 15 rewards, team ratio 40:60 (separate section) */}
        <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" aria-label="Business reward income" style={{ animationDelay: '520ms' }}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-300">RIXOS ECOSYSTEM REWARDS</div>
              <h2 className="mt-0.5 text-sm font-black text-white sm:text-base">Business Reward Income</h2>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-amber-200">
                Team Ratio 40:60
              </span>
              <Link href="/dashboard/team-rewards" className="text-[11px] font-bold text-fuchsia-300 hover:underline">
                Open →
              </Link>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded-full border border-fuchsia-400/40 bg-fuchsia-500/15 px-2.5 py-1 font-black text-fuchsia-200">
              Power Leg {rewardPowerPct.toFixed(1)}% actual
            </span>
            <span className="rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 font-black text-sky-200">
              Weaker Leg {(100 - rewardPowerPct).toFixed(1)}% actual
            </span>
            <span className="ml-auto rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 font-black text-emerald-300">
              {rewardAchieved} of 15 achieved
            </span>
          </div>
          <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-purple-950/80" role="img" aria-label="Power leg and weaker leg BV share">
            <div className="bg-gradient-to-r from-fuchsia-500 to-purple-500" style={{ width: `${rewardPowerPct}%` }} />
            <div className="bg-gradient-to-r from-sky-500 to-cyan-400" style={{ width: `${100 - rewardPowerPct}%` }} />
          </div>

          {rewardSlabs.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">Reward data unavailable.</p>
          ) : (
            <div className="mt-4 overflow-hidden rounded-2xl border border-red-400/20">
              <div className="grid grid-cols-[1.05fr_1fr_1.1fr_1fr_0.8fr] gap-1 bg-red-950/50 px-2.5 py-2 text-center text-[8.5px] font-black uppercase tracking-wide text-red-200">
                <span>Reward</span>
                <span>Power Leg BV (40%)</span>
                <span>Weaker Leg BV (60%)</span>
                <span>Total BV</span>
                <span className="text-amber-300">Bonus</span>
              </div>
              <div className="divide-y divide-white/5 bg-black/40">
                {rewardSlabs.map((s) => {
                  const done = s.claimCount > 0;
                  const eligible = !done && s.eligibleNow;
                  const powerReq = s.requiredPowerBv ?? '0';
                  const otherReq = s.requiredOtherBv ?? '0';
                  const totalBv = (Number(powerReq) || 0) + (Number(otherReq) || 0);
                  return (
                    <div key={s.slabIndex} className="grid grid-cols-[1.05fr_1fr_1.1fr_1fr_0.8fr] items-center gap-1 px-2.5 py-2 text-center">
                      <span className="flex items-center justify-start gap-1.5 text-[10px] font-black text-white">
                        {done ? (
                          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-emerald-300" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m8.2 12.4 2.6 2.6 5-5.4" /></svg>
                        ) : eligible ? (
                          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-amber-300" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3h12l1 5H5L6 3z" /><path d="M5 8a2.5 2.5 0 1 0 0 5M19 8a2.5 2.5 0 1 1 0 5" /><path d="M8 21h8M12 8v13" /></svg>
                        ) : (
                          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                        )}
                        <span className="whitespace-nowrap">REWARD {String(s.slabIndex).padStart(2, '0')}</span>
                      </span>
                      <span className="whitespace-nowrap text-[10px] font-bold text-slate-200">${formatUsdtDisplay(powerReq, 0)}</span>
                      <span className="whitespace-nowrap text-[10px] font-bold text-slate-200">${formatUsdtDisplay(otherReq, 0)}</span>
                      <span className="whitespace-nowrap text-[10px] font-bold text-slate-300">${formatUsdtDisplay(String(totalBv), 0)}</span>
                      <span className={`whitespace-nowrap text-[11px] font-black ${done ? 'text-emerald-300' : 'text-amber-300'}`}>${formatUsdtDisplay(String(s.rewardUsdt), 0)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
            <strong className="text-amber-300">Note:</strong> Team Ratio 40:60 (Power Leg 40% / Weaker Leg 60%). Additional 5% commission after company turnover.
          </p>
        </section>

        {/* Champion Pool winner infographic */}
        <section className="pool-winner rixos-enter rounded-3xl p-4 sm:p-5" aria-label="Champion pool winner" style={{ animationDelay: '540ms' }}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-300/40 bg-amber-500/15">
                <TrophySvg className="h-7 w-7" />
              </span>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#C2A4F4]">Champion Pool · 100-Day Pool</div>
                <h2 className="pool-title mt-0.5 text-lg font-black text-[#F0E8FF] sm:text-xl">Pool Winner</h2>
              </div>
            </div>
            <span className="shrink-0 rounded-full border border-[#C2A4F4]/40 bg-white/5 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[#F0E8FF]">
              {poolData?.activeCycle ? `Cycle #${poolData.activeCycle.cycleNumber}` : 'No Active Cycle'}
            </span>
          </div>

          <div className="mt-4 flex items-stretch gap-1.5 sm:gap-2" aria-hidden="true">
            <div className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-white/5 px-3 py-3 text-center backdrop-blur-md">
              <div className="text-[8px] font-black uppercase tracking-wide text-[#C2A4F4]">5% Pool Share</div>
              <div className="mt-1 truncate text-base font-black text-white sm:text-lg">${formatUsdtDisplay(poolData?.activeCycle?.totalPoolCollectionUsdt ?? '0')}</div>
              <div className="text-[8px] font-bold text-slate-400">COLLECTED</div>
            </div>
            <svg viewBox="0 0 48 20" className="h-4 w-8 shrink-0 self-center sm:w-10">
              <path d="M2 10 H38" stroke="url(#homePoolArrowGrad)" strokeWidth="3" strokeLinecap="round" className="flow-line" fill="none" />
              <path d="M36 3 L46 10 L36 17 Z" fill="#f59e0b" />
              <defs>
                <linearGradient id="homePoolArrowGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#8B4AE3" />
                  <stop offset="100%" stopColor="#f59e0b" />
                </linearGradient>
              </defs>
            </svg>
            <div className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-white/5 px-3 py-3 text-center backdrop-blur-md">
              <div className="text-[8px] font-black uppercase tracking-wide text-[#C2A4F4]">Day 100</div>
              <div className="mt-1 truncate text-base font-black text-white sm:text-lg">
                {poolData?.activeCycle ? `${poolData.activeCycle.remainingDaysCountdown}d` : '100d'}
              </div>
              <div className="text-[8px] font-bold text-slate-400">REMAINING</div>
            </div>
            <svg viewBox="0 0 48 20" className="h-4 w-8 shrink-0 self-center sm:w-10">
              <path d="M2 10 H38" stroke="url(#homePoolArrowGrad)" strokeWidth="3" strokeLinecap="round" className="flow-line" fill="none" />
              <path d="M36 3 L46 10 L36 17 Z" fill="#f59e0b" />
            </svg>
            <div className="min-w-0 flex-1 rounded-2xl border border-amber-300/35 bg-amber-500/10 px-3 py-3 text-center backdrop-blur-md">
              <div className="text-[8px] font-black uppercase tracking-wide text-amber-200">Winner Gets</div>
              <div className="mt-1 truncate text-base font-black text-amber-100 sm:text-lg">100%</div>
              <div className="text-[8px] font-bold text-slate-400">OF THE POOL</div>
            </div>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between text-[10px] font-bold text-[#C2A4F4]">
              <span>{poolData?.activeCycle?.startedAt ? new Date(poolData.activeCycle.startedAt).toLocaleDateString() : '—'}</span>
              <span>Ends {poolData?.activeCycle?.endsAt ? new Date(poolData.activeCycle.endsAt).toLocaleDateString() : '—'}</span>
            </div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-black/50">
              <AnimatedBar pct={poolElapsedPct} className="bg-gradient-to-r from-[#8B4AE3] via-[#C2A4F4] to-amber-400" />
            </div>
          </div>

          {(poolData?.winnerDetails || poolData?.currentHighestRankHolder) && (
            <div className={`mt-4 rounded-2xl border px-4 py-3 backdrop-blur-md ${poolData?.winnerDetails ? 'border-amber-300/50 bg-amber-500/10' : 'border-white/12 bg-white/5'}`}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className={`text-[9px] font-black uppercase tracking-widest ${poolData?.winnerDetails ? 'text-amber-200' : 'text-[#C2A4F4]'}`}>
                    {poolData?.winnerDetails ? 'Day-100 Winner' : 'Leading Now — Highest Active Rank'}
                  </div>
                  <div className="mt-0.5 truncate text-sm font-black text-white">
                    {maskEmail((poolData?.winnerDetails ?? poolData?.currentHighestRankHolder)?.email ?? '')}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-xs font-black text-white">{(poolData?.winnerDetails ?? poolData?.currentHighestRankHolder)?.rankName ?? ''}</div>
                  <div className="text-[10px] font-bold text-slate-300">
                    Rank {(poolData?.winnerDetails ?? poolData?.currentHighestRankHolder)?.differentialRankId ?? 0}
                    {!poolData?.winnerDetails && poolData?.currentHighestRankHolder ? ` · $${formatUsdtDisplay(poolData.currentHighestRankHolder.cumulativeLegBusinessUsdt)}` : ''}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-2xl border border-white/10 bg-black/35 px-3 py-2.5 backdrop-blur-md">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Pool Collected</div>
              <div className="mt-0.5 truncate font-black text-white">${formatUsdtDisplay(poolData?.activeCycle?.totalPoolCollectionUsdt ?? '0')}</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/35 px-3 py-2.5 backdrop-blur-md">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Days Left</div>
              <div className="mt-0.5 truncate font-black text-white">{poolData?.activeCycle ? `${poolData.activeCycle.remainingDaysCountdown}d` : '—'}</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/35 px-3 py-2.5 backdrop-blur-md">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Your Payout</div>
              <div className="mt-0.5 truncate font-black text-amber-300">${formatUsdtDisplay(lifetimeTotals.championPoolPayout)}</div>
            </div>
          </div>

          {poolRecentWinners.length > 0 && (
            <div className="mt-3 divide-y divide-white/8 rounded-2xl border border-white/10 bg-black/30 px-3.5 backdrop-blur-md">
              {poolRecentWinners.map((w) => (
                <div key={w.cycleNumber} className="flex items-center justify-between gap-2 py-2 text-[11px]">
                  <span className="truncate font-bold text-white">
                    Cycle #{w.cycleNumber} · {maskEmail(w.winner?.email ?? '')}
                  </span>
                  <span className="shrink-0 font-black text-amber-300">${formatUsdtDisplay(w.winner?.amountUsdt ?? '0')}</span>
                </div>
              ))}
            </div>
          )}

          <Link
            href="/champion-pool"
            className="mt-4 block rounded-2xl border border-[#C2A4F4]/40 bg-white/5 px-3 py-2.5 text-center text-[11px] font-black uppercase tracking-widest text-[#F0E8FF] backdrop-blur-md transition hover:bg-white/10 active:scale-[0.99]"
          >
            Open Champion Pool →
          </Link>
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

        {/* Transaction history (latest income entries) */}
        <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" aria-label="Transaction history">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-black text-white sm:text-base">Transaction History</h2>
            <Link href="/dashboard/income" className="shrink-0 text-[11px] font-bold text-fuchsia-300 hover:underline">
              View All →
            </Link>
          </div>
          {recentTxRows.length === 0 ? (
            <p className="mt-3 rounded-xl border border-white/10 bg-black/40 px-4 py-6 text-center text-xs text-slate-500">No transactions yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-purple-400/15">
              {recentTxRows.map((tx) => {
                const status =
                  tx.entryStatus === 'CREDITED'
                    ? { label: 'Credited', cls: 'bg-emerald-500/15 text-emerald-300' }
                    : tx.entryStatus === 'BLOCKED'
                      ? { label: 'Blocked', cls: 'bg-amber-500/15 text-amber-300' }
                      : tx.entryStatus === 'REVERSED'
                        ? { label: 'Reversed', cls: 'bg-rose-500/15 text-rose-300' }
                        : { label: tx.entryStatus, cls: 'bg-slate-500/15 text-slate-300' };
                return (
                  <li key={tx.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <span className="min-w-0">
                      <span className="block truncate font-bold capitalize text-white">{tx.label}{tx.levelLabel ? ` · ${tx.levelLabel}` : ''}</span>
                      <span className="block text-[10px] text-slate-500">{new Date(tx.transactionDate).toLocaleString()}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <strong className="text-white">${formatUsdtDisplay(tx.incomeAmount)}</strong>
                      <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${status.cls}`}>{status.label}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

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
                {spinResult.demoRepeat ? (
                  <p className="mt-1 text-xs text-purple-200">Demo repeat spin — no new credit for today.</p>
                ) : (
                  <p className="mt-1 text-xs text-emerald-200">
                    ROI Credited:{' '}
                    <strong>${formatUsdtTrimmed(spinResult.capResult.creditedUsdt)} USDT</strong>
                  </p>
                )}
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
