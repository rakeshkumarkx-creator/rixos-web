'use client';

import { useCallback, useEffect, useState } from 'react';

interface RankLeaderInfo {
  userId: string;
  email: string;
  differentialRankId: number;
  rankName: string;
  cumulativeLegBusinessUsdt: string;
  frozenAt?: string | null;
  isFrozen?: boolean;
}

interface PoolDistributionItem {
  cycleId: string;
  cycleNumber: number;
  totalCollectedUsdt: string;
  startedAt: string | null;
  endsAt: string | null;
  frozenAt: string | null;
  releasedAt: string | null;
  releasedByAdminId: string | null;
  winner: {
    userId: string;
    email: string;
    rankId: number;
    rankName: string;
    amountUsdt: string;
    splitPct: string;
    releasedAt: string;
  } | null;
}

interface ChampionPoolStatusResponse {
  activeCycle: {
    id: string;
    cycleNumber: number;
    status: 'AWAITING_FIRST_CONTRIBUTION' | 'COLLECTING' | 'PENDING_ADMIN_APPROVAL' | 'RELEASED';
    totalPoolCollectionUsdt: string;
    startedAt: string | null;
    endsAt: string | null;
    frozenAt: string | null;
    remainingDaysCountdown: number;
    remainingMs: number;
    day100Completed: boolean;
  } | null;
  currentHighestRankHolder: RankLeaderInfo | null;
  winnerDetails: RankLeaderInfo | null;
  distributionHistory: PoolDistributionItem[];
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
}

