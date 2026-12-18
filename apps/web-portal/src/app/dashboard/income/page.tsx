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
    accent: 'border-fuchsia-400/50 from-violet-600/30 to-fuchsia-900/30',
  },
  {
    type: 'DIRECT_REFERRAL',
    num: '2.',
    label: 'Direct Referral Income',
    summaryKey: 'directReferralUsdt',
    accent: 'border-sky-400/40 from-sky-600/20 to-blue-950/35',
  },
  {
    type: 'GENERATION_LEVEL',
    num: '3.',
    label: 'Generation Level Income',
    summaryKey: 'generationLevelUsdt',
    accent: 'border-purple-400/40 from-purple-600/20 to-indigo-950/35',
  },
  {
    type: 'EXCELLENCE_AWARD',
    num: '4.',
    label: 'Excellence Award',
    summaryKey: 'excellenceAwardUsdt',
    accent: 'border-amber-400/40 from-amber-500/20 to-orange-950/30',
  },
  {
    type: 'TEAM_BUSINESS_REWARD',
    num: '5.',
    label: 'Team Business Reward',
    summaryKey: 'teamBusinessRewardUsdt',
    accent: 'border-emerald-400/40 from-emerald-600/20 to-teal-950/30',
  },
  {
    type: 'DIFFERENTIAL_INCOME',
    num: '6.',
    label: 'Differential Income',
    summaryKey: 'differentialIncomeUsdt',
    accent: 'border-pink-400/40 from-pink-600/20 to-purple-950/35',
  },
  {
    type: 'SAME_RANK_EXTRA_20',
    num: '7.',
    label: 'Same Rank Extra (20%)',
    summaryKey: 'sameRankExtraUsdt',
    accent: 'border-orange-400/40 from-orange-500/20 to-amber-950/30',
  },
  {
    type: 'CHAMPION_POOL_PAYOUT',
    num: '8.',
    label: 'Champion Pool Payout',
    summaryKey: 'championPoolPayoutUsdt',
    accent: 'border-yellow-400/40 from-yellow-500/20 to-amber-950/30',
  },
];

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
        <section className="rixos-glass rounded-2xl p-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h1 className="text-lg font-extrabold text-white sm:text-xl">
                Income Reports (8 Streams)
              </h1>
              <p className="text-xs text-slate-300">
                Actual credited earnings from verified IncomeLedger records.
              </p>
            </div>
            <div className="rounded-xl border border-fuchsia-400/40 bg-[#140e29] px-3.5 py-2 text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                {periodMode === 'lifetime'
                  ? 'Lifetime Credited Total'
                  : fromDate || toDate
                    ? periodMode === 'monthly'
                      ? 'Monthly Filtered Total'
                      : 'Daily Filtered Total'
                    : 'All Periods Total'}
              </div>
              <div className="text-lg font-black text-fuchsia-300">
                ${formatUsdtDisplay(grandTotalCredited, 4)} USDT
              </div>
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
                    ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-md shadow-purple-500/30'
                    : 'border border-purple-500/30 bg-[#120d24] text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}

            {periodMode !== 'lifetime' && (
              <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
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

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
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
                  <div className="text-[11px] font-semibold leading-tight text-slate-200">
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
            <p className="py-6 text-center text-xs text-slate-300">
              Loading income ledger records…
            </p>
          ) : transactions.length === 0 ? (
            <div className="rounded-xl border border-purple-500/20 bg-[#120d24]/70 p-6 text-center text-xs text-slate-400">
              No income ledger entries found for this filter.
            </div>
          ) : (
            <div className="space-y-2.5">
              {transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 sm:flex-row sm:items-center"
                >
                  <div>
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
                        {tx.entryStatus}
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
                    <div className="text-sm font-extrabold text-white">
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
