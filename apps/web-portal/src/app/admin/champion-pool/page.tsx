'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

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

interface AuditHistoryItem {
  id: string;
  action: string;
  targetId: string | null;
  actorId: string;
  actorEmail: string | null;
  actorRole: string | null;
  reason: string | null;
  createdAt: string;
}

interface AdminChampionPoolOverview {
  activeCycle: {
    id: string;
    cycleNumber: number;
    status: 'AWAITING_FIRST_CONTRIBUTION' | 'COLLECTING' | 'PENDING_ADMIN_APPROVAL' | 'RELEASED';
    totalPoolCollectionUsdt: string;
    startedAt: string | null;
    endsAt: string | null;
    frozenAt: string | null;
    remainingDaysCountdown: number;
    day100Completed: boolean;
  } | null;
  collectingCycle: {
    id: string;
    cycleNumber: number;
    status: string;
    totalPoolCollectionUsdt: string;
  } | null;
  currentHighestRankHolder: RankLeaderInfo | null;
  winnerDetails: RankLeaderInfo | null;
  distributionHistory: PoolDistributionItem[];
  auditHistory: AuditHistoryItem[];
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
}

export default function AdminChampionPoolPage() {
  const [data, setData] = useState<AdminChampionPoolOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [releaseReason, setReleaseReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const getToken = () =>
    typeof window !== 'undefined'
      ? window.localStorage.getItem('accessToken') ??
        window.localStorage.getItem('rixosAccessToken')
      : null;

  const loadAdminOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    const token = getToken();
    if (!token) {
      setError('Admin authentication required to access Champion Pool controls.');
      setLoading(false);
      return;
    }

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
      const res = await fetch(`${apiUrl}/admin/champion-pool/status`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error('Unauthorized: Admin role required to access this page.');
      }
      if (!res.ok) {
        throw new Error(`Failed to load Admin Champion Pool overview (${res.status})`);
      }
      const json = (await res.json()) as AdminChampionPoolOverview;
      setData(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAdminOverview();
  }, [loadAdminOverview]);

  const handleRelease = async () => {
    const cycle = data?.activeCycle;
    if (!cycle || submitting) return;

    const token = getToken();
    if (!token) {
      setError('Admin authentication required.');
      return;
    }

    setSubmitting(true);
    setActionMessage(null);
    setError(null);
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
      const res = await fetch(`${apiUrl}/admin/champion-pool/release`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          cycleId: cycle.id,
          idempotencyKey: `champion-pool-release:${cycle.id}`,
          reason: releaseReason.trim() || undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        throw new Error(body.message ?? `Release failed (${res.status})`);
      }
      setActionMessage(`Cycle #${cycle.cycleNumber} approved and released to frozen winner.`);
      setConfirmOpen(false);
      setReleaseReason('');
      await loadAdminOverview();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Release request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl p-6 sm:p-8">
        <h1 className="text-2xl font-bold">ADMIN · LEADERSHIP CHAMPION POOL CONTROL</h1>
        <p className="mt-4 text-slate-300">Loading admin overview…</p>
      </main>
    );
  }

  const cycle = data?.activeCycle ?? null;
  const winner = data?.winnerDetails ?? data?.currentHighestRankHolder ?? null;
  const canApproveRelease =
    Boolean(cycle) &&
    cycle?.day100Completed === true &&
    cycle?.status !== 'RELEASED' &&
    Number(cycle?.totalPoolCollectionUsdt ?? 0) > 0 &&
    Boolean(winner);

  return (
    <main className="mx-auto max-w-6xl p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">ADMIN · LEADERSHIP CHAMPION POOL CONTROL</h1>
          <p className="mt-1 text-sm text-slate-400">
            Protected Super-Admin & Sub-Admin approval, frozen Day-100 winner verification, and audit trail
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAdminOverview()}
          className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-800"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-700/60 bg-rose-950/30 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {actionMessage && (
        <div className="mt-4 rounded-lg border border-emerald-700/60 bg-emerald-950/30 p-4 text-sm text-emerald-200">
          {actionMessage}
        </div>
      )}

      {cycle && (
        <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <div className="text-xs uppercase text-slate-400">Current Cycle & Collection</div>
            <div className="mt-2 text-2xl font-bold text-emerald-400">
              ${cycle.totalPoolCollectionUsdt} USDT
            </div>
            <div className="mt-1 text-xs text-slate-400">
              Cycle #{cycle.cycleNumber} · {cycle.status}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <div className="text-xs uppercase text-slate-400">Day-100 Status</div>
            <div className="mt-2 text-lg font-semibold">
              {cycle.day100Completed
                ? 'Day 100 Completed'
                : `${cycle.remainingDaysCountdown} Days Remaining`}
            </div>
            <div className="mt-1 text-xs text-slate-400">Ends: {formatDate(cycle.endsAt)}</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <div className="text-xs uppercase text-slate-400">Release Amount (100% Cap-Exempt)</div>
            <div className="mt-2 text-2xl font-bold text-sky-300">
              ${cycle.totalPoolCollectionUsdt} USDT
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {data?.collectingCycle && data.collectingCycle.id !== cycle.id
                ? `Next Cycle #${data.collectingCycle.cycleNumber}: $${data.collectingCycle.totalPoolCollectionUsdt}`
                : 'Exempt from 3X/5X overall cap'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <div className="text-xs uppercase text-slate-400">Frozen / Leading Winner</div>
            {winner ? (
              <>
                <Link href={`/admin/members/${winner.userId}`} className="mt-2 block truncate text-base font-semibold text-white underline decoration-violet-400/50 underline-offset-2 hover:text-violet-200">{winner.email}</Link>
                <div className="mt-1 text-xs text-slate-400">
                  {winner.rankName} (Rank #{winner.differentialRankId}) · ${winner.cumulativeLegBusinessUsdt}
                </div>
                <div className="mt-1 text-xs text-emerald-400">
                  {winner.isFrozen ? `Frozen at ${formatDate(winner.frozenAt)}` : 'Live highest active rank'}
                </div>
              </>
            ) : (
              <div className="mt-2 text-sm text-slate-400">No eligible active ranked leader</div>
            )}
          </div>
        </section>
      )}

      <section className="mt-6 rounded-xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-lg font-bold">Approval & Release Control</h2>
        <p className="mt-1 text-sm text-slate-400">
          Release transfers 100% of the Day-100 cycle pool to the frozen winner&apos;s reward wallet with
          full double-entry and audit logging.
        </p>

        {!confirmOpen ? (
          <button
            type="button"
            disabled={!canApproveRelease || submitting}
            onClick={() => setConfirmOpen(true)}
            className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
          >
            Approve & Release 100% Pool
          </button>
        ) : (
          <div className="mt-4 rounded-lg border border-violet-600/60 bg-violet-950/30 p-4">
            <p className="text-sm font-medium text-violet-200">
              Confirm release of ${cycle?.totalPoolCollectionUsdt} USDT (Cycle #{cycle?.cycleNumber}) to{' '}
              {winner?.email} ({winner?.rankName})?
            </p>
            <input
              type="text"
              value={releaseReason}
              onChange={(e) => setReleaseReason(e.target.value)}
              placeholder="Reason likho (optional)"
              className="mt-3 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <div className="mt-3 flex gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleRelease()}
                className="rounded bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:bg-slate-700"
              >
                {submitting ? 'Releasing…' : 'Confirm Release'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="rounded border border-slate-700 px-4 py-1.5 text-sm text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-bold">Distribution History</h2>
        {!data || data.distributionHistory.length === 0 ? (
          <p className="mt-3 rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-400">
            No released distributions yet.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-900 text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Cycle</th>
                  <th className="px-4 py-2.5">Winner</th>
                  <th className="px-4 py-2.5">Rank</th>
                  <th className="px-4 py-2.5">Amount</th>
                  <th className="px-4 py-2.5">Released At</th>
                </tr>
              </thead>
              <tbody>
                {data.distributionHistory.map((item) => (
                  <tr key={item.cycleId} className="border-t border-slate-800">
                    <td className="px-4 py-2.5">#{item.cycleNumber}</td>
                    <td className="px-4 py-2.5">{item.winner ? <Link href={`/admin/members/${item.winner.userId}`} className="font-semibold text-slate-100 underline decoration-violet-400/40 underline-offset-2 hover:text-violet-200">{item.winner.email}</Link> : '—'}</td>
                    <td className="px-4 py-2.5">{item.winner?.rankName ?? '—'}</td>
                    <td className="px-4 py-2.5 font-semibold text-emerald-400">
                      ${item.winner?.amountUsdt ?? item.totalCollectedUsdt} USDT
                    </td>
                    <td className="px-4 py-2.5">{formatDate(item.releasedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-bold">Audit History</h2>
        {!data || data.auditHistory.length === 0 ? (
          <p className="mt-3 rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-400">
            No Champion Pool audit events recorded yet.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-900 text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Actor</th>
                  <th className="px-4 py-2.5">Reason</th>
                  <th className="px-4 py-2.5">Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {data.auditHistory.map((log) => (
                  <tr key={log.id} className="border-t border-slate-800">
                    <td className="px-4 py-2.5 font-mono text-xs text-sky-300">{log.action}</td>
                    <td className="px-4 py-2.5">{log.actorEmail ?? log.actorId}</td>
                    <td className="px-4 py-2.5 text-slate-300">{log.reason ?? '—'}</td>
                    <td className="px-4 py-2.5">{formatDate(log.createdAt)}</td>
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