export default function ChampionPoolMemberPage() {
  const [data, setData] = useState<ChampionPoolStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    const token =
      typeof window !== 'undefined'
        ? window.localStorage.getItem('accessToken') ??
          window.localStorage.getItem('rixosAccessToken')
        : null;
    if (!token) {
      setError('Login required to view the Leadership Champion Pool dashboard.');
      setLoading(false);
      return;
    }

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
      const res = await fetch(`${apiUrl}/champion-pool/status`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        throw new Error(`Failed to load Champion Pool status (${res.status})`);
      }
      const json = (await res.json()) as ChampionPoolStatusResponse;
      setData(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load Champion Pool status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  if (loading) {
    return (
      <main className="mx-auto max-w-5xl p-6 sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight">LEADERSHIP CHAMPION POOL (100 DAYS)</h1>
        <p className="mt-4 text-slate-300">Loading pool data…</p>
      </main>
    );
  }

  if (error) {
    return (
      <main className="mx-auto max-w-5xl p-6 sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight">LEADERSHIP CHAMPION POOL (100 DAYS)</h1>
        <div className="mt-4 rounded-lg border border-amber-700/60 bg-amber-950/30 p-4 text-amber-200">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void loadStatus()}
            className="mt-3 rounded bg-amber-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-500"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  const cycle = data?.activeCycle ?? null;
  const latestReleased = data?.distributionHistory[0] ?? null;

  return (
    <main className="mx-auto max-w-5xl p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">LEADERSHIP CHAMPION POOL (100 DAYS)</h1>
          <p className="mt-1 text-sm text-slate-400">
            5% of every approved withdrawal · 100% awarded to the Day-100 highest active rank holder
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-800"
        >
          Refresh
        </button>
      </div>

      {!cycle ? (
        <section className="mt-6 rounded-xl border border-slate-800 bg-slate-900/70 p-6">
          <p className="text-slate-300">No active Champion Pool cycle is currently initialized.</p>
        </section>
      ) : (
        <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <div className="text-xs uppercase tracking-wider text-slate-400">Total Pool Collection</div>
            <div className="mt-2 text-2xl font-bold text-emerald-400">
              ${cycle.totalPoolCollectionUsdt} USDT
            </div>
            <div className="mt-1 text-xs text-slate-400">Cycle #{cycle.cycleNumber}</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <div className="text-xs uppercase tracking-wider text-slate-400">Remaining Days Countdown</div>
            <div className="mt-2 text-2xl font-bold">
              {cycle.status === 'AWAITING_FIRST_CONTRIBUTION'
                ? '100 Days (Not Started)'
                : cycle.day100Completed
                  ? '0 Days (Day 100 Reached)'
                  : `${cycle.remainingDaysCountdown} Days`}
            </div>
            <div className="mt-1 text-xs text-slate-400">Ends: {formatDate(cycle.endsAt)}</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <div className="text-xs uppercase tracking-wider text-slate-400">Cycle Status</div>
            <div className="mt-2 text-lg font-semibold text-sky-300">{cycle.status}</div>
            <div className="mt-1 text-xs text-slate-400">Started: {formatDate(cycle.startedAt)}</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <div className="text-xs uppercase tracking-wider text-slate-400">
              Current Highest Rank Holder
            </div>
            {data?.currentHighestRankHolder ? (
              <>
                <div className="mt-2 text-lg font-semibold">
                  {data.currentHighestRankHolder.rankName} (Rank #{data.currentHighestRankHolder.differentialRankId})
                </div>
                <div className="mt-1 truncate text-xs text-slate-400">
                  {data.currentHighestRankHolder.email} · ${data.currentHighestRankHolder.cumulativeLegBusinessUsdt}
                </div>
              </>
            ) : (
              <div className="mt-2 text-sm text-slate-400">No active ranked leader yet</div>
            )}
          </div>
        </section>
      )}

      {(data?.winnerDetails || latestReleased?.winner) && (
        <section className="mt-6 rounded-xl border border-emerald-700/50 bg-emerald-950/20 p-5">
          <h2 className="text-lg font-semibold text-emerald-300">
            {data?.winnerDetails?.isFrozen
              ? 'Day-100 Frozen Winner (Pending Admin Release)'
              : data?.winnerDetails
                ? 'Day-100 Winner Details'
                : `Latest Released Winner (Cycle #${latestReleased?.cycleNumber})`}
          </h2>
          {data?.winnerDetails ? (
            <div className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
              <div>
                <span className="text-slate-400">Winner: </span>
                <span className="font-medium">{data.winnerDetails.email}</span>
              </div>
              <div>
                <span className="text-slate-400">Rank: </span>
                <span className="font-medium">
                  {data.winnerDetails.rankName} (#{data.winnerDetails.differentialRankId})
                </span>
              </div>
              <div>
                <span className="text-slate-400">Qualifying Business: </span>
                <span className="font-medium">${data.winnerDetails.cumulativeLegBusinessUsdt}</span>
              </div>
            </div>
          ) : (
            latestReleased?.winner && (
              <div className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-4">
                <div>
                  <span className="text-slate-400">Winner: </span>
                  <span className="font-medium">{latestReleased.winner.email}</span>
                </div>
                <div>
                  <span className="text-slate-400">Rank: </span>
                  <span className="font-medium">{latestReleased.winner.rankName}</span>
                </div>
                <div>
                  <span className="text-slate-400">Released Payout: </span>
                  <span className="font-semibold text-emerald-300">
                    ${latestReleased.winner.amountUsdt} USDT ({latestReleased.winner.splitPct}%)
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Released At: </span>
                  <span>{formatDate(latestReleased.winner.releasedAt)}</span>
                </div>
              </div>
            )
          )}
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-lg font-bold">Pool Distribution History</h2>
        {!data || data.distributionHistory.length === 0 ? (
          <p className="mt-3 rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-400">
            No Champion Pool cycles have been released yet.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-900 text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Cycle</th>
                  <th className="px-4 py-2.5">Winner</th>
                  <th className="px-4 py-2.5">Rank</th>
                  <th className="px-4 py-2.5">Pool Released</th>
                  <th className="px-4 py-2.5">Share</th>
                  <th className="px-4 py-2.5">Released Date</th>
                </tr>
              </thead>
              <tbody>
                {data.distributionHistory.map((item) => (
                  <tr key={item.cycleId} className="border-t border-slate-800">
                    <td className="px-4 py-2.5 font-medium">#{item.cycleNumber}</td>
                    <td className="px-4 py-2.5">{item.winner?.email ?? '—'}</td>
                    <td className="px-4 py-2.5">
                      {item.winner ? `${item.winner.rankName} (#${item.winner.rankId})` : '—'}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-emerald-400">
                      ${item.winner?.amountUsdt ?? item.totalCollectedUsdt} USDT
                    </td>
                    <td className="px-4 py-2.5">{item.winner?.splitPct ?? '100.00'}%</td>
                    <td className="px-4 py-2.5">{formatDate(item.releasedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
