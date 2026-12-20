'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import PortalShell from '@/components/PortalShell';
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
  uplineId: string | null;
  downlineId: string | null;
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
  summaryKey: keyof Omit<IncomeSummaryRow, 'period' | 'totalIncomeUsdt'>;
  accent: string;
}> = [
  {
    type: 'PERSONAL_ROI',
    num: '1.',
    label: 'Personal Daily Spin ROI',
    summaryKey: 'personalRoiUsdt',
    accent: 'border-purple-400/50 from-purple-600/25 to-purple-950/60',
  },
  {
    type: 'DIRECT_REFERRAL',
    num: '2.',
    label: 'Direct Referral Income',
    summaryKey: 'directReferralUsdt',
    accent: 'border-purple-400/40 from-violet-600/20 to-indigo-950/60',
  },
  {
    type: 'GENERATION_LEVEL',
    num: '3.',
    label: 'Generation Level Income',
    summaryKey: 'generationLevelUsdt',
    accent: 'border-fuchsia-400/40 from-fuchsia-600/20 to-purple-950/60',
  },
  {
    type: 'EXCELLENCE_AWARD',
    num: '4.',
    label: 'Excellence Award',
    summaryKey: 'excellenceAwardUsdt',
    accent: 'border-purple-300/40 from-purple-500/20 to-purple-950/60',
  },
  {
    type: 'TEAM_BUSINESS_REWARD',
    num: '5.',
    label: 'Team Business Reward',
    summaryKey: 'teamBusinessRewardUsdt',
    accent: 'border-purple-400/40 from-purple-700/25 to-purple-950/60',
  },
  {
    type: 'DIFFERENTIAL_INCOME',
    num: '6.',
    label: 'Differential Income',
    summaryKey: 'differentialIncomeUsdt',
    accent: 'border-fuchsia-400/40 from-purple-600/25 to-fuchsia-950/50',
  },
  {
    type: 'SAME_RANK_EXTRA_20',
    num: '7.',
    label: 'Same Rank Extra (20%)',
    summaryKey: 'sameRankExtraUsdt',
    accent: 'border-purple-300/40 from-violet-500/20 to-purple-950/60',
  },
  {
    type: 'CHAMPION_POOL_PAYOUT',
    num: '8.',
    label: 'Champion Pool Payout',
    summaryKey: 'championPoolPayoutUsdt',
    accent: 'border-amber-300/40 from-amber-500/15 to-purple-950/60',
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

/** Purple gradient area chart built only from the already-loaded summary rows. */
function IncomeTrendChart({ rows, mode }: { rows: IncomeSummaryRow[]; mode: PeriodMode }) {
  const sorted = [...rows].sort((a, b) => a.period.localeCompare(b.period));
  const values = sorted.map((r) => Number(r.totalIncomeUsdt) || 0);
  if (sorted.length === 0 || values.every((v) => v === 0)) return null;
  const W = 560, H = 180, PAD = 28;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => {
    const x = sorted.length === 1 ? W / 2 : PAD + (i * (W - PAD * 2)) / (sorted.length - 1);
    const y = H - PAD - (v / max) * (H - PAD * 2);
    return [x, y] as const;
  });
  const line = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${H - PAD} L${pts[0][0].toFixed(1)},${H - PAD} Z`;
  const fmtLabel = (per: string) => {
    const d = new Date(per.length <= 7 ? `${per}-01T00:00:00` : `${per}T00:00:00`);
    return Number.isNaN(d.getTime()) ? per : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full" role="img" aria-label="Income trend chart">
      <defs>
        <linearGradient id="woTrend" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#A855F7" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#9333EA" stopOpacity="0.05" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={PAD} x2={W - PAD} y1={PAD + f * (H - PAD * 2)} y2={PAD + f * (H - PAD * 2)} stroke="rgba(192,132,252,0.15)" strokeWidth="1" />
      ))}
      <path d={area} fill="url(#woTrend)" />
      <path d={line} fill="none" stroke="#C084FC" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.5" fill="#0b0618" stroke="#C084FC" strokeWidth="2" />)}
      {[0, Math.floor((sorted.length - 1) / 2), sorted.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((i) => (
        <text key={i} x={pts[i][0]} y={H - 8} textAnchor="middle" fontSize="10" fill="#c4b5fd">{fmtLabel(sorted[i].period)}</text>
      ))}
      <title>{mode === 'daily' ? 'Daily' : 'Monthly'} income trend</title>
    </svg>
  );
}

function exportTransactionsCsv(rows: IncomeTransactionRow[]) {
  const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [
    ['Date', 'Income Type', 'Amount (USDT)', 'Status', 'Rate %', 'Eligible Base', 'Qualification', 'Member', 'Upline', 'Downline'].join(','),
    ...rows.map((r) => [r.transactionDate, r.incomeType, r.incomeAmount, r.entryStatus, r.roiPercentage, r.eligibleRoiBase, r.qualificationStatus ?? '', r.memberId, r.uplineId ?? '', r.downlineId ?? ''].map(esc).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'rixos-income-report.csv';
  a.click();
  URL.revokeObjectURL(url);
}

function IncomeReportsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialType = searchParams.get('type') ?? 'ALL';

  const [selectedType, setSelectedType] = useState<string>(initialType);
  const [periodMode, setPeriodMode] = useState<PeriodMode>('lifetime');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [summaryRows, setSummaryRows] = useState<IncomeSummaryRow[]>([]);
  const [transactions, setTransactions] = useState<IncomeTransactionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const paramType = searchParams.get('type') ?? 'ALL';
    setSelectedType(paramType);
  }, [searchParams]);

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

  const grandTotalCredited = useMemo(
    () => sumUsdt4(summaryRows.map((row) => row.totalIncomeUsdt)),
    [summaryRows],
  );

  const selectedStreamLabel = useMemo(() => {
    if (selectedType === 'ALL') return 'All 8 Income Streams';
    return STREAM_DEFS.find((s) => s.type === selectedType)?.label ?? selectedType;
  }, [selectedType]);

  const handleSelectStream = (type: string) => {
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
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[#A855F7] to-[#6B21A8] shadow-[0_0_18px_rgba(168,85,247,0.5)]">
                  <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M5 20v-6M11 20V5M17 20v-9" /></svg>
                </span>
                Income Report
              </h1>
              <p className="text-xs text-slate-300">
                Actual credited earnings from verified IncomeLedger records.
              </p>
            </div>
            <div className="wo-income-hero-total rounded-2xl px-4 py-3 text-left sm:text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                {periodMode === 'lifetime'
                  ? 'Lifetime Credited Total'
                  : fromDate || toDate
                    ? periodMode === 'monthly'
                      ? 'Monthly Filtered Total'
                      : 'Daily Filtered Total'
                    : 'All Periods Total'}
              </div>
              <div className="mt-0.5 text-2xl font-black tracking-tight text-white sm:text-3xl">
                ${formatUsdtDisplay(grandTotalCredited, 4)} USDT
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
                    : 'border border-purple-500/30 bg-[#120d24] text-slate-300 hover:text-white'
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
                  className="rounded-lg border border-purple-500/30 bg-[#120d24] px-2.5 py-1 text-xs text-slate-200"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  aria-label="To date"
                  className="rounded-lg border border-purple-500/30 bg-[#120d24] px-2.5 py-1 text-xs text-slate-200"
                />
              </div>
            )}
          </div>
        </section>

        {(summaryRows.length > 0) && (
          <section className="wo-income-card rixos-glass rounded-3xl p-4" aria-label="Income trend">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 text-[#C084FC]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 17 5-6 4 3 7-8" /><path d="M14 6h6v6" /></svg>
                Income Trend
              </h2>
              <span className="rounded-full border border-purple-400/40 bg-purple-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#C084FC]">
                {periodMode === 'daily' ? 'Daily' : 'Monthly'}
              </span>
            </div>
            <IncomeTrendChart rows={summaryRows} mode={periodMode} />
          </section>
        )}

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

        {/* All 8 Separate Income Stream Cards */}
        <section className="rixos-glass rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">Select Income Stream</h2>
            <button
              type="button"
              onClick={() => handleSelectStream('ALL')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                selectedType === 'ALL'
                  ? 'bg-fuchsia-500/25 text-fuchsia-200'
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
                  } ${active ? 'ring-2 ring-fuchsia-400' : 'opacity-90 hover:opacity-100'}`}
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-purple-500/20 text-[#C084FC]">
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{STREAM_ICONS[stream.type]}</svg>
                  </span>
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
                      <td className="py-2 text-right font-bold text-fuchsia-300">
                        ${formatUsdtDisplay(row.totalIncomeUsdt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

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
              {transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 sm:flex-row sm:items-center"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-purple-500/18 text-[#C084FC]">
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{STREAM_ICONS[tx.incomeType] ?? STREAM_ICONS.PERSONAL_ROI}</svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-white">{tx.incomeType}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          tx.entryStatus === 'CREDITED'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : tx.entryStatus === 'BLOCKED'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {tx.entryStatus === 'CREDITED' ? 'Completed' : tx.entryStatus}
                      </span>
                      {tx.rankName && (
                        <span className="text-[10px] text-purple-300">{tx.rankName}</span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      {new Date(tx.transactionDate).toLocaleString()} · Base: $
                      {formatUsdtDisplay(tx.eligibleRoiBase)} · Rate: {tx.roiPercentage}%
                      {tx.qualificationStatus ? ` · ${tx.qualificationStatus}` : ''}
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 text-[10px] text-slate-500">
                      <span>Member: {tx.memberId ?? '—'}</span>
                      <span>Upline: {tx.uplineId ?? '—'}</span>
                      <span>Downline: {tx.downlineId ?? '—'}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`text-sm font-extrabold ${tx.entryStatus === 'CREDITED' ? 'text-[#10B981]' : 'text-white'}`}>
                      {tx.entryStatus === 'CREDITED' ? '+' : ''}$
                      {formatUsdtDisplay(tx.incomeAmount, 4)} USDT
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </PortalShell>
  );
}

export default function MemberIncomeReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-slate-300">
          Loading Income Reports…
        </div>
      }
    >
      <IncomeReportsContent />
    </Suspense>
  );
}
