'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import PortalShell from '@/components/PortalShell';
import MemberHumanIcon from '@/components/MemberHumanIcon';
import { apiFetch, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';

type PeriodMode = 'lifetime' | 'monthly' | 'daily';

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

interface IncomeTransactionRow {
  id: string;
  memberId: string;
  memberUsername?: string | null;
  memberReferralCode?: string | null;
  uplineId: string | null;
  uplineUsername?: string | null;
  uplineReferralCode?: string | null;
  downlineId: string | null;
  downlineUsername?: string | null;
  downlineReferralCode?: string | null;
  memberGender?: string | null;
  memberProfilePhotoUrl?: string | null;
  downlineGender?: string | null;
  downlineProfilePhotoUrl?: string | null;
  rankName: string | null;
  roiPercentage: string;
  eligibleRoiBase: string;
  incomeType: string;
  incomeAmount: string;
  entryStatus: 'CREDITED' | 'BLOCKED' | 'REVERSED' | string;
  qualificationStatus: string | null;
  transactionDate: string;
}

const STREAM_DEFS: Array<{
  type: string;
  num: string;
  label: string;
  img: string;
  summaryKey: keyof Omit<IncomeSummaryRow, 'period' | 'totalIncomeUsdt'>;
  accent: string;
}> = [
  {
    type: 'PERSONAL_ROI',
    img: '/portal/assets/icon-bar-chart.png',
    num: '1.',
    label: 'Personal Daily Spin ROI',
    summaryKey: 'personalRoiUsdt',
    accent: 'border-white/10 bg-white/[0.04]',
  },
  {
    type: 'DIRECT_REFERRAL',
    img: '/portal/assets/icon-handshake.png',
    num: '2.',
    label: 'Direct Referral Income',
    summaryKey: 'directReferralUsdt',
    accent: 'border-white/10 bg-white/[0.04]',
  },
  {
    type: 'GENERATION_LEVEL',
    img: '/portal/assets/icon-group.png',
    num: '3.',
    label: 'Generation Level Income',
    summaryKey: 'generationLevelUsdt',
    accent: 'border-white/10 bg-white/[0.04]',
  },
  {
    type: 'EXCELLENCE_AWARD',
    img: '/portal/assets/icon-medal.png',
    num: '4.',
    label: 'Excellence Award',
    summaryKey: 'excellenceAwardUsdt',
    accent: 'border-white/10 bg-white/[0.04]',
  },
  {
    type: 'TEAM_BUSINESS_REWARD',
    img: '/portal/assets/icon-gift.png',
    num: '5.',
    label: 'Team Business Reward',
    summaryKey: 'teamBusinessRewardUsdt',
    accent: 'border-white/10 bg-white/[0.04]',
  },
  {
    type: 'DIFFERENTIAL_INCOME',
    img: '/portal/assets/icon-percentage.png',
    num: '6.',
    label: 'Differential Income',
    summaryKey: 'differentialIncomeUsdt',
    accent: 'border-white/10 bg-white/[0.04]',
  },
  {
    type: 'SAME_RANK_EXTRA_20',
    img: '/portal/assets/icon-crown.png',
    num: '7.',
    label: 'Same Rank Extra (20%)',
    summaryKey: 'sameRankExtraUsdt',
    accent: 'border-white/10 bg-white/[0.04]',
  },
  {
    type: 'CHAMPION_POOL_PAYOUT',
    img: '/portal/assets/icon-trophy.png',
    num: '8.',
    label: 'Champion Pool Payout',
    summaryKey: 'championPoolPayoutUsdt',
    accent: 'border-white/10 bg-white/[0.04]',
  },
];


const STREAM_ICONS: Record<string, React.ReactNode> = {
  PERSONAL_ROI: <><path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5" /></>,
  DIRECT_REFERRAL: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  GENERATION_LEVEL: <><circle cx="12" cy="5" r="2.5" /><circle cx="5" cy="19" r="2.5" /><circle cx="19" cy="19" r="2.5" /><path d="M12 7.5v3M12 10.5 6.2 16.8M12 10.5l5.8 6.3" /></>,
  EXCELLENCE_AWARD: <><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9L12 3.5z" /></>,
  TEAM_BUSINESS_REWARD: <><rect x="3" y="8" width="18" height="13" rx="2" /><path d="M12 8v13M3 12.5h18M7.5 8a2.5 2.5 0 0 1 2.5-2.5c1.4 0 2 1.2 2 2.5m0 0c0-1.3.6-2.5 2-2.5A2.5 2.5 0 0 1 16.5 8" /></>,
  DIFFERENTIAL_INCOME: <><path d="m12 3 9 5-9 5-9-5 9-5z" /><path d="m3 13 9 5 9-5" /></>,
  SAME_RANK_EXTRA_20: <><path d="M4 17.5 5 8l4.2 3.6L12 5.5l2.8 6.1L19 8l1 9.5H4z" /><path d="M5 20.5h14" /></>,
  CHAMPION_POOL_PAYOUT: <><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M7 6H4a2 2 0 0 0 0 4h3M17 6h3a2 2 0 0 1 0 4h-3" /></>,
};

function exportTransactionsCsv(rows: IncomeTransactionRow[]) {
  const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [
    ['Date', 'Income Type', 'Amount (USDT)', 'Status', 'Rate %', 'Eligible Base', 'Qualification', 'Member', 'Upline', 'Downline'].join(','),
    ...rows.map((r) => [r.transactionDate, r.incomeType, r.incomeAmount, r.entryStatus, r.roiPercentage, r.eligibleRoiBase, r.qualificationStatus ?? '', r.memberUsername ?? r.memberId, r.uplineUsername ?? r.uplineId ?? '', r.downlineUsername ?? r.downlineId ?? ''].map(esc).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'rixos-income-report.csv';
  a.click();
  URL.revokeObjectURL(url);
}

interface ExcellencePairRow {
  id: string;
  packagePlanName: string;
  packageAmountUsdt: string;
  firstDirect: { userId: string; username: string; gender?: string | null; profilePhotoUrl?: string | null };
  secondDirect: { userId: string; username: string; gender?: string | null; profilePhotoUrl?: string | null };
  rewardAmountUsdt: string;
  matchedAt: string;
  leftBusinessUsdt: string;
  rightBusinessUsdt: string;
  matchedBusinessUsdt: string;
  incomePct: string;
  creditedAmountUsdt: string | null;
  status: string;
}

const PAIRS_PAGE_SIZE = 10;

function pairStatusBadge(status: string) {
  const styles: Record<string, string> = {
    CREDITED: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300',
    BLOCKED: 'border-violet-400/50 bg-violet-500/15 text-violet-300',
    REVERSED: 'border-rose-400/50 bg-rose-500/15 text-rose-300',
  };
  return styles[status] ?? 'border-slate-400/40 bg-slate-500/15 text-slate-300';
}

function ExcellencePairsHistory() {
  const [pairs, setPairs] = useState<ExcellencePairRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const fetchPage = useCallback(
    async (skipToUse: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ take: String(PAIRS_PAGE_SIZE), skip: String(skipToUse) });
        const q = search.trim();
        if (q) params.set('q', q);
        if (fromDate) params.set('from', new Date(`${fromDate}T00:00:00.000Z`).toISOString());
        if (toDate) params.set('to', `${toDate}T23:59:59.999Z`);
        const res = await apiFetch<ExcellencePairRow[]>(`/excellence/pairs?${params.toString()}`);
        const rows = Array.isArray(res) ? res : [];
        setPairs((prev) => (append ? [...prev, ...rows] : rows));
        setHasMore(rows.length === PAIRS_PAGE_SIZE);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load pair matches.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [search, fromDate, toDate],
  );

  useEffect(() => {
    const timer = setTimeout(() => void fetchPage(0, false), 300);
    return () => clearTimeout(timer);
  }, [fetchPage, reloadKey]);

  const statusLabel = (status: string) =>
    status === 'CREDITED' ? 'Credited' : status === 'BLOCKED' ? 'Blocked' : status === 'REVERSED' ? 'Reversed' : 'Pending';

  return (
    <section className="rounded-2xl border border-violet-400/25 bg-[#0d0817] p-4" aria-label="Excellence pair matching history">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wider text-violet-200">Pair Matching History</h2>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Every Excellence pair you earned from — {pairs.length} match{pairs.length === 1 ? '' : 'es'} shown
          </p>
        </div>
        <span className="rounded-full border border-violet-400/40 bg-violet-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-300">
          Excellence Award
        </span>
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by Match ID…"
          aria-label="Search pair matches by Match ID"
          className="w-full flex-1 rounded-xl border border-purple-400/30 bg-[#150b28] px-3.5 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-violet-400"
        />
        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          aria-label="Pair matches from date"
          className="rounded-xl border border-purple-400/30 bg-[#150b28] px-2.5 py-2 text-xs text-slate-200"
        />
        <span className="text-xs text-slate-500">to</span>
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          aria-label="Pair matches to date"
          className="rounded-xl border border-purple-400/30 bg-[#150b28] px-2.5 py-2 text-xs text-slate-200"
        />
      </div>

      {loading ? (
        <div className="mt-4 space-y-2.5" aria-label="Loading pair matches">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-purple-500/10" />
          ))}
        </div>
      ) : error ? (
        <div className="mt-4 rounded-2xl border border-rose-400/40 bg-rose-500/10 px-4 py-5 text-center" role="alert">
          <p className="text-sm font-bold text-rose-200">Failed to load pair matches</p>
          <p className="mt-1 text-xs text-rose-200/70">{error}</p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="mt-3 rounded-xl bg-gradient-to-r from-violet-600 to-violet-600 px-4 py-2 text-xs font-black uppercase tracking-wider text-white transition hover:brightness-110 active:scale-[0.98]"
          >
            Retry
          </button>
        </div>
      ) : pairs.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-violet-400/30 bg-[#150b28] px-4 py-8 text-center">
          <svg viewBox="0 0 24 24" className="mx-auto h-12 w-12 text-violet-300/70" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 0 1-2 4h-1" />
          </svg>
          <p className="mt-2 text-sm font-bold text-white">No pair matches yet</p>
          <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-slate-400">
            A pair forms when two different directs activate the same plan within 24 hours. Your matches will appear here with full details.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-4 space-y-2.5">
            {pairs.map((pair) => (
              <article key={pair.id} className="rounded-2xl border border-purple-400/25 bg-[#150b28] p-3.5 transition hover:border-violet-400/40">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-mono text-[11px] font-semibold text-slate-400" title={pair.id}>
                    Match <span className="text-purple-200">{pair.id.slice(0, 13)}…</span>
                  </span>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${pairStatusBadge(pair.status)}`}>
                    {statusLabel(pair.status)}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  {new Date(pair.matchedAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · {pair.packagePlanName}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-purple-400/20 bg-[#0d0817] px-3 py-2">
                    <div className="truncate text-[10px] font-bold uppercase tracking-wider text-purple-300">1st Direct Business</div>
                    <div className="mt-1 flex min-w-0 items-center gap-1.5"><MemberHumanIcon gender={pair.firstDirect.gender} photoUrl={pair.firstDirect.profilePhotoUrl} className="h-7 w-7 shrink-0" /><span className="truncate text-xs font-bold text-white">{pair.firstDirect.username}</span></div>
                    <div className="text-sm font-black text-white">${formatUsdtDisplay(pair.leftBusinessUsdt)}</div>
                  </div>
                  <div className="rounded-xl border border-purple-400/20 bg-[#0d0817] px-3 py-2">
                    <div className="truncate text-[10px] font-bold uppercase tracking-wider text-violet-300">2nd Direct Business</div>
                    <div className="mt-1 flex min-w-0 items-center gap-1.5"><MemberHumanIcon gender={pair.secondDirect.gender} photoUrl={pair.secondDirect.profilePhotoUrl} className="h-7 w-7 shrink-0" /><span className="truncate text-xs font-bold text-white">{pair.secondDirect.username}</span></div>
                    <div className="text-sm font-black text-white">${formatUsdtDisplay(pair.rightBusinessUsdt)}</div>
                  </div>
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-xl border border-purple-400/20 bg-[#0d0817] px-2 py-2">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Matched Business</div>
                    <div className="mt-0.5 truncate text-xs font-black text-white">${formatUsdtDisplay(pair.matchedBusinessUsdt)}</div>
                  </div>
                  <div className="rounded-xl border border-purple-400/20 bg-[#0d0817] px-2 py-2">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Income Rate</div>
                    <div className="mt-0.5 truncate text-xs font-black text-purple-200">{pair.incomePct}%</div>
                  </div>
                  <div className="rounded-xl border border-violet-400/30 bg-violet-500/10 px-2 py-2">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-violet-300">Pair Income</div>
                    <div className="mt-0.5 truncate text-xs font-black text-violet-200">
                      ${formatUsdtDisplay(pair.creditedAmountUsdt ?? pair.rewardAmountUsdt)}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {hasMore && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void fetchPage(pairs.length, true)}
              className="mt-4 w-full rounded-xl bg-gradient-to-r from-violet-600 to-violet-600 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
            >
              {loadingMore ? 'Loading…' : 'Load More Matches'}
            </button>
          )}
        </>
      )}
    </section>
  );
}

/** Per-income separate pages: /dashboard/income/<slug> shows only that stream. */
export const INCOME_STREAM_SLUGS: Record<string, string> = {
  roi: 'PERSONAL_ROI',
  direct: 'DIRECT_REFERRAL',
  level: 'GENERATION_LEVEL',
  excellence: 'EXCELLENCE_AWARD',
  differential: 'DIFFERENTIAL_INCOME',
  'same-rank': 'SAME_RANK_EXTRA_20',
  'team-reward': 'TEAM_BUSINESS_REWARD',
  'champion-pool': 'CHAMPION_POOL_PAYOUT',
};

export function IncomeReportsContent({ fixedType }: { fixedType?: string } = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialType = fixedType ?? searchParams.get('type') ?? 'ALL';

  const [selectedType, setSelectedType] = useState<string>(initialType);
  const [periodMode, setPeriodMode] = useState<PeriodMode>('lifetime');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [summaryRows, setSummaryRows] = useState<IncomeSummaryRow[]>([]);
  const [transactions, setTransactions] = useState<IncomeTransactionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (fixedType) {
      setSelectedType(fixedType);
      return;
    }
    const paramType = searchParams.get('type') ?? 'ALL';
    setSelectedType(paramType);
  }, [searchParams, fixedType]);

  const formatUserLabel = (username?: string | null, referralCode?: string | null, id?: string | null) =>
    username ? `${username}${referralCode ? ` (${referralCode})` : ''}` : id ? `${id.slice(0, 8)}…` : '—';

  const loadIncomeData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const apiPeriod = periodMode === 'daily' ? 'daily' : 'monthly';
      const summaryParams = new URLSearchParams({ period: apiPeriod });
      const txParams = new URLSearchParams();

      if (periodMode !== 'lifetime') {
        if (fromDate) {
          summaryParams.set('from', fromDate);
          txParams.set('from', fromDate);
        }
        if (toDate) {
          // Include the ENTIRE selected end date (UTC): use its end-of-day
          // timestamp 23:59:59.999Z with the backend's inclusive `lte` bound.
          // (Next-day midnight would wrongly include next-day transactions.)
          const toEndOfDayUtc = `${toDate}T23:59:59.999Z`;
          summaryParams.set('to', toEndOfDayUtc);
          txParams.set('to', toEndOfDayUtc);
        }
      }
      if (selectedType !== 'ALL') {
        txParams.set('type', selectedType);
      }

      const [sumRes, txRes] = await Promise.all([
        apiFetch<IncomeSummaryRow[]>(`/income-reports/summary?${summaryParams.toString()}`),
        apiFetch<IncomeTransactionRow[]>(
          `/income-reports/transactions${txParams.toString() ? `?${txParams.toString()}` : ''}`,
        ),
      ]);

      setSummaryRows(Array.isArray(sumRes) ? sumRes : []);
      setTransactions(Array.isArray(txRes) ? txRes : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load income reports.');
    } finally {
      setLoading(false);
    }
  }, [fromDate, periodMode, selectedType, toDate]);

  useEffect(() => {
    void loadIncomeData();
  }, [loadIncomeData]);

  const streamTotals = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of STREAM_DEFS) {
      map[s.type] = sumUsdt4(summaryRows.map((row) => row[s.summaryKey]));
    }
    return map;
  }, [summaryRows]);

  const maxStreamTotal = useMemo(
    () => Math.max(0, ...Object.values(streamTotals).map((v) => Number(v) || 0)),
    [streamTotals],
  );

  const grandTotalCredited = useMemo(
    () => sumUsdt4(summaryRows.map((row) => row.totalIncomeUsdt)),
    [summaryRows],
  );

  // Hero total must follow the selected stream: All = combined total,
  // a specific stream = only that stream's total (never the combined sum).
  const heroTotalCredited = useMemo(
    () => (selectedType === 'ALL' ? grandTotalCredited : (streamTotals[selectedType] ?? '0')),
    [selectedType, grandTotalCredited, streamTotals],
  );
  const heroTotalLabel = useMemo(() => {
    const periodLabel =
      periodMode === 'lifetime'
        ? 'Lifetime Credited Total'
        : fromDate || toDate
          ? periodMode === 'monthly'
            ? 'Monthly Filtered Total'
            : 'Daily Filtered Total'
          : 'All Periods Total';
    if (selectedType === 'ALL') return periodLabel;
    const streamLabel = STREAM_DEFS.find((s) => s.type === selectedType)?.label ?? selectedType;
    return `${streamLabel} Total`;
  }, [selectedType, periodMode, fromDate, toDate]);

  const selectedStreamLabel = useMemo(() => {
    if (selectedType === 'ALL') return 'All 8 Income Streams';
    return STREAM_DEFS.find((s) => s.type === selectedType)?.label ?? selectedType;
  }, [selectedType]);

  const handleSelectStream = (type: string) => {
    if (fixedType) return;
    setSelectedType(type);
    router.replace(type === 'ALL' ? '/dashboard/income' : `/dashboard/income?type=${type}`);
  };

  return (
    <PortalShell>
      <div className="space-y-4">
        {/* Header & Period Filters */}
        <section className="wo-income-hero rixos-glass relative overflow-hidden rounded-3xl p-4 sm:p-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h1 className="flex items-center gap-2.5 text-lg font-extrabold text-white sm:text-xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/portal/assets/icon-bar-chart.png" alt="" className="h-11 w-11 shrink-0 object-contain" />
                {fixedType ? `${selectedStreamLabel} Report` : 'Income Report'}
              </h1>
              <p className="text-xs text-slate-300">
                Actual credited earnings from verified IncomeLedger records.
              </p>
            </div>
            <div className="wo-income-hero-total rounded-2xl px-4 py-3 text-left sm:text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                {heroTotalLabel}
              </div>
              <div className="mt-0.5 text-2xl font-black tracking-tight text-white sm:text-3xl">
                ${formatUsdtDisplay(heroTotalCredited, 4)} USDT
              </div>
              <div className="mt-0.5 text-[10px] font-semibold text-[#C084FC]">USDT (BEP-20)</div>
            </div>
          </div>

          {/* Daily / Monthly / Lifetime Filter Bar */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'lifetime', label: 'Lifetime' },
                { id: 'monthly', label: 'Monthly' },
                { id: 'daily', label: 'Daily' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriodMode(tab.id)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  periodMode === tab.id
                    ? 'wo-income-tab-active text-white shadow-md shadow-purple-500/30'
                    : 'border border-white/15 bg-white/5 text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => exportTransactionsCsv(transactions)}
              disabled={transactions.length === 0}
              className="wo-income-export ml-auto inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m0 0 4.5-4.5M12 15 7.5 10.5M4 20h16" /></svg>
              Export CSV
            </button>

            {periodMode !== 'lifetime' && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  aria-label="From date"
                  className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs text-slate-200"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  aria-label="To date"
                  className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs text-slate-200"
                />
              </div>
            )}
          </div>
        </section>

        {error && (
          <div className="wo-income-card rounded-3xl p-6 text-center" role="alert">
            <svg viewBox="0 0 24 24" className="mx-auto h-12 w-12 text-rose-400" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3zM12 10v4.5M12 17.5h.01" /></svg>
            <h2 className="mt-2 text-sm font-black text-white">Failed to Load Data</h2>
            <p className="mx-auto mt-1 max-w-xs text-xs text-slate-400">{error}</p>
            <button
              type="button"
              onClick={() => void loadIncomeData()}
              className="wo-income-tab-active mt-4 inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white transition hover:brightness-110 active:scale-[0.98]"
            >
              Retry
            </button>
          </div>
        )}

        {/* Income by stream — graphic bars (tap to open that stream on the combined page) */}
        <section className="rixos-glass rounded-3xl p-4 sm:p-5" aria-label="Income by stream">
          <h2 className="text-sm font-bold text-white">Income by Stream</h2>
          <div className="mt-3 space-y-2.5">
            {STREAM_DEFS.map((s) => {
              const amt = Number(streamTotals[s.type] ?? 0) || 0;
              const pct = maxStreamTotal > 0 ? (amt / maxStreamTotal) * 100 : 0;
              const isActive = selectedType === s.type;
              return (
                <button
                  key={s.type}
                  type="button"
                  onClick={() => handleSelectStream(s.type)}
                  className="group flex w-full items-center gap-2.5 text-left"
                  aria-label={`${s.label}: $${formatUsdtDisplay(streamTotals[s.type] ?? '0')}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.img} alt="" className="h-7 w-7 shrink-0 object-contain" />
                  <span className="hidden w-32 shrink-0 truncate text-[10px] font-bold uppercase tracking-wide text-slate-400 group-hover:text-white sm:block">
                    {s.label}
                  </span>
                  <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/10">
                    <span
                      className={`block h-full rounded-full transition-all duration-700 ${isActive ? 'bg-white' : 'bg-gradient-to-r from-violet-500 to-indigo-400'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </span>
                  <span className="w-20 shrink-0 text-right text-[11px] font-black text-white">
                    ${formatUsdtDisplay(streamTotals[s.type] ?? '0')}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* All 8 Separate Income Stream Cards (combined page only; per-income
            pages are standalone lists for a single stream) */}
        {!fixedType && (
        <section className="rixos-glass rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">Select Income Stream</h2>
            <button
              type="button"
              onClick={() => handleSelectStream('ALL')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                selectedType === 'ALL'
                  ? 'bg-violet-500/25 text-violet-200'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Show All 8
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {STREAM_DEFS.map((stream) => {
              const active = selectedType === stream.type;
              return (
                <button
                  key={stream.type}
                  type="button"
                  onClick={() => handleSelectStream(stream.type)}
                  className={`flex flex-col justify-between rounded-xl border bg-gradient-to-br p-3 text-left transition ${
                    stream.accent
                  } ${active ? 'ring-2 ring-white' : 'opacity-90 hover:opacity-100'}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={stream.img} alt="" className="h-11 w-11 object-contain" />
                  <div className="mt-2 text-[11px] font-semibold leading-tight text-slate-200">
                    {stream.num} {stream.label}
                  </div>
                  <div className="mt-2 text-sm font-extrabold text-white">
                    ${formatUsdtDisplay(streamTotals[stream.type] ?? '0.0000')}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
        )}

        {/* Period Breakdown Table (Daily / Monthly) */}
        {periodMode !== 'lifetime' && summaryRows.length > 0 && (
          <section className="rixos-glass rounded-2xl p-4">
            <h2 className="mb-3 text-sm font-bold text-white">
              {periodMode === 'daily' ? 'Daily Breakdown' : 'Monthly Breakdown'}
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-purple-500/25 text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Period</th>
                    <th className="py-2 pr-3">ROI</th>
                    <th className="py-2 pr-3">Direct</th>
                    <th className="py-2 pr-3">Gen</th>
                    <th className="py-2 pr-3">Excel</th>
                    <th className="py-2 pr-3">Team</th>
                    <th className="py-2 pr-3">Diff</th>
                    <th className="py-2 pr-3">20% Extra</th>
                    <th className="py-2 pr-3">Pool</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-purple-500/15 text-slate-200">
                  {summaryRows.map((row) => (
                    <tr key={row.period}>
                      <td className="py-2 pr-3 font-mono">{row.period}</td>
                      <td className="py-2 pr-3">${formatUsdtDisplay(row.personalRoiUsdt)}</td>
                      <td className="py-2 pr-3">${formatUsdtDisplay(row.directReferralUsdt)}</td>
                      <td className="py-2 pr-3">${formatUsdtDisplay(row.generationLevelUsdt)}</td>
                      <td className="py-2 pr-3">${formatUsdtDisplay(row.excellenceAwardUsdt)}</td>
                      <td className="py-2 pr-3">${formatUsdtDisplay(row.teamBusinessRewardUsdt)}</td>
                      <td className="py-2 pr-3">${formatUsdtDisplay(row.differentialIncomeUsdt)}</td>
                      <td className="py-2 pr-3">${formatUsdtDisplay(row.sameRankExtraUsdt)}</td>
                      <td className="py-2 pr-3">${formatUsdtDisplay(row.championPoolPayoutUsdt)}</td>
                      <td className="py-2 text-right font-bold text-violet-300">
                        ${formatUsdtDisplay(row.totalIncomeUsdt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {selectedType === 'EXCELLENCE_AWARD' && <ExcellencePairsHistory />}

        {/* Detailed Transaction History */}
        <section className="rixos-glass rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">
              Transaction History — {selectedStreamLabel}
            </h2>
            <span className="text-[11px] text-slate-400">
              {transactions.length} record{transactions.length === 1 ? '' : 's'}
            </span>
          </div>

          {loading ? (
            <div className="space-y-2.5" aria-label="Loading income records">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3 rounded-2xl border border-purple-500/20 bg-black/40 p-3">
                  <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-purple-500/20" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-2/5 animate-pulse rounded bg-purple-500/20" />
                    <div className="h-2.5 w-3/5 animate-pulse rounded bg-purple-500/10" />
                  </div>
                  <div className="h-4 w-16 animate-pulse rounded bg-purple-500/20" />
                </div>
              ))}
            </div>
          ) : transactions.length === 0 ? (
            <div className="rounded-2xl border border-purple-500/25 bg-black/40 p-8 text-center">
              <svg viewBox="0 0 24 24" className="mx-auto h-14 w-14 text-[#C084FC]" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 13h18l-1.8 8H4.8L3 13z" /><path d="M12 13v-1.5M5.5 10 6 4h12l.5 6" /><path d="M9.5 17.5h5" /></svg>
              <h3 className="mt-3 text-sm font-black text-white">No Income Data Found</h3>
              <p className="mx-auto mt-1 max-w-xs text-xs text-slate-400">There are no income records for the selected period.</p>
              <button
                type="button"
                onClick={() => { setFromDate(''); setToDate(''); setPeriodMode('lifetime'); }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-[#A855F7]/60 bg-purple-500/15 px-4 py-2 text-xs font-bold text-[#e9d5ff] transition hover:bg-purple-500/25 active:scale-[0.98]"
              >
                Change Date Range
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {transactions.map((tx) => {
                const streamLabel =
                  STREAM_DEFS.find((d) => d.type === tx.incomeType)?.label ?? tx.incomeType;
                // Who this income actually came FROM, so the member can see
                // exactly whose business generated the credit: direct income
                // comes from the direct (downline) member, personal ROI from
                // the member's own package, champion payout from the pool.
                const isOwnPackage = tx.incomeType === 'PERSONAL_ROI';
                const isPoolPayout = tx.incomeType === 'CHAMPION_POOL_PAYOUT';
                const sourceCaption = isOwnPackage
                  ? 'From your own package'
                  : isPoolPayout
                    ? 'Paid from'
                    : tx.incomeType === 'DIRECT_REFERRAL'
                      ? 'From your Direct member'
                      : 'From team member';
                const sourceName = isPoolPayout
                  ? 'Champion Pool'
                  : isOwnPackage
                    ? formatUserLabel(tx.memberUsername, tx.memberReferralCode, tx.memberId)
                    : formatUserLabel(tx.downlineUsername, tx.downlineReferralCode, tx.downlineId);
                const sourceCode = isOwnPackage
                  ? tx.memberReferralCode
                  : isPoolPayout
                    ? null
                    : tx.downlineReferralCode;
                const sourceGender = isOwnPackage ? tx.memberGender : tx.downlineGender;
                const sourcePhoto = isOwnPackage ? tx.memberProfilePhotoUrl : tx.downlineProfilePhotoUrl;
                return (
                <div
                  key={tx.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 sm:flex-row sm:items-center"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={STREAM_DEFS.find((d) => d.type === tx.incomeType)?.img ?? '/portal/assets/icon-bar-chart.png'} alt="" className="h-10 w-10 shrink-0 object-contain" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-white">{streamLabel}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          tx.entryStatus === 'CREDITED'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : tx.entryStatus === 'BLOCKED'
                              ? 'bg-violet-500/20 text-violet-300'
                              : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {tx.entryStatus === 'CREDITED' ? 'Completed' : tx.entryStatus}
                      </span>
                      {tx.rankName && (
                        <span className="text-[10px] text-purple-300">{tx.rankName}</span>
                      )}
                    </div>
                    <div className="mt-1.5 flex min-w-0 items-center gap-2">
                      {isPoolPayout ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src="/portal/assets/icon-trophy.png" alt="" className="h-8 w-8 shrink-0 object-contain" aria-hidden="true" />
                      ) : (
                        <MemberHumanIcon gender={sourceGender} photoUrl={sourcePhoto} className="h-8 w-8 shrink-0" />
                      )}
                      <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        {sourceCaption}:
                      </span>
                      <span className="truncate text-[13px] font-extrabold text-white">
                        {isPoolPayout ? 'Champion Pool' : sourceName}
                      </span>
                      {sourceCode && (
                        <span className="shrink-0 rounded border border-violet-400/40 bg-violet-500/15 px-1.5 py-0.5 text-[9px] font-bold text-violet-200">
                          {sourceCode}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      {new Date(tx.transactionDate).toLocaleString()} · Base: $
                      {formatUsdtDisplay(tx.eligibleRoiBase)} · Rate: {tx.roiPercentage}%
                      {tx.qualificationStatus ? ` · ${tx.qualificationStatus}` : ''}
                    </div>
                    {tx.uplineUsername && (
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        Upline: {formatUserLabel(tx.uplineUsername, tx.uplineReferralCode, tx.uplineId)}
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className={`text-sm font-extrabold ${tx.entryStatus === 'CREDITED' ? 'text-[#10B981]' : 'text-white'}`}>
                      {tx.entryStatus === 'CREDITED' ? '+' : ''}$
                      {formatUsdtDisplay(tx.incomeAmount, 4)} USDT
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </PortalShell>
  );
}
