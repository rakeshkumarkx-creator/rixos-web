'use client';

import React, { useCallback, useEffect, useState } from 'react';
import PortalShell from '@/components/PortalShell';
import { apiFetch } from '@/lib/api';

interface AuditLogRow {
  id: string;
  actorId: string;
  actorUsername: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string | null;
  beforeState: unknown;
  afterState: unknown;
  reason: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export default function AdminAuditLogsPage() {
  const [rows, setRows] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actorId, setActorId] = useState('');
  const [targetType, setTargetType] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (actorId.trim()) params.set('actorId', actorId.trim());
      if (targetType.trim()) params.set('targetType', targetType.trim());
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', `${toDate}T23:59:59.999Z`);
      const qs = params.toString();
      const res = await apiFetch<AuditLogRow[]>(`/admin/audit-logs${qs ? `?${qs}` : ''}`);
      setRows(Array.isArray(res) ? res : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [actorId, targetType, fromDate, toDate]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PortalShell requireAdmin>
      <div className="space-y-4">
        <section className="rixos-glass rounded-2xl p-4">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">Audit Logs</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Administrative audit trail (SUPER_ADMIN only). Secret setting values are stored masked
            as [REDACTED] in these records.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-[11px] text-slate-400">
              Actor ID
              <input
                value={actorId}
                onChange={(e) => setActorId(e.target.value)}
                placeholder="optional"
                className="mt-1 block w-48 max-w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500"
              />
            </label>
            <label className="text-[11px] text-slate-400">
              Target Type
              <input
                value={targetType}
                onChange={(e) => setTargetType(e.target.value)}
                placeholder="e.g. DepositRequest"
                className="mt-1 block w-44 max-w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500"
              />
            </label>
            <label className="text-[11px] text-slate-400">
              From
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="mt-1 block rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white"
              />
            </label>
            <label className="text-[11px] text-slate-400">
              To
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="mt-1 block rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white"
              />
            </label>
            <button
              type="button"
              disabled={loading}
              onClick={() => void load()}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
            >
              {loading ? 'Loading…' : 'Refresh'}
            </button>
          </div>
        </section>

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <section className="rixos-glass rounded-2xl p-4">
          <h2 className="text-sm font-bold text-white">
            Records {rows.length > 0 && <span className="text-slate-400">({rows.length})</span>}
          </h2>
          {loading ? (
            <p className="py-6 text-center text-xs text-slate-300">Loading audit logs…</p>
          ) : rows.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">No audit records for this filter.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {rows.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-white">{r.action}</span>
                    <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-purple-200">
                      {r.targetType}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(r.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-1 break-all text-[11px] text-slate-400">
                    Actor: {r.actorUsername} ({r.actorId.slice(0, 8)}…) · {r.actorRole}
                    {r.targetId ? ` · Target: ${r.targetId}` : ''}
                    {r.ipAddress ? ` · IP: ${r.ipAddress}` : ''}
                  </div>
                  {r.reason && <div className="mt-0.5 text-[11px] text-slate-400">Reason: {r.reason}</div>}
                  {(r.beforeState != null || r.afterState != null) && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-[11px] font-semibold text-fuchsia-300">
                        State details
                      </summary>
                      <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-950/70 p-2 text-[10px] text-slate-300">
                        {JSON.stringify({ before: r.beforeState, after: r.afterState }, null, 2)}
                      </pre>
                    </details>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </PortalShell>
  );
}
