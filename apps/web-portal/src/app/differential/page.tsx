'use client';

import { useEffect, useState } from 'react';

interface DifferentialDashboard {
  currentRank: number;
  currentRankName: string;
  currentRoiSlabPct: string;
  firstLegBusinessUsdt: string;
  secondLegBusinessUsdt: string;
  requiredSecondLegBusinessUsdt: string;
  blockedDifferentialUsdt: string;
  totalDifferentialIncomeUsdt: string;
  totalExtraIncomeUsdt: string;
  directSameRank: { status: boolean; sameRankDirectCount: number; extraIncomeRatePct: string };
  recentEvents: Array<{
    id: string;
    incomeType: string;
    entryStatus: string;
    downlineRankName: string | null;
    downlineRoiPct: string | null;
    eligibleRoiBase: string;
    appliedDifferentialPct: string | null;
    incomeAmount: string;
    transactionDate: string;
  }>;
}

export default function DifferentialDashboardPage() {
  const [data, setData] = useState<DifferentialDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token =
      typeof window !== 'undefined'
        ? window.localStorage.getItem('accessToken') ?? window.localStorage.getItem('rixosAccessToken')
        : null;
    if (!token) {
      setError('Login required to view Differential Income dashboard.');
      return;
    }
    const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
    fetch(`${apiUrl}/differential/dashboard`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Dashboard request failed (${res.status})`);
        return (await res.json()) as DifferentialDashboard;
      })
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load dashboard.'));
  }, []);

  if (error) {
    return (
      <main className="mx-auto max-w-3xl p-8">
        <h1 className="text-2xl font-bold">DIFFERENTIAL INCOME</h1>
        <p className="mt-4 text-amber-300">{error}</p>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="mx-auto max-w-3xl p-8">
        <h1 className="text-2xl font-bold">DIFFERENTIAL INCOME</h1>
        <p className="mt-4 text-slate-300">Loading…</p>
      </main>
    );
  }

  const rows: Array<[string, string]> = [
    ['Current Rank', `${data.currentRank} — ${data.currentRankName}`],
    ['Current ROI Slab', `${data.currentRoiSlabPct}%`],
    ['First Leg Business', `$${data.firstLegBusinessUsdt}`],
    ['Second Leg Business', `$${data.secondLegBusinessUsdt}`],
    ['Required Second Leg Business', `$${data.requiredSecondLegBusinessUsdt}`],
    ['Blocked Differential', `$${data.blockedDifferentialUsdt}`],
    ['Total Differential Income', `$${data.totalDifferentialIncomeUsdt}`],
    ['Total Extra Income (Same Rank 20%)', `$${data.totalExtraIncomeUsdt}`],
    [
      'Direct Downline Same Rank',
      data.directSameRank.status
        ? `Yes (${data.directSameRank.sameRankDirectCount} direct(s))`
        : 'No',
    ],
    ['Extra Income Rate', `${data.directSameRank.extraIncomeRatePct}%`],
  ];

  return (
    <main className="mx-auto max-w-4xl p-8">
      <h1 className="text-2xl font-bold">DIFFERENTIAL INCOME</h1>
      <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-3">
            <dt className="text-sm text-slate-400">{label}</dt>
            <dd className="text-lg font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <h2 className="mt-10 text-lg font-bold">Recent Differential / Extra Income Events</h2>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-700 text-slate-400">
              <th className="py-2 pr-3">Type</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 pr-3">Downline Rank</th>
              <th className="py-2 pr-3">Eligible ROI Base</th>
              <th className="py-2 pr-3">Diff %</th>
              <th className="py-2 pr-3">Amount</th>
              <th className="py-2">Date</th>
            </tr>
          </thead>
          <tbody>
            {data.recentEvents.map((e) => (
              <tr key={e.id} className="border-b border-slate-800">
                <td className="py-2 pr-3">{e.incomeType}</td>
                <td className="py-2 pr-3">{e.entryStatus}</td>
                <td className="py-2 pr-3">{e.downlineRankName ?? '—'}</td>
                <td className="py-2 pr-3">${e.eligibleRoiBase}</td>
                <td className="py-2 pr-3">{e.appliedDifferentialPct ?? '—'}%</td>
                <td className="py-2 pr-3">${e.incomeAmount}</td>
                <td className="py-2">{new Date(e.transactionDate).toISOString().slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
