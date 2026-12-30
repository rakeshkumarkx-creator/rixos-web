'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import MemberHumanIcon from '@/components/MemberHumanIcon';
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
    gender?: string | null;
    profilePhotoUrl?: string | null;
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
  directs?: Array<{ id: string; username: string; referralCode: string; gender?: string | null; profilePhotoUrl?: string | null; combinedInvestmentUsdt?: string; isActive?: boolean; placementSide?: 'LEFT' | 'RIGHT' | null; createdAt?: string }>;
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
    nextSpinAt?: string;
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
  plus: (<><path d="M12 5v14" /><path d="M5 12h14" /></>),
  users: (<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>),
  trophy: (<><path d="M8 21h8" /><path d="M12 17v4" /><path d="M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M7 6H4a2 2 0 0 0 0 4h3M17 6h3a2 2 0 0 1 2 4h-3" /></>),
  more: (<><rect x="4" y="4" width="6.5" height="6.5" rx="1.8" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8" /></>),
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
  const [showWelcome, setShowWelcome] = useState(false);
  const [welcomeLeaving, setWelcomeLeaving] = useState(false);

  // Post-login welcome slide: shown once per browser session, right after
  // login, before the dashboard content is used.
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem('rixos-welcome-seen') !== '1') setShowWelcome(true);
    } catch {
      setShowWelcome(true);
    }
  }, []);

  const dismissWelcome = () => {
    if (welcomeLeaving) return;
    // Slide the welcome screen away (left) so entering the dashboard
    // feels like moving to the next slide.
    setWelcomeLeaving(true);
    window.setTimeout(() => {
      try {
        window.sessionStorage.setItem('rixos-welcome-seen', '1');
      } catch {
        /* session storage unavailable */
      }
      setShowWelcome(false);
      setWelcomeLeaving(false);
    }, 620);
  };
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
    generationRatesPct?: number[];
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

  const [excellencePlans, setExcellencePlans] = useState<Array<{ name?: string; amountUsdt: string; excellenceAward?: string }>>([]);
  const [excellencePairs, setExcellencePairs] = useState<Array<{ id: string; packageAmountUsdt: string }>>([]);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Array<{ name?: string; amountUsdt: string; excellenceAward?: string }>>('/packages/plans')
      .then((v) => { if (!cancelled) setExcellencePlans(Array.isArray(v) ? v : []); })
      .catch(() => { if (!cancelled) setExcellencePlans([]); });
    apiFetch<Array<{ id: string; packageAmountUsdt: string }>>('/excellence/pairs?take=200')
      .then((v) => { if (!cancelled) setExcellencePairs(Array.isArray(v) ? v : []); })
      .catch(() => { if (!cancelled) setExcellencePairs([]); });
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
  const [announcementPopupOpen, setAnnouncementPopupOpen] = useState(false);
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
    // Load each section independently so one slow endpoint does not block
    // the whole dashboard; loading ends once the spin card's critical trio
    // (overview, packages, spin history) has settled.
    const overviewP = apiFetch<MemberOverviewResponse>('/members/overview');
    const packagesP = apiFetch<MemberPackagesResponse>('/packages/me');
    const spinsP = apiFetch<SpinCycleItem[]>('/daily-spin/history');
    overviewP.then(setOverview).catch((err) => {
      setLoadError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
    });
    packagesP.then(setPackagesData).catch(() => undefined);
    spinsP.then((v) => setSpinHistory(Array.isArray(v) ? v : [])).catch(() => undefined);
    apiFetch<WalletSummaryResponse>('/wallets/me').then(setWallets).catch(() => undefined);
    apiFetch<IncomeSummaryRow[]>('/income-reports/summary?period=monthly')
      .then((v) => setIncomeRows(Array.isArray(v) ? v : [])).catch(() => undefined);
    apiFetch<TeamRewardStatusResponse>('/team-business-reward/status').then(setTeamBv).catch(() => undefined);
    apiFetch<CasinoStatusResponse>('/casino/status').then(setCasinoStatus).catch(() => undefined);
    await Promise.allSettled([overviewP, packagesP, spinsP]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  // Show the announcement popup on every login (once per dashboard mount)
  // whenever the admin has set an announcement text and/or promo image.
  const announcementShownRef = useRef(false);

  useEffect(() => {
    if (!overview || announcementShownRef.current) return;
    const text = overview.announcementBanner?.trim() ?? '';
    const image = overview.promoBannerImageUrl?.trim() ?? '';
    if (!text && !image) return;
    announcementShownRef.current = true;
    setAnnouncementPopupOpen(true);
  }, [overview]);

  const dismissAnnouncementPopup = useCallback(() => {
    setAnnouncementPopupOpen(false);
  }, []);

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
  const todayKeyUtc = new Date(nowMs).toISOString().slice(0, 10);
  const isDemoSpinAccount =
    overview?.user.username === 'demo-member' ||
    (overview?.user.username ?? '').toLowerCase().startsWith('demo-');
  const hasSpunToday =
    spinHistory.some(
      (s) =>
        (s.roiDate || '').slice(0, 10) === todayKeyUtc ||
        (s.spunAt || '').slice(0, 10) === todayKeyUtc,
    ) ||
    (!!spinResult && (spinResult.spinCycle.roiDate || '').slice(0, 10) === todayKeyUtc);
  // Package nextSpinAt is set at activation and never advanced on spin, so the
  // earliest ACTIVE package time stays in the past after first eligibility.
  // After today's spin the next spin opens at the next UTC midnight (one
  // credit per UTC date); before any spin today, an already-due package means
  // "ready", otherwise count down to the earliest future package time.
  const nextSpinTargetIso = ((): string | null => {
    if (hasSpunToday) {
      const now = new Date(nowMs);
      return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
    }
    const activeTimes = (packagesData?.packages ?? [])
      .filter((pkg) => pkg.status === 'ACTIVE')
      .map((pkg) => (pkg.nextSpinAt ? new Date(pkg.nextSpinAt).getTime() : NaN))
      .filter((time) => Number.isFinite(time));
    const hasDuePackage =
      (packagesData?.packages ?? []).some(
        (pkg) => pkg.status === 'ACTIVE' && (!pkg.nextSpinAt || new Date(pkg.nextSpinAt).getTime() <= nowMs),
      ) || activeTimes.some((time) => time <= nowMs);
    if (hasDuePackage) return null;
    const futureTimes = activeTimes.filter((time) => time > nowMs);
    if (futureTimes.length > 0) return new Date(Math.min(...futureTimes)).toISOString();
    // No package times loaded yet: fall back to today's latest spin, if any.
    if (latestSpin?.nextSpinAt && new Date(latestSpin.nextSpinAt).getTime() > nowMs) {
      return latestSpin.nextSpinAt;
    }
    return null;
  })();
  const countdown = formatCountdown(nextSpinTargetIso, nowMs);
  const spinResultCountdown = spinResult
    ? !countdown.ready
      ? countdown
      : formatCountdown(spinResult.spinCycle.nextSpinAt, nowMs)
    : countdown;
  const isSpinWaiting = !isDemoSpinAccount && !countdown.ready;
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
    if (spinning || isSpinWaiting || loading) return;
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
  // Main Wallet face shows ONLY the main balance; earning wallets live on
  // the flipped Earning face (shown there as the withdrawable amount).
  const mainWalletUsdt = wallets?.mainUsdtBalance ?? '0';
  const totalWithdrawnDisplay = completedWithdrawn ?? wallets?.totalWithdrawn ?? '0';
  const totalEarningWithdrawnDisplay = wallets?.earningWithdrawn ?? completedWithdrawn ?? wallets?.totalWithdrawn ?? '0';
  const totalEarningUsdt = sumUsdt4([
    wallets?.personalRoiWallet ?? '0',
    wallets?.directLevelWallet ?? '0',
    wallets?.differentialWallet ?? '0',
    wallets?.sameRankExtraWallet ?? '0',
    wallets?.rewardPoolWallet ?? '0',
  ]);
  // Total Portfolio = true net worth: Main balance + Active Package +
  // all earning wallet balances (the Main/Earning tiles show these split).
  const totalPortfolioUsdt = sumUsdt4([mainWalletUsdt, activePackageUsdt, totalEarningUsdt]);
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

  const excellenceTiers = useMemo(() => {
    const sorted = [...excellencePlans].sort((a, b) => Number(a.amountUsdt) - Number(b.amountUsdt));
    const pairsByAmount = new Map<string, number>();
    for (const pr of excellencePairs) {
      const key = String(Number(pr.packageAmountUsdt));
      pairsByAmount.set(key, (pairsByAmount.get(key) ?? 0) + 1);
    }
    return sorted.map((pl, index) => ({
      index,
      name: pl.name ?? `Level ${index + 1}`,
      pairAmount: String(pl.amountUsdt),
      reward: String(pl.excellenceAward ?? '0'),
      pairsMatched: pairsByAmount.get(String(Number(pl.amountUsdt))) ?? 0,
    }));
  }, [excellencePlans, excellencePairs]);
  const excellenceHighestAchievedIdx = excellenceTiers.reduce(
    (acc, tier) => (tier.pairsMatched > 0 ? tier.index : acc),
    -1,
  );
  const excellenceCurrentIdx = excellenceTiers.length > 0 ? Math.max(0, excellenceHighestAchievedIdx) : 0;
  const excellenceNextTier = excellenceTiers[excellenceCurrentIdx + 1] ?? null;
  const excellenceAchievedCount = excellenceTiers.filter((tier) => tier.pairsMatched > 0).length;
  const excellenceProgressPct = excellenceTiers.length > 0 ? Math.round((excellenceAchievedCount / excellenceTiers.length) * 100) : 0;
  const generationByLevel = useMemo(() => {
    const grouped = new Map<number, string[]>();
    for (const tx of incomeTxs) {
      if (tx.incomeType === 'GENERATION_LEVEL' && tx.entryStatus === 'CREDITED' && tx.levelNumber) {
        const arr = grouped.get(tx.levelNumber) ?? [];
        arr.push(tx.incomeAmount);
        grouped.set(tx.levelNumber, arr);
      }
    }
    const map = new Map<number, string>();
    for (const [lvl, amounts] of grouped) map.set(lvl, sumUsdt4(amounts));
    return map;
  }, [incomeTxs]);
  const genUnlockedLevels = overview?.user.unlockedGenerationLevels ?? 0;
  const genActiveDirects = overview?.user.activeDirectCount ?? overview?.directs?.length ?? 0;
  const genNextLevel = genUnlockedLevels < 21 ? genUnlockedLevels + 1 : null;
  const genDirectsNeededForNext = genNextLevel ? Math.max(0, Math.ceil(genNextLevel / 2) - genActiveDirects) : 0;
  const rewardSlabs = teamBv?.slabs ?? [];
  const rewardAchieved = rewardSlabs.filter((s) => s.claimCount > 0).length;
  const rewardPowerNum = Number(teamBv?.powerLegBv ?? 0) || 0;
  const rewardOtherNum = Number(teamBv?.otherLegsBv ?? 0) || 0;
  const rewardPowerPct = rewardPowerNum + rewardOtherNum > 0
    ? (rewardPowerNum / (rewardPowerNum + rewardOtherNum)) * 100
    : 0;
  const nextRewardSlab = [...rewardSlabs].sort((a, b) => a.slabIndex - b.slabIndex).find((s) => s.claimCount === 0) ?? null;
  const nextRewardPowerPct = nextRewardSlab?.requiredPowerBv && Number(nextRewardSlab.requiredPowerBv) > 0
    ? Math.min(100, (rewardPowerNum / Number(nextRewardSlab.requiredPowerBv)) * 100)
    : 0;
  const nextRewardOtherActual = Number(teamBv?.otherLegsBv ?? 0) || 0;
  const nextRewardOtherPct = nextRewardSlab?.requiredOtherBv && Number(nextRewardSlab.requiredOtherBv) > 0
    ? Math.min(100, (nextRewardOtherActual / Number(nextRewardSlab.requiredOtherBv)) * 100)
    : 0;
  const nextRewardProgressPct = Math.round(Math.min(nextRewardPowerPct, nextRewardOtherPct));
  const earningRows = [
    { label: 'Personal ROI', amount: lifetimeTotals.personalRoi, tone: 'text-emerald-300', href: '/dashboard/income/roi' },
    { label: 'Direct Referral', amount: lifetimeTotals.directReferral, tone: 'text-sky-300', href: '/dashboard/income/direct' },
    { label: 'Generation Level', amount: lifetimeTotals.generationLevel, tone: 'text-cyan-300', href: '/dashboard/income/level' },
    { label: 'Excellence Award', amount: lifetimeTotals.excellenceAward, tone: 'text-violet-300', href: '/dashboard/income/excellence' },
    { label: 'Differential Income', amount: lifetimeTotals.differentialIncome, tone: 'text-violet-300', href: '/dashboard/income/differential' },
    { label: 'Same Rank Extra', amount: lifetimeTotals.sameRankExtra, tone: 'text-violet-300', href: '/dashboard/income/same-rank' },
    { label: 'Team Business Reward', amount: lifetimeTotals.teamBusinessReward, tone: 'text-violet-300', href: '/dashboard/income/team-reward' },
    { label: 'Champion Pool', amount: lifetimeTotals.championPoolPayout, tone: 'text-pink-300', href: '/dashboard/income/champion-pool' },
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
      {showWelcome && (
        <div className={`fixed inset-0 z-[80] flex flex-col overflow-hidden bg-[#07030d] px-6 py-6 transition-transform duration-700 ease-[cubic-bezier(0.22,0.8,0.26,1)] ${welcomeLeaving ? '-translate-x-full' : 'translate-x-0'}`} role="dialog" aria-modal="true" aria-label="Welcome to RIXOS Global">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/portal/assets/welcome-sparkle.jpg"
              alt=""
              className="welcome-bg-img h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/10 to-black/75" />
          </div>

                    <div className="welcome-rise relative z-10 text-sm font-black tracking-[0.22em] text-white" style={{ animationDelay: '0ms' }}>
            RIXOS <span className="text-violet-300">GLOBAL</span>
          </div>

          <div className="relative z-10 flex flex-1 flex-col justify-end pb-4">
            <h1 className="max-w-md text-[clamp(2.7rem,11vw,4.3rem)] font-black leading-[0.98] tracking-[-0.02em] text-white [text-shadow:0_4px_30px_rgba(0,0,0,0.45)]">
              <span className="welcome-rise block" style={{ animationDelay: '120ms' }}>Make Your</span>
              <span className="welcome-rise block" style={{ animationDelay: '240ms' }}>
                <span className="font-serif font-medium italic tracking-normal text-violet-200">Finances</span>{' '}
                <span className="text-violet-300">Move</span>
              </span>
            </h1>
            <p className="welcome-rise mt-5 max-w-xs text-[15px] leading-relaxed text-white/75" style={{ animationDelay: '360ms' }}>
              Join the fastest and cheapest transaction ever
            </p>
            <div className="welcome-rise mt-7 flex items-center gap-1.5" style={{ animationDelay: '460ms' }} aria-hidden="true">
              <span className="h-1.5 w-7 rounded-full bg-white" />
              <span className="h-1.5 w-1.5 rounded-full bg-white/35" />
              <span className="h-1.5 w-1.5 rounded-full bg-white/35" />
            </div>
            <div className="welcome-rise" style={{ animationDelay: '560ms' }}>
              <button
                type="button"
                onClick={dismissWelcome}
                className="mt-6 inline-flex w-fit items-center gap-2 rounded-full bg-white px-7 py-3.5 text-sm font-black text-[#17102c] shadow-[0_14px_36px_rgba(0,0,0,0.45)] transition hover:bg-violet-100 active:scale-[0.98]"
              >
                Get started
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7" /><path d="M8 7h9v9" /></svg>
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="home-classic space-y-3">
        {loadError && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {loadError}
          </div>
        )}

        {/* Ecosystem services ticker — moving strip */}
        <div className="wo-marquee rounded-full border border-white/10 bg-black/40 py-2" aria-label="RIXOS ecosystem services">
          <div className="wo-marquee-track">
            {[
                  { label: 'RIXOS Token', img: '/portal/assets/icon-coins.png' },
                  { label: 'Blockchain (EVM)', img: '/portal/assets/icon-blockchain.png' },
                  { label: 'Gaming Network', img: '/portal/assets/icon-game-controller.png' },
                  { label: 'Esports', img: '/portal/assets/icon-trophy.png' },
                  { label: 'Metaverse', img: '/portal/assets/icon-virtual-reality.png' },
                  { label: 'AI Studio', img: '/portal/assets/icon-artificial-intelligence.png' },
                  { label: 'NFT Marketplace', img: '/portal/assets/icon-nft.png' },
                  { label: 'Academy', img: '/portal/assets/icon-graduation-cap.png' },
                  { label: 'Marketplace', img: '/portal/assets/icon-shopping-cart.png' },
                  { label: 'Hotel Management', img: '/portal/assets/icon-city.png' }
                ].concat([
                  { label: 'RIXOS Token', img: '/portal/assets/icon-coins.png' },
                  { label: 'Blockchain (EVM)', img: '/portal/assets/icon-blockchain.png' },
                  { label: 'Gaming Network', img: '/portal/assets/icon-game-controller.png' },
                  { label: 'Esports', img: '/portal/assets/icon-trophy.png' },
                  { label: 'Metaverse', img: '/portal/assets/icon-virtual-reality.png' },
                  { label: 'AI Studio', img: '/portal/assets/icon-artificial-intelligence.png' },
                  { label: 'NFT Marketplace', img: '/portal/assets/icon-nft.png' },
                  { label: 'Academy', img: '/portal/assets/icon-graduation-cap.png' },
                  { label: 'Marketplace', img: '/portal/assets/icon-shopping-cart.png' },
                  { label: 'Hotel Management', img: '/portal/assets/icon-city.png' }
                ]).map((s, i) => (
              <span key={i} className="flex items-center gap-2 px-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.img} alt="" className="h-6 w-6 shrink-0 object-contain" />
                <span className="whitespace-nowrap text-[10px] font-black uppercase tracking-wider text-slate-200">{s.label}</span>
                <span className="ml-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400/80" aria-hidden="true" />
              </span>
            ))}
          </div>
        </div>

        {/* Casino banner — top of the portfolio home. The announcement image
            (promoBannerImageUrl setting) is popup-only and must never replace
            this slot; popup closes after dismiss and this banner remains. */}
        {/* 2. Casino Banner (Member Space Only) — top of dashboard */}
        <Link
          href="/dashboard/game-zone"
          aria-label="Open Game Zone"
          className="wo-casino-banner relative block w-full overflow-hidden rounded-2xl border border-violet-400/40 shadow-lg shadow-purple-900/40"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/portal/assets/casino/rixos-casino-banner.webp"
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
            <span className="h-7 w-1.5 rounded-full bg-gradient-to-b from-violet-400 to-violet-600 shadow-[0_0_12px_rgba(217,70,246,0.8)]" aria-hidden="true" />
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
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-violet-500/20 ring-1 ring-violet-300/30 sm:h-14 sm:w-14" aria-hidden="true">
                      <MemberHumanIcon gender={overview?.user.gender} photoUrl={overview?.user.profilePhotoUrl} className="h-10 w-10 sm:h-11 sm:w-11" />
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

                                <div className="pf-glass mt-2.5 flex items-stretch p-3 sm:p-3.5">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className="pf-icon pf-icon--violet"><PfSvg>{PfIcons.package}</PfSvg></span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold leading-tight text-slate-300">Active Package</div>
                      <div className="whitespace-nowrap text-[15px] font-black text-white sm:text-lg">${formatUsdtDisplay(activePackageUsdt)}</div>
                    </div>
                  </div>
                  <div className="mx-2.5 w-px shrink-0 bg-white/10" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => setWalletSide('earning')}
                    aria-label="View earning wallet"
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left transition active:scale-[0.98]"
                  >
                    <span className="pf-icon pf-icon--violet"><PfSvg>{PfIcons.roi}</PfSvg></span>
                    <span className="min-w-0">
                      <span className="block text-[11px] font-semibold leading-tight text-slate-300">Earning Wallet</span>
                      <span className="block whitespace-nowrap text-[15px] font-black text-white sm:text-lg">${formatUsdtDisplay(totalEarningUsdt)}</span>
                    </span>
                  </button>
                </div>

                <div className="mb-3.5 mt-2.5 grid grid-cols-2 gap-2.5 sm:gap-3">
                  <div className="pf-glass flex items-center gap-2.5 p-3 sm:p-3.5">
                    <span className="pf-icon pf-icon--cyan !bg-transparent !shadow-none">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/portal/assets/token-usdt.png" alt="USDT" className="h-9 w-9 rounded-full object-contain" /></span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold leading-tight text-slate-300">Main Wallet Balance</div>
                      <div className="whitespace-nowrap text-[15px] font-black text-white sm:text-lg">${formatUsdtDisplay(mainWalletUsdt)}</div>
                    </div>
                  </div>
                  <div className="pf-glass flex items-center gap-2.5 p-3 sm:p-3.5">
                    <span className="pf-icon pf-icon--pink"><PfSvg>{PfIcons.banknote}</PfSvg></span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold leading-tight text-slate-300">Total Withdrawn</div>
                      <div className="whitespace-nowrap text-[15px] font-black text-white sm:text-lg">${formatUsdtDisplay(totalWithdrawnDisplay)}</div>
                    </div>
                  </div>
                </div>

                <div className="pf-action-dock mt-auto" role="navigation" aria-label="Quick actions">
                  <Link href="/dashboard/wallets/deposit" className="pf-dock-btn pf-dock-btn--primary" aria-label="Deposit">
                    <span className="pf-dock-circle ring-2 ring-white/30 shadow-[0_0_20px_rgba(168,85,247,0.65)]">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/portal/assets/icon-download.png" alt="Deposit" className="h-8 w-8 object-contain drop-shadow-[0_3px_8px_rgba(0,0,0,0.5)]" /></span>
                    Deposit
                  </Link>
                  <Link href="/dashboard/packages" className="pf-dock-btn" aria-label="Buy Package">
                    <span className="pf-dock-circle ring-2 ring-white/20 shadow-[0_0_16px_rgba(52,211,153,0.4)]">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/portal/assets/icon-plus.png" alt="Buy Package" className="h-8 w-8 object-contain drop-shadow-[0_3px_8px_rgba(0,0,0,0.5)]" /></span>
                    Buy Package
                  </Link>
                  <Link href="/dashboard/wallets/withdraw" className="pf-dock-btn" aria-label="Withdraw">
                    <span className="pf-dock-circle"><PfSvg size={20}>{PfIcons.withdrawOut}</PfSvg></span>
                    Withdraw
                  </Link>
                  <Link href="/dashboard/wallets" className="pf-dock-btn" aria-label="More wallet options">
                    <span className="pf-dock-circle"><PfSvg size={20}>{PfIcons.more}</PfSvg></span>
                    More
                  </Link>
                </div>
              </div>

              {/* BACK — Earning Wallet */}
              <div className="pf-flip-face pf-flip-back flex flex-col" role="tabpanel" aria-label="Earning wallet" aria-hidden={walletSide !== 'earning'}>
                <div className="pf-hero flex items-center gap-4 px-4 py-2 sm:px-6">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/60 to-violet-800/50 text-violet-100 sm:h-14 sm:w-14" aria-hidden="true">
                    <PfSvg size={26}>{PfIcons.roi}</PfSvg>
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

                <div className="pf-glass mt-2 px-4 py-1">
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                    {earningRows.map((row) => (
                      <Link
                        key={row.label}
                        href={row.href}
                        className="min-w-0 rounded-md transition hover:bg-white/5 active:scale-[0.98]"
                        title={`${row.label} report`}
                        aria-label={`${row.label} income report`}
                      >
                        <div className="truncate text-[9px] font-semibold text-slate-400">{row.label}</div>
                        <div className={`truncate text-[13px] font-black leading-tight ${row.tone}`}>${formatUsdtDisplay(row.amount)}</div>
                      </Link>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-dashed border-violet-400/25 py-1.5 text-xs">
                    <span className="flex min-w-0 items-center gap-2 font-semibold text-slate-400">
                      Blocked Differential
                      <span className="shrink-0 rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-violet-300">Blocked</span>
                    </span>
                    <span className="shrink-0 font-black text-violet-300">${formatUsdtDisplay(wallets?.blockedDifferential ?? '0')}</span>
                  </div>
                </div>

                <div className="mb-3.5 pf-glass mt-2 flex items-center justify-between gap-3 px-3.5 py-1.5">
                  <div className="min-w-0">
                    <div className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-400">Withdrawal Amount</div>
                    <div className="text-[9px] font-semibold text-slate-500">Available to withdraw</div>
                  </div>
                  <div className="whitespace-nowrap text-base font-black text-emerald-300 sm:text-lg">${formatUsdtDisplay(totalEarningUsdt)}</div>
                </div>

                <Link href="/dashboard/wallets/withdraw" className="pf-action mt-auto w-full" style={{ minHeight: 56 }}>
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
          style={{ animationDelay: '60ms', marginTop: '1.5rem' }}
        >
          <div className="flex items-center gap-3 sm:gap-4">
            <div
              className="wo-roi-wheel-wrap relative h-36 w-36 shrink-0 sm:h-40 sm:w-40"
              aria-hidden="true"
              style={{ filter: highlightedIndex !== null ? 'drop-shadow(0 0 18px rgba(245, 158, 11, 0.65))' : 'drop-shadow(0 0 12px rgba(139, 92, 246, 0.35))' }}
            >
              {/* Realistic wheel image; +SEGMENT/2 aligns its top-centered 0.40% segment with the rotation math */}
              <div
                className="h-full w-full overflow-hidden rounded-full"
                style={{
                  transform: `rotate(${wheelRotation + WHEEL_SEGMENT_DEG / 2}deg)`,
                  transition: spinning ? 'transform 3.4s cubic-bezier(0.12, 0.8, 0.18, 1)' : 'none',
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/portal/assets/roi-wheel.webp" alt="Daily ROI wheel" className="h-full w-full scale-[1.13] object-cover" />
              </div>
              <svg viewBox="0 0 30 22" style={{ position: 'absolute', top: -4, left: '50%', transform: 'translateX(-50%)' }} className="z-10 h-5 w-7 drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]" aria-hidden="true">
                <polygon points="15,22 2,2 28,2" fill="#f59e0b" stroke="#92400e" strokeWidth="1.5" strokeLinejoin="round" />
                <circle cx="15" cy="8" r="2.6" fill="#fff7ed" stroke="#92400e" strokeWidth="1" />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-black tracking-tight text-white sm:text-xl">
                Daily ROI <span className="bg-gradient-to-r from-violet-300 to-violet-400 bg-clip-text text-transparent">Spin</span>
              </h2>
              <div className="mt-1 flex items-center gap-1.5 text-xs font-black text-violet-300 sm:text-base">
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-violet-300" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M4 20h16" /><path d="M7.5 16.5v-4M12 16.5v-8M16.5 16.5v-6" />
                </svg>
                <span className="whitespace-nowrap">0.40% – 0.70% ROI</span>
              </div>
              {spinResult ? (
                <p className="mt-1 text-[11px] font-semibold text-emerald-300">
                  {spinResult.demoRepeat
                    ? 'Demo repeat · no new credit'
                    : `ROI Credited · $${formatUsdtTrimmed(spinResult.capResult.creditedUsdt)} USDT`}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-400">
                  {spinning ? 'Spinning…' : loading ? 'Loading…' : latestSpin ? `Last spin ${latestSpin.roiDate}` : countdown.ready ? 'Ready to spin' : ''}
                </p>
              )}
              {!isDemoSpinAccount && !countdown.ready && !spinning && !loading && (
                <div className="mt-2">
                  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-purple-200/80">
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" />
                    </svg>
                    Next spin in
                  </p>
                  <p className="spin-count-text mt-0.5 whitespace-nowrap bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text font-mono text-2xl font-black leading-none tracking-wide text-transparent sm:text-4xl">
                    {countdown.hh}:{countdown.mm}:{countdown.ss}
                  </p>
                </div>
              )}
              {!isSpinWaiting && !loading && (
                <button
                  type="button"
                  disabled={spinning}
                  onClick={handleSpinNow}
                  aria-haspopup="dialog"
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-300 via-yellow-500 to-amber-600 px-6 py-3 text-xs font-black uppercase tracking-widest text-amber-950 shadow-[0_10px_28px_rgba(245,158,11,0.45)] ring-1 ring-amber-200/70 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50 sm:w-auto"
                >
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true"><path d="M6 4.5v15l13-7.5-13-7.5z" /></svg>
                  {spinning ? 'Spinning…' : 'Spin Now'}
                </button>
              )}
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
              <div className="mt-0.5 truncate text-sm font-black text-violet-300">{latestSpin ? `${formatRoiDisplay(latestSpin.roiPct)}%` : '—'}</div>
            </div>
          </div>
        </section>

        <section className="space-y-5" aria-label="Team overview and income summary">
          <div>
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2 className="flex items-center gap-2 text-sm font-black text-white sm:text-base">
                <svg viewBox="0 0 24 24" className="h-5 w-5 text-violet-300" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
                Team Overview
              </h2>
              <Link href="/dashboard/team" className="text-[11px] font-bold text-violet-300 hover:underline">View Team →</Link>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2 sm:gap-3">
              <Link href="/dashboard/team" className="wo-quick-tile flex items-center gap-2.5 rounded-2xl border border-violet-400/35 bg-gradient-to-b from-violet-600/20 to-purple-950/60 px-3 py-3 sm:px-4">
                <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 text-violet-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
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
              <Link href="/dashboard/team" className="wo-quick-tile flex items-center gap-2.5 rounded-2xl border border-violet-400/35 bg-gradient-to-b from-violet-500/20 to-violet-950/60 px-3 py-3 sm:px-4">
                <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 text-violet-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5z" /><path d="m3 13 9 5 9-5" /></svg>
                <span className="min-w-0">
                  <span className="block text-[10px] font-semibold leading-tight text-slate-300">Team Business</span>
                  <span className="block truncate text-base font-black text-white sm:text-lg">
                    {hideBalance || !teamSummary ? (hideBalance ? '••••' : '—') : `$${formatUsdtDisplay(sumUsdt4(teamSummary.levels.map((l) => l.combinedInvestmentUsdt)))}`}
                  </span>
                </span>
              </Link>
            </div>
          </div>


          {(overview?.directs?.length ?? 0) > 0 && (
            <div className="rounded-2xl border border-violet-400/25 bg-gradient-to-b from-violet-600/10 to-purple-950/40 px-3.5 py-3" aria-label="Direct members tree">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-violet-200">Your Direct Network</span>
                <Link href="/dashboard/team" className="text-[10px] font-bold text-violet-300 hover:underline">Full tree →</Link>
              </div>
              <div className="mt-2 flex flex-col items-center">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/50 bg-violet-500/15 px-3 py-1 text-[11px] font-black text-violet-200">
                  {overview?.user.username ?? 'You'} · Root
                </span>
                <span className="h-3.5 w-px bg-gradient-to-b from-violet-400/70 to-violet-400/70" aria-hidden="true" />
              </div>
              <div className="relative flex gap-3 overflow-x-auto pb-1 pt-1 sm:justify-center">
                {(overview?.directs?.length ?? 0) > 1 && (
                  <span className="absolute left-[16%] right-[16%] top-0 h-px bg-gradient-to-r from-transparent via-violet-400/60 to-transparent" aria-hidden="true" />
                )}
                {[...(overview?.directs ?? [])]
                  .sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')))
                  .slice(0, 6)
                  .map((d) => (
                  <Link key={d.id} href="/dashboard/team" className="group relative flex w-[104px] shrink-0 flex-col items-center pt-3 text-center" aria-label={`View ${d.username} in team tree`}>
                    <span className="absolute left-1/2 top-0 h-3 w-px bg-violet-400/60" aria-hidden="true" />
                    <span className={`flex h-9 w-9 items-center justify-center rounded-full border text-[11px] font-black text-white transition group-hover:scale-105 ${d.isActive ? 'border-emerald-400/60 bg-gradient-to-br from-violet-600 to-violet-600' : 'border-slate-500/50 bg-slate-700/60'}`}>
                      <MemberHumanIcon gender={d.gender} photoUrl={d.profilePhotoUrl} className="h-full w-full" />
                    </span>
                    <span className="mt-1 w-full truncate text-[11px] font-bold text-white">{d.username}</span>
                    <span className="w-full truncate text-[9px] text-slate-400">ID {d.referralCode}</span>
                    <span className="text-[10px] font-black text-violet-200">{hideBalance ? '••••' : `$${formatUsdtDisplay(d.combinedInvestmentUsdt ?? '0')}`}</span>
                  </Link>
                ))}
                {(overview?.directs?.length ?? 0) > 6 && (
                  <Link href="/dashboard/team" className="group relative flex w-[72px] shrink-0 flex-col items-center pt-3 text-center" aria-label="View all direct members">
                    <span className="absolute left-1/2 top-0 h-3 w-px bg-violet-400/60" aria-hidden="true" />
                    <span className="flex h-9 w-9 items-center justify-center rounded-full border border-purple-400/50 bg-purple-950/70 text-[11px] font-black text-violet-200 transition group-hover:scale-105">+{(overview?.directs?.length ?? 0) - 6}</span>
                    <span className="mt-1 text-[10px] font-bold text-slate-300">More</span>
                  </Link>
                )}
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2 className="flex items-center gap-2 text-sm font-black text-white sm:text-base">
                <svg viewBox="0 0 24 24" className="h-5 w-5 text-violet-300" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
                My Income
              </h2>
              <Link href="/dashboard/income" className="text-[11px] font-bold text-violet-300 hover:underline">View Details →</Link>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
              {[
                { label: 'Personal ROI', value: lifetimeTotals.personalRoi, href: '/dashboard/income/roi', tone: 'border-emerald-400/35 from-emerald-600/20 to-emerald-950/60', icon: <><path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5" /></> },
                { label: 'Direct Income', value: lifetimeTotals.directReferral, href: '/dashboard/income/direct', tone: 'border-violet-400/35 from-violet-600/20 to-purple-950/60', icon: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></> },
                { label: 'Level Income', value: lifetimeTotals.generationLevel, href: '/dashboard/income/level', tone: 'border-sky-400/35 from-sky-500/20 to-blue-950/60', icon: <><path d="M12 3v4M12 7H5m7 0h7M5 7v4h14V7M12 11v4m0 0H8m4 0h4m-4 4v2" /><circle cx="12" cy="3" r="0.5" /></> },
                { label: 'Differential Income', value: lifetimeTotals.differentialIncome, href: '/dashboard/income/differential', tone: 'border-violet-400/35 from-violet-600/20 to-indigo-950/60', icon: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></> },
                { label: 'Same Rank Extra', value: lifetimeTotals.sameRankExtra, href: '/dashboard/income/same-rank', tone: 'border-violet-400/35 from-violet-600/20 to-purple-950/60', icon: <><path d="M4 17.5 5 8l4.2 3.6L12 5.5l2.8 6.1L19 8l1 9.5H4z" /><path d="M5 20.5h14" /></> },
                { label: 'Excellence Award', value: lifetimeTotals.excellenceAward, href: '/dashboard/income/excellence', tone: 'border-violet-400/35 from-violet-500/20 to-violet-950/60', icon: <><circle cx="12" cy="14" r="5" /><path d="M8.5 9.5 6 3h4l2 3 2-3h4l-2.5 6.5M12 11.5l.8 1.6 1.8.3-1.3 1.2.3 1.8-1.6-.9-1.6.9.3-1.8-1.3-1.2 1.8-.3L12 11.5z" /></> },
                { label: 'Team Reward', value: lifetimeTotals.teamBusinessReward, href: '/dashboard/income/team-reward', tone: 'border-cyan-400/35 from-cyan-500/20 to-teal-950/60', icon: <><ellipse cx="8" cy="6" rx="6" ry="3" /><path d="M2 6v6c0 1.7 2.7 3 6 3s6-1.3 6-3V6M2 12v6c0 1.7 2.7 3 6 3s6-1.3 6-3v-6" /></> },
                { label: 'Champion Pool', value: lifetimeTotals.championPoolPayout, href: '/dashboard/income/champion-pool', tone: 'border-indigo-400/35 from-indigo-600/20 to-blue-950/60', icon: <><path d="m12 3 9 5-9 5-9-5 9-5z" /><path d="m3 13 9 5 9-5" /></> },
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
        <section
          aria-label="Generation level income"
          className="overflow-hidden rounded-3xl border border-violet-400/30 p-4 sm:p-5"
          style={{
            background: 'linear-gradient(160deg, #170b2e 0%, #0d0817 55%, #0a0614 100%)',
            boxShadow: '0 18px 40px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.06)',
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-purple-800 shadow-[0_0_22px_rgba(168,85,247,0.45)]" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="h-6 w-6 text-white" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="5" r="2.5" /><circle cx="19" cy="19" r="2.5" /><circle cx="5" cy="19" r="2.5" /><path d="M12 7.5v3M12 10.5l-5.8 6.3M12 10.5l5.8 6.3" /></svg>
              </span>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-violet-300">Generation Plan</div>
                <h2 className="mt-0.5 text-lg font-black leading-tight text-white sm:text-xl">
                  Generation Level Income <span className="bg-gradient-to-r from-violet-300 to-violet-400 bg-clip-text text-transparent">(L1–L21)</span>
                </h2>
              </div>
            </div>
            <Link href="/dashboard/team" className="shrink-0 text-xs font-semibold text-violet-300 hover:underline">
              View Tree →
            </Link>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <div className="rounded-2xl border border-violet-400/25 bg-[#120a26] px-3.5 py-3">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Total Generation Earned</div>
              <div className="mt-1 truncate text-lg font-black text-violet-200 sm:text-xl">${formatUsdtDisplay(lifetimeTotals.generationLevel)}</div>
              <div className="text-[10px] text-slate-500">USDT credited</div>
            </div>
            <div className="rounded-2xl border border-purple-400/25 bg-[#120a26] px-3.5 py-3">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Levels Unlocked</div>
              <div className="mt-1 truncate text-lg font-black text-white sm:text-xl">{genUnlockedLevels} / 21</div>
              <div className="text-[10px] text-slate-500">by your active directs</div>
            </div>
            <div className="rounded-2xl border border-purple-400/25 bg-[#120a26] px-3.5 py-3">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Active Directs</div>
              <div className="mt-1 truncate text-lg font-black text-white sm:text-xl">{genActiveDirects}</div>
              <div className="text-[10px] text-slate-500">2 unlocks 2 levels</div>
            </div>
            <div className="rounded-2xl border border-violet-400/25 bg-[#120a26] px-3.5 py-3">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Next Unlock</div>
              <div className="mt-1 truncate text-lg font-black text-violet-300 sm:text-xl">{genNextLevel ? `L${genNextLevel}` : 'All 21'}</div>
              <div className="truncate text-[10px] text-slate-500">{genNextLevel ? `${genDirectsNeededForNext} more active direct(s)` : 'full depth active'}</div>
            </div>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
              <span className="text-slate-400">Unlock Progress</span>
              <span className="text-violet-300">{genUnlockedLevels} of 21 levels · {unlockedGenPct}%</span>
            </div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`Unlocked ${genUnlockedLevels} of 21 generation levels`}>
              <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-violet-400 transition-all duration-700" style={{ width: `${unlockedGenPct}%` }} />
            </div>
          </div>

          <div className="mt-4 max-h-[336px] space-y-1.5 overflow-y-auto pr-1">
            {Array.from({ length: 21 }, (_, i) => i + 1).map((lvl) => {
              const earned = generationByLevel.get(lvl) ?? '0';
              const hasEarned = Number(earned) > 0;
              const unlocked = lvl <= genUnlockedLevels;
              const isFrontier = lvl === genUnlockedLevels && genUnlockedLevels > 0;
              const rate = diffFlow?.generationRatesPct?.[lvl - 1];
              const genTotalNum = Number(lifetimeTotals.generationLevel) || 0;
              const sharePct = genTotalNum > 0 ? Math.round((Number(earned) / genTotalNum) * 100) : 0;
              const status = hasEarned ? 'Earning' : unlocked ? 'Unlocked' : 'Locked';
              return (
                <Link
                  key={lvl}
                  href="/dashboard/income/level"
                  className={`group flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition duration-200 hover:-translate-y-0.5 active:scale-[0.995] ${
                    isFrontier
                      ? 'border-violet-400/50 bg-[#1d1136] shadow-[0_0_18px_rgba(168,85,247,0.18)]'
                      : hasEarned
                        ? 'border-emerald-400/25 bg-[#0d1526]'
                        : unlocked
                          ? 'border-purple-400/20 bg-[#120a26]'
                          : 'border-white/10 bg-[#0d0817]'
                  }`}
                  aria-label={`Generation level ${lvl}, ${status}, earned $${formatUsdtDisplay(earned)}`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
                      hasEarned
                        ? 'bg-gradient-to-br from-emerald-400 to-teal-600 text-emerald-950'
                        : isFrontier
                          ? 'bg-gradient-to-br from-violet-400 to-violet-600 text-white shadow-[0_0_14px_rgba(217,70,246,0.45)]'
                          : unlocked
                            ? 'bg-gradient-to-br from-violet-500/70 to-purple-800/70 text-white'
                            : 'border border-white/15 bg-white/5 text-slate-400'
                    }`}
                    aria-hidden="true"
                  >
                    L{lvl}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-xs font-black text-white">Level {lvl}</span>
                      <span className="text-[10px] font-semibold text-slate-400">{rate != null ? `${rate}% of downline ROI` : 'Generation rate'}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${
                          status === 'Earning' ? 'bg-emerald-500/15 text-emerald-300' : unlocked ? 'bg-violet-500/20 text-violet-200' : 'bg-white/5 text-slate-400'
                        }`}
                      >
                        {status}
                      </span>
                    </span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                      <span className="block h-full rounded-full bg-gradient-to-r from-violet-400 to-violet-400 transition-all duration-700" style={{ width: `${sharePct}%` }} />
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className={`block text-sm font-black sm:text-base ${hasEarned ? 'text-emerald-300' : 'text-slate-400'}`}>${formatUsdtDisplay(earned)}</span>
                    <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500">{hasEarned ? `${sharePct}% of total` : 'earned'}</span>
                  </span>
                </Link>
              );
            })}
          </div>

          <div className="mt-4 rounded-2xl border border-violet-400/25 bg-[#120a26] px-3.5 py-3">
            {genNextLevel ? (
              <p className="text-xs leading-relaxed text-slate-300">
                <strong className="text-violet-300">Next unlock:</strong> add {genDirectsNeededForNext} more active direct{genDirectsNeededForNext === 1 ? '' : 's'} to unlock Level {genNextLevel}. Levels open automatically as your direct network grows.
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-slate-300">
                <strong className="text-violet-300">All 21 levels unlocked.</strong> Generation income now flows from your full depth on every downline ROI credit.
              </p>
            )}
          </div>
        </section>

        <section className="wo-diff-panel rixos-glass rixos-enter overflow-hidden rounded-3xl p-4 sm:p-5" aria-label="Differential income overview">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-percentage.png" alt="" className="h-11 w-11 shrink-0 object-contain" />
              <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-violet-300">DIFFERENTIAL &amp; SAME RANK</div>
              <h2 className="mt-0.5 text-sm font-black text-white sm:text-base">Differential &amp; Same Rank Extra (20%)</h2>
              </div>
            </div>
            <Link href="/differential" className="shrink-0 text-xs font-semibold text-violet-300 hover:underline">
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
                  <div className="mt-0.5 truncate font-black text-violet-300">${formatUsdtDisplay(lifetimeTotals.sameRankExtra)}</div>
                </div>
                <div className="rounded-2xl bg-black/40 px-3 py-2.5">
                  <div className="text-[10px] font-semibold text-slate-400">Blocked</div>
                  <div className="mt-0.5 truncate font-black text-rose-300">${formatUsdtDisplay(wallets?.blockedDifferential ?? '0')}</div>
                </div>
              </div>
              <div className="mt-3">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  <span>Rank ladder</span>
                  <span className="text-violet-300">{overview?.user.differentialRankId ?? 0} / 9 achieved</span>
                </div>
                <div className="relative mt-2.5 px-1">
                  <div className="h-2 overflow-hidden rounded-full bg-purple-950/80">
                    <AnimatedBar pct={((overview?.user.differentialRankId ?? 0) / 9) * 100} className="bg-gradient-to-r from-[#9333EA] via-[#A855F7] to-violet-300" />
                  </div>
                  <div className="mt-1.5 flex justify-between" aria-hidden="true">
                    {Array.from({ length: 9 }, (_, i) => (
                      <span key={i} className={`h-2 w-2 rounded-full border ${i < (overview?.user.differentialRankId ?? 0) ? 'border-violet-300 bg-violet-300 shadow-[0_0_8px_rgba(251,191,36,0.7)]' : 'border-purple-400/50 bg-purple-950'}`} />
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

        {/* Excellence Leadership Award — premium achievement dashboard (solid, opaque) */}
        <section
          id="excellence-award"
          aria-label="Excellence leadership award"
          className="rixos-enter overflow-hidden rounded-3xl border border-violet-400/30 p-4 sm:p-5"
          style={{
            background: 'linear-gradient(160deg, #170b2e 0%, #0d0817 55%, #0a0614 100%)',
            boxShadow: '0 18px 40px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.06)',
            animationDelay: '490ms',
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-300 via-violet-500 to-violet-700 shadow-[0_0_22px_rgba(245,158,11,0.45)]" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="h-6 w-6 text-violet-950" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 0 1-2 4h-1" /></svg>
              </span>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-violet-300">Direct Matching Business</div>
                <h2 className="mt-0.5 text-lg font-black leading-tight text-white sm:text-xl">
                  Excellence <span className="bg-gradient-to-r from-violet-300 to-violet-400 bg-clip-text text-transparent">Leadership</span> Award
                </h2>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-gradient-to-r from-violet-500 to-violet-600 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-violet-950 shadow-[0_6px_18px_rgba(245,158,11,0.4)]">
              24 Hours
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <div className="rounded-2xl border border-violet-400/25 bg-[#120a26] px-3.5 py-3">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Total Award Earned</div>
              <div className="mt-1 truncate text-lg font-black text-violet-300 sm:text-xl">${formatUsdtDisplay(lifetimeTotals.excellenceAward)}</div>
              <div className="text-[10px] text-slate-500">USDT credited</div>
            </div>
            <div className="rounded-2xl border border-purple-400/25 bg-[#120a26] px-3.5 py-3">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Pairs Matched</div>
              <div className="mt-1 truncate text-lg font-black text-white sm:text-xl">{excellencePairs.length}</div>
              <div className="text-[10px] text-slate-500">direct pair match(es)</div>
            </div>
            <div className="rounded-2xl border border-purple-400/25 bg-[#120a26] px-3.5 py-3">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Current Level</div>
              <div className="mt-1 truncate text-lg font-black text-white sm:text-xl">{excellenceTiers[excellenceCurrentIdx]?.name ?? '—'}</div>
              <div className="text-[10px] text-slate-500">{excellenceTiers.length > 0 ? `Level ${excellenceCurrentIdx + 1} of ${excellenceTiers.length}` : 'Loading levels…'}</div>
            </div>
            <div className="rounded-2xl border border-violet-400/25 bg-[#120a26] px-3.5 py-3">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Next Reward</div>
              <div className="mt-1 truncate text-lg font-black text-violet-300 sm:text-xl">
                {excellenceNextTier ? `$${formatUsdtDisplay(excellenceNextTier.reward, 0)}` : excellenceHighestAchievedIdx >= 0 && excellenceAchievedCount === excellenceTiers.length && excellenceTiers.length > 0 ? 'Max Level' : '—'}
              </div>
              <div className="truncate text-[10px] text-slate-500">{excellenceNextTier ? excellenceNextTier.name : 'per pair match'}</div>
            </div>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
              <span className="text-slate-400">Achievement Progress</span>
              <span className="text-violet-300">{excellenceAchievedCount} of {excellenceTiers.length} levels · {excellenceProgressPct}%</span>
            </div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`Achievement progress ${excellenceProgressPct} percent`}>
              <div className="h-full rounded-full bg-gradient-to-r from-violet-400 via-orange-400 to-violet-500 transition-all duration-700" style={{ width: `${excellenceProgressPct}%` }} />
            </div>
          </div>

          {excellenceTiers.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-violet-400/30 bg-[#120a26] px-4 py-5 text-center text-xs text-slate-500">
              Award levels will appear here once plan data loads.
            </div>
          ) : (
            <div className="mt-4 space-y-2">
              {excellenceTiers.map((tier) => {
                const status =
                  tier.pairsMatched > 0
                    ? tier.index === excellenceCurrentIdx
                      ? 'current'
                      : 'completed'
                    : tier.index === excellenceCurrentIdx
                      ? 'current'
                      : 'locked';
                return (
                  <Link
                    key={tier.pairAmount}
                    href="/dashboard/income/excellence"
                    className={`group flex items-center gap-3 rounded-2xl border px-3.5 py-3 transition duration-200 hover:-translate-y-0.5 active:scale-[0.995] ${
                      status === 'current'
                        ? 'border-violet-400/50 bg-[#1d1136] shadow-[0_0_22px_rgba(245,158,11,0.18)]'
                        : status === 'completed'
                          ? 'border-emerald-400/30 bg-[#0d1526]'
                          : 'border-white/10 bg-[#0d0817]'
                    }`}
                    aria-label={`${tier.name} level, ${status}, reward $${formatUsdtDisplay(tier.reward, 0)}`}
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                        status === 'completed'
                          ? 'bg-gradient-to-br from-emerald-400 to-teal-600 text-emerald-950'
                          : status === 'current'
                            ? 'bg-gradient-to-br from-violet-300 to-violet-600 text-violet-950 shadow-[0_0_16px_rgba(245,158,11,0.55)]'
                            : 'border border-white/15 bg-white/5 text-slate-400'
                      }`}
                      aria-hidden="true"
                    >
                      {status === 'completed' ? (
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                      ) : status === 'current' ? (
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9L12 3.5z" /></svg>
                      ) : (
                        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-black text-white">{tier.name}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${
                            status === 'completed'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : status === 'current'
                                ? 'bg-violet-500/20 text-violet-200'
                                : 'bg-white/5 text-slate-400'
                          }`}
                        >
                          {status === 'completed' ? 'Completed' : status === 'current' ? 'Current Level' : 'Locked'}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-slate-400">
                        2 directs × ${formatUsdtDisplay(tier.pairAmount, 0)} plan · within 24 hours
                      </span>
                      <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                        <span className={`block h-full rounded-full transition-all duration-700 ${status === 'completed' || status === 'current' && tier.pairsMatched > 0 ? 'bg-gradient-to-r from-emerald-400 to-teal-400' : 'bg-violet-400/60'}`} style={{ width: tier.pairsMatched > 0 ? '100%' : '0%' }} />
                      </span>
                      <span className="mt-1 block text-[10px] text-slate-500">
                        {tier.pairsMatched > 0 ? `${tier.pairsMatched} pair match${tier.pairsMatched === 1 ? '' : 'es'} completed` : 'No pair matched yet at this level'}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className={`block text-base font-black sm:text-lg ${status === 'locked' ? 'text-slate-400' : 'text-violet-300'}`}>
                        ${formatUsdtDisplay(tier.reward, 0)}
                      </span>
                      <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500">per pair</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          )}

          <div className="mt-4 rounded-2xl border border-violet-400/25 bg-[#120a26] px-3.5 py-3">
            {excellenceTiers.length === 0 ? (
              <p className="text-xs text-slate-400">Loading your leadership award levels…</p>
            ) : excellenceHighestAchievedIdx >= 0 && excellenceNextTier === null ? (
              <p className="text-xs leading-relaxed text-slate-300">
                <strong className="text-violet-300">All levels achieved.</strong> Every new pair match at any plan keeps earning its reward — keep growing your direct network.
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-slate-300">
                <strong className="text-violet-300">Next milestone:</strong>{' '}
                {excellenceHighestAchievedIdx < 0
                  ? `match your first pair on the ${excellenceTiers[excellenceCurrentIdx]?.name} plan (2 directs × $${formatUsdtDisplay(excellenceTiers[excellenceCurrentIdx]?.pairAmount ?? '0', 0)} within 24 hours) to earn $${formatUsdtDisplay(excellenceTiers[excellenceCurrentIdx]?.reward ?? '0', 0)}.`
                  : `match 1 pair on the ${excellenceNextTier?.name} plan (2 directs × $${formatUsdtDisplay(excellenceNextTier?.pairAmount ?? '0', 0)} within 24 hours) to earn $${formatUsdtDisplay(excellenceNextTier?.reward ?? '0', 0)} and unlock the next level.`}{' '}
                <span className="text-slate-500">Multiple matchings in the same package allowed.</span>
              </p>
            )}
          </div>
        </section>

        {/* Business Reward Income — 15 rewards, team ratio 40:60 (separate section) */}
        <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" aria-label="Business reward income" style={{ animationDelay: '520ms' }}>
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/portal/assets/icon-gift.png" alt="" className="h-12 w-12 shrink-0 object-contain drop-shadow-[0_8px_18px_rgba(245,158,11,0.35)]" />
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-violet-300">RIXOS ECOSYSTEM REWARDS</div>
                <h2 className="mt-0.5 text-sm font-black text-white sm:text-base">Business Reward Income</h2>
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">
                Team Ratio <span className="text-white">40:60</span>
              </span>
              <Link href="/dashboard/team-rewards" className="text-[11px] font-bold text-violet-300 hover:underline">
                Open →
              </Link>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white/[0.04] px-2 py-2">
              <div className="text-[9px] font-bold uppercase tracking-wider text-violet-300">Power Leg</div>
              <div className="mt-0.5 text-sm font-black text-white">{rewardPowerPct.toFixed(1)}%</div>
              <div className="text-[9px] text-slate-500">actual share</div>
            </div>
            <div className="rounded-xl bg-white/[0.04] px-2 py-2">
              <div className="text-[9px] font-bold uppercase tracking-wider text-sky-300">Weaker Leg</div>
              <div className="mt-0.5 text-sm font-black text-white">{(100 - rewardPowerPct).toFixed(1)}%</div>
              <div className="text-[9px] text-slate-500">actual share</div>
            </div>
            <div className="rounded-xl bg-white/[0.04] px-2 py-2">
              <div className="flex items-center justify-center gap-1 text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/portal/assets/icon-trophy.png" alt="" className="h-4 w-4 object-contain" />
                Achieved
              </div>
              <div className="mt-0.5 text-sm font-black text-white">{rewardAchieved} <span className="text-[10px] font-semibold text-slate-400">of 15</span></div>
              <div className="text-[9px] text-slate-500">rewards claimed</div>
            </div>
          </div>
          <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-purple-950/80" role="img" aria-label="Power leg and other legs business share">
            <div className="bg-gradient-to-r from-violet-500 to-purple-500 transition-all duration-700" style={{ width: `${rewardPowerPct}%` }} />
            <div className="bg-gradient-to-r from-sky-500 to-cyan-400 transition-all duration-700" style={{ width: `${100 - rewardPowerPct}%` }} />
          </div>

          {nextRewardSlab ? (
            <div className="mt-3 rounded-2xl border border-violet-400/25 bg-[#120a26] px-3.5 py-3" aria-label="Next reward progress">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-black text-white">
                  Next: Reward {String(nextRewardSlab.slabIndex).padStart(2, '0')}
                  <span className="ml-2 font-semibold text-slate-400">Bonus ${formatUsdtDisplay(String(nextRewardSlab.rewardUsdt), 0)}</span>
                </span>
                <span className="text-[11px] font-black text-violet-300">{nextRewardProgressPct}% ready</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`Next reward progress ${nextRewardProgressPct} percent`}>
                <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-violet-400 transition-all duration-700" style={{ width: `${nextRewardProgressPct}%` }} />
              </div>
              <div className="mt-2.5 space-y-1.5 text-[10px] font-semibold text-slate-400">
                <div className="flex items-center justify-between gap-2">
                  <span>Power Leg Business</span>
                  <span className="text-violet-200">${formatUsdtDisplay(String(rewardPowerNum))} / ${formatUsdtDisplay(nextRewardSlab.requiredPowerBv ?? '0', 0)} · {Math.round(nextRewardPowerPct)}%</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Other Legs Business</span>
                  <span className="text-sky-200">${formatUsdtDisplay(String(nextRewardOtherActual))} / ${formatUsdtDisplay(nextRewardSlab.requiredOtherBv ?? '0', 0)} · {Math.round(nextRewardOtherPct)}%</span>
                </div>
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-slate-500">Both legs must reach their required business to unlock this reward. Progress updates live as your team business grows.</p>
            </div>
          ) : rewardSlabs.length > 0 ? (
            <p className="mt-3 text-[11px] font-semibold text-emerald-300">All 15 rewards claimed — outstanding milestone.</p>
          ) : null}

          {rewardSlabs.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">Reward data unavailable.</p>
          ) : (
            <div className="mt-4 overflow-hidden rounded-2xl border border-red-400/20">
              <div className="grid grid-cols-[1.05fr_1fr_1.1fr_1fr_0.8fr] gap-1 bg-white/[0.06] px-2.5 py-2 text-center text-[8.5px] font-black uppercase tracking-wide text-slate-300">
                <span>Reward</span>
                <span>Power Leg Business (40%)</span>
                <span>Other Legs Business (60%)</span>
                <span>Total Business</span>
                <span className="text-violet-300">Bonus</span>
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
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src="/portal/assets/icon-trophy.png" alt="" className="h-5 w-5 shrink-0 object-contain" />
                        ) : eligible ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src="/portal/assets/icon-gift.png" alt="" className="h-5 w-5 shrink-0 object-contain" />
                        ) : (
                          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                        )}
                        <span className="whitespace-nowrap">REWARD {String(s.slabIndex).padStart(2, '0')}</span>
                      </span>
                      <span className="whitespace-nowrap text-[10px] font-bold text-slate-200">${formatUsdtDisplay(powerReq, 0)}</span>
                      <span className="whitespace-nowrap text-[10px] font-bold text-slate-200">${formatUsdtDisplay(otherReq, 0)}</span>
                      <span className="whitespace-nowrap text-[10px] font-bold text-slate-300">${formatUsdtDisplay(String(totalBv), 0)}</span>
                      <span className={`whitespace-nowrap text-[11px] font-black ${done ? 'text-emerald-300' : 'text-violet-300'}`}>${formatUsdtDisplay(String(s.rewardUsdt), 0)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
            <strong className="text-violet-300">Note:</strong> Team Ratio 40:60 (Power Leg 40% / Weaker Leg 60%). Additional 5% commission after company turnover.
          </p>
        </section>

        {/* Champion Pool winner infographic */}
        <section className="pool-winner rixos-enter rounded-3xl p-4 sm:p-5" aria-label="Champion pool winner" style={{ animationDelay: '540ms' }}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/champion-trophy.webp" alt="Champion trophy" className="h-12 w-12 shrink-0 rounded-2xl object-cover ring-1 ring-amber-200/30" />
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#C2A4F4]">Champion Pool · 100-Day Pool</div>
                <h2 className="pool-title mt-0.5 text-lg font-black text-[#F0E8FF] sm:text-xl">Pool Winner</h2>
              </div>
            </div>
            <span className="flex shrink-0 items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-300">
              <span className={`h-2 w-2 rounded-full ${poolData?.activeCycle ? 'bg-emerald-400' : 'bg-slate-500'}`} aria-hidden="true" />
              {poolData?.activeCycle ? `Cycle #${poolData.activeCycle.cycleNumber}` : 'No Active Cycle'}
            </span>
          </div>

          <div className="mt-4 flex items-stretch gap-1.5 sm:gap-2" aria-hidden="true">
            <div className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-white/5 px-3 py-3 text-center backdrop-blur-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-coins.png" alt="" className="mx-auto mb-1.5 h-9 w-9 object-contain" />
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
              {/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-calendar.png" alt="" className="mx-auto mb-1.5 h-9 w-9 object-contain" />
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
            <div className="min-w-0 flex-1 rounded-2xl border border-violet-300/35 bg-violet-500/10 px-3 py-3 text-center backdrop-blur-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-trophy.png" alt="" className="mx-auto mb-1.5 h-9 w-9 object-contain" />
              <div className="text-[8px] font-black uppercase tracking-wide text-amber-200">Winner Gets</div>
              <div className="mt-1 truncate text-base font-black text-violet-100 sm:text-lg">100%</div>
              <div className="text-[8px] font-bold text-slate-400">OF THE POOL</div>
            </div>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between text-[10px] font-bold text-[#C2A4F4]">
              <span>{poolData?.activeCycle?.startedAt ? new Date(poolData.activeCycle.startedAt).toLocaleDateString() : '—'}</span>
              <span className="font-black text-amber-300">{poolElapsedPct.toFixed(1)}% elapsed</span>
              <span>Ends {poolData?.activeCycle?.endsAt ? new Date(poolData.activeCycle.endsAt).toLocaleDateString() : '—'}</span>
            </div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-black/50">
              <AnimatedBar pct={poolElapsedPct} className="bg-gradient-to-r from-amber-300 via-amber-500 to-amber-600" />
            </div>
          </div>

          {(poolData?.winnerDetails || poolData?.currentHighestRankHolder) && (
            <div className={`mt-4 rounded-2xl border px-4 py-3 backdrop-blur-md ${poolData?.winnerDetails ? 'border-violet-300/50 bg-violet-500/10' : 'border-white/12 bg-white/5'}`}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <MemberHumanIcon className="h-11 w-11 shrink-0" />
                  <div className="min-w-0">
                  <div className={`text-[9px] font-black uppercase tracking-widest ${poolData?.winnerDetails ? 'text-violet-200' : 'text-[#C2A4F4]'}`}>
                    {poolData?.winnerDetails ? 'Day-100 Winner' : 'Leading Now — Highest Active Rank'}
                  </div>
                  <div className="mt-0.5 truncate text-sm font-black text-white">
                    {maskEmail((poolData?.winnerDetails ?? poolData?.currentHighestRankHolder)?.email ?? '')}
                  </div>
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
              <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-slate-400">{/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-coins.png" alt="" className="h-5 w-5 object-contain" />Pool Collected</div>
              <div className="mt-0.5 truncate font-black text-white">${formatUsdtDisplay(poolData?.activeCycle?.totalPoolCollectionUsdt ?? '0')}</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/35 px-3 py-2.5 backdrop-blur-md">
              <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-slate-400">{/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-calendar.png" alt="" className="h-5 w-5 object-contain" />Days Left</div>
              <div className="mt-0.5 truncate font-black text-white">{poolData?.activeCycle ? `${poolData.activeCycle.remainingDaysCountdown}d` : '—'}</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/35 px-3 py-2.5 backdrop-blur-md">
              <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-slate-400">{/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-money-bag.png" alt="" className="h-5 w-5 object-contain" />Your Payout</div>
              <div className="mt-0.5 truncate font-black text-violet-300">${formatUsdtDisplay(lifetimeTotals.championPoolPayout)}</div>
            </div>
          </div>

          {poolRecentWinners.length > 0 && (
            <div className="mt-3 divide-y divide-white/8 rounded-2xl border border-white/10 bg-black/30 px-3.5 backdrop-blur-md">
              {poolRecentWinners.map((w) => (
                <div key={w.cycleNumber} className="flex items-center justify-between gap-2 py-2 text-[11px]">
                  <span className="flex min-w-0 items-center gap-2 font-bold text-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/portal/assets/icon-trophy.png" alt="" className="h-7 w-7 shrink-0 object-contain" />
                    <span className="truncate">Cycle #{w.cycleNumber} · {maskEmail(w.winner?.email ?? '')}</span>
                  </span>
                  <span className="shrink-0 font-black text-violet-300">${formatUsdtDisplay(w.winner?.amountUsdt ?? '0')}</span>
                </div>
              ))}
            </div>
          )}

          <Link
            href="/champion-pool"
            className="mt-4 flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-300 via-yellow-500 to-amber-600 px-3 py-3.5 text-center text-[11px] font-black uppercase tracking-widest text-amber-950 shadow-[0_12px_30px_rgba(245,158,11,0.4)] ring-1 ring-amber-200/70 transition hover:brightness-110 active:scale-[0.99]"
          >
            Open Champion Pool
          </Link>
        </section>

                                        {/* 7. Wealth Orbit-Style Referral Link Card (Copy + WhatsApp + Telegram) */}
        <section id="referral" className="scroll-mt-24 rixos-glass rounded-2xl p-4 sm:p-5 rixos-enter" style={{ animationDelay: '560ms' }}>
          <div className="text-[10px] font-bold uppercase tracking-wider text-violet-300">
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
                className="rounded-xl border border-violet-400/50 bg-violet-500/20 px-4 py-2 text-xs font-bold text-violet-200 hover:bg-violet-500/30"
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
            <Link href="/dashboard/income" className="shrink-0 text-[11px] font-bold text-violet-300 hover:underline">
              View All →
            </Link>
          </div>
          {recentTxRows.length === 0 ? (
            <p className="mt-3 rounded-xl border border-white/10 bg-black/40 px-4 py-6 text-center text-xs text-slate-500">No transactions yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-purple-400/15">
              {recentTxRows.map((tx) => {
                const typeMeta: Record<string, { name: string; icon: React.ReactNode; tile: string }> = {
                  PERSONAL_ROI: { name: 'Personal ROI', icon: PfIcons.roi, tile: 'bg-violet-500/15 text-violet-300' },
                  DIRECT_REFERRAL: { name: 'Direct Referral', icon: PfIcons.users, tile: 'bg-sky-500/15 text-sky-300' },
                  GENERATION_LEVEL: { name: 'Generation Level', icon: PfIcons.layers, tile: 'bg-cyan-500/15 text-cyan-300' },
                  EXCELLENCE_AWARD: { name: 'Excellence Award', icon: PfIcons.trophy, tile: 'bg-violet-500/15 text-violet-300' },
                  TEAM_BUSINESS_REWARD: { name: 'Team Business Reward', icon: PfIcons.package, tile: 'bg-purple-500/15 text-purple-300' },
                  DIFFERENTIAL_INCOME: { name: 'Differential Income', icon: PfIcons.percent, tile: 'bg-indigo-500/15 text-indigo-300' },
                  SAME_RANK_EXTRA_20: { name: 'Same Rank Extra', icon: PfIcons.percent, tile: 'bg-blue-500/15 text-blue-300' },
                  CHAMPION_POOL_PAYOUT: { name: 'Champion Pool', icon: PfIcons.trophy, tile: 'bg-emerald-500/15 text-emerald-300' },
                };
                const meta = typeMeta[tx.incomeType] ?? { name: tx.label, icon: PfIcons.banknote, tile: 'bg-slate-500/15 text-slate-300' };
                const statusLabel =
                  tx.entryStatus === 'CREDITED' ? 'Credited' : tx.entryStatus === 'BLOCKED' ? 'Blocked' : tx.entryStatus === 'REVERSED' ? 'Reversed' : tx.entryStatus;
                const amountCls =
                  tx.entryStatus === 'CREDITED' ? 'text-emerald-300' : tx.entryStatus === 'BLOCKED' ? 'text-violet-300' : tx.entryStatus === 'REVERSED' ? 'text-rose-300' : 'text-slate-300';
                const txDate = new Date(tx.transactionDate);
                return (
                  <li key={tx.id} className="flex items-center gap-3 py-3">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.tile}`} aria-hidden="true">
                      <PfSvg size={18}>{meta.icon}</PfSvg>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-white sm:text-sm">{meta.name}{tx.levelLabel ? ` · ${tx.levelLabel}` : ''}</span>
                      <span className="mt-0.5 block text-[10px] text-slate-500">
                        {txDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {txDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className={`block text-xs font-black sm:text-sm ${amountCls}`}>
                        {tx.entryStatus === 'CREDITED' ? '+' : ''}${formatUsdtDisplay(tx.incomeAmount)}
                      </span>
                      <span className="mt-0.5 block text-[9px] font-semibold uppercase tracking-wider text-slate-500">{statusLabel}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

                {(overview?.announcementBanner || overview?.promoBannerImageUrl?.trim()) && (
          <div className="rounded-2xl border border-violet-400/35 bg-violet-500/10 px-4 py-3 text-xs font-medium text-violet-100">
            <span className="mr-2 rounded bg-violet-500/30 px-1.5 py-0.5 text-[10px] font-bold uppercase text-violet-200">
              Notice
            </span>
            {overview.announcementBanner}
            {overview.promoBannerImageUrl?.trim() && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={overview.promoBannerImageUrl.trim()}
                alt="Announcement banner"
                className="mt-2 block h-auto w-full rounded-xl object-contain"
              />
            )}
          </div>
        )}
      </div>

      {announcementPopupOpen && overview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#060312]/80 px-4 py-6 backdrop-blur-md"
          onClick={(e) => { if (e.target === e.currentTarget) dismissAnnouncementPopup(); }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Announcement"
            className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-violet-400/35 bg-[#17102c] shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
          >
            <button
              type="button"
              aria-label="Close announcement"
              onClick={dismissAnnouncementPopup}
              className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/70 text-base font-black text-white ring-1 ring-white/30 transition hover:bg-black/90 active:scale-95"
            >
              ×
            </button>
            {overview.promoBannerImageUrl?.trim() && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={overview.promoBannerImageUrl.trim()}
                alt="Announcement banner"
                className="block max-h-[55vh] w-full object-contain"
              />
            )}
            {overview.announcementBanner?.trim() && (
              <div className="px-5 py-4 text-center">
                <span className="mb-2 inline-block rounded bg-violet-500/30 px-2 py-0.5 text-[10px] font-bold uppercase text-violet-200">
                  Announcement
                </span>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-violet-100">
                  {overview.announcementBanner}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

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
                { left: '4%', delay: '0s', duration: '2.6s', color: '#f59e0b', drift: '24px', shape: 'rect' },
                { left: '10%', delay: '0.12s', duration: '2.9s', color: '#a78bfa', drift: '-18px', shape: 'circle' },
                { left: '16%', delay: '0.05s', duration: '2.4s', color: '#fbbf24', drift: '30px', shape: 'rect' },
                { left: '23%', delay: '0.2s', duration: '3.1s', color: '#34d399', drift: '-22px', shape: 'circle' },
                { left: '30%', delay: '0.1s', duration: '2.5s', color: '#c084fc', drift: '16px', shape: 'rect' },
                { left: '37%', delay: '0.28s', duration: '2.8s', color: '#f59e0b', drift: '-26px', shape: 'circle' },
                { left: '44%', delay: '0.08s', duration: '2.7s', color: '#38bdf8', drift: '20px', shape: 'rect' },
                { left: '51%', delay: '0.18s', duration: '3.0s', color: '#fbbf24', drift: '-16px', shape: 'circle' },
                { left: '58%', delay: '0.02s', duration: '2.5s', color: '#a78bfa', drift: '26px', shape: 'rect' },
                { left: '65%', delay: '0.22s', duration: '2.9s', color: '#34d399', drift: '-20px', shape: 'circle' },
                { left: '71%', delay: '0.14s', duration: '2.6s', color: '#f59e0b', drift: '18px', shape: 'rect' },
                { left: '77%', delay: '0.3s', duration: '3.1s', color: '#38bdf8', drift: '-28px', shape: 'circle' },
                { left: '83%', delay: '0.06s', duration: '2.4s', color: '#fbbf24', drift: '22px', shape: 'rect' },
                { left: '88%', delay: '0.16s', duration: '2.8s', color: '#c084fc', drift: '-14px', shape: 'circle' },
                { left: '93%', delay: '0.26s', duration: '2.7s', color: '#34d399', drift: '12px', shape: 'rect' },
                { left: '97%', delay: '0.1s', duration: '3.0s', color: '#f59e0b', drift: '-10px', shape: 'circle' },
              ].map((piece, idx) => (
                <span
                  key={idx}
                  className={`rixos-confetti fixed top-0 ${piece.shape === 'circle' ? 'h-2.5 w-2.5 rounded-full' : 'h-3 w-2 rounded-sm'}`}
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

          <div className="rixos-popup-in relative max-h-[92vh] w-full max-w-sm overflow-y-auto rounded-3xl border border-violet-400/50 bg-gradient-to-b from-[#1d1136] via-[#130c28] to-[#0b071a] p-5 text-center shadow-2xl shadow-violet-500/30 sm:p-6">
            <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-violet-300">
              RIXOS Daily ROI
            </div>
            {spinResult && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src="/portal/assets/champion-trophy.webp" alt="" className="wo-trophy-pop mx-auto mt-2 h-20 w-20 rounded-3xl object-cover shadow-[0_14px_36px_rgba(245,158,11,0.45)] ring-1 ring-amber-200/30" />
            )}
            <h3 className={`mt-1 font-black ${spinResult ? 'rixos-celebrate-pop bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text text-2xl text-transparent' : 'text-lg text-white'}`}>
              {spinResult ? 'Congratulations!' : 'Spinning…'}
            </h3>
            <p className="mt-0.5 text-[11px] text-purple-200/80">
              {spinResult
                ? 'The wheel stopped at the ROI confirmed by the server.'
                : 'Your ROI is being confirmed by the server…'}
            </p>

            <div
              className={`relative mx-auto mt-3 aspect-square w-full max-w-[300px] ${spinResult ? 'wo-win-bounce' : ''}`}
              aria-hidden="true"
              style={{ filter: spinResult ? 'drop-shadow(0 0 22px rgba(245, 158, 11, 0.65))' : 'drop-shadow(0 0 16px rgba(139, 92, 246, 0.4))' }}
            >
              <div
                className="h-full w-full overflow-hidden rounded-full"
                style={{
                  transform: `rotate(${wheelRotation + WHEEL_SEGMENT_DEG / 2}deg)`,
                  transition: spinning ? 'transform 3.4s cubic-bezier(0.12, 0.8, 0.18, 1)' : 'none',
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/portal/assets/roi-wheel.webp" alt="Daily ROI wheel" className="h-full w-full scale-[1.13] object-cover" />
              </div>
              <svg viewBox="0 0 30 22" style={{ position: 'absolute', top: -4, left: '50%', transform: 'translateX(-50%)' }} className="z-10 h-6 w-9 drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]" aria-hidden="true">
                <polygon points="15,22 2,2 28,2" fill="#f59e0b" stroke="#92400e" strokeWidth="1.5" strokeLinejoin="round" />
                <circle cx="15" cy="8" r="2.6" fill="#fff7ed" stroke="#92400e" strokeWidth="1" />
              </svg>
            </div>

            {spinResult ? (
              <div className="rixos-celebrate-pop mt-3">
                <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-violet-300">
                  You Won
                </div>
                <div className="wo-win-pulse mt-0.5 bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text text-4xl font-black text-transparent">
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
                  <p className="mt-1 text-[11px] text-violet-300">
                    Cap Overflow: ${formatUsdtTrimmed(spinResult.capResult.overflowUsdt)} USDT
                    {spinResult.capResult.cappedOut ? ' (Cap Reached)' : ''}
                  </p>
                )}
                {!isDemoSpinAccount && !spinResultCountdown.ready && (
                  <div className="mt-3">
                    <p className="flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.25em] text-purple-200/80">
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" />
                      </svg>
                      Next spin in
                    </p>
                    <p className="spin-count-text mt-1 bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text font-mono text-4xl font-black leading-none tracking-wider text-transparent sm:text-5xl">
                      {spinResultCountdown.hh}:{spinResultCountdown.mm}:{spinResultCountdown.ss}
                    </p>
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleCloseSpinPopup}
                  className="wo-celebrate-btn mt-4 flex w-full items-center justify-between rounded-full bg-gradient-to-r from-amber-300 via-yellow-500 to-amber-600 px-6 py-3.5 text-sm font-black text-amber-950 shadow-[0_12px_30px_rgba(245,158,11,0.45)] ring-1 ring-amber-200/70 transition hover:brightness-110 active:scale-[0.98]"
                >
                  <span>Continue</span>
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7" /><path d="M8 7h9v9" /></svg>
                </button>
              </div>
            ) : spinError ? (
              <div className="mt-3">
                <p className="rounded-xl border border-violet-400/40 bg-violet-500/10 px-3 py-2 text-xs text-violet-200">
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
