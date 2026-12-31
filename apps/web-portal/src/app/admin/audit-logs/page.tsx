'use client';

import React, { useCallback, useEffect, useState } from 'react';
import PortalShell from '@/components/PortalShell';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { auditActionLabel, fieldLabel, isInternalKey, simpleValue, targetTypeLabel } from '@/lib/simple-labels';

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

function StateLines({ title, state }: { title: string; state: unknown }) {
  if (state == null) return null;
  const entries = typeof state === 'object' && !Array.isArray(state)
    ? Object.entries(state as Record<string, unknown>).filter(([k]) => !isInternalKey(k))
    : [];
  if (entries.length === 0) {
    return (
      <div className="mt-1.5 rounded-lg bg-slate-950/70 px-3 py-2 text-[11px] text-slate-300">
        <span className="font-bold text-slate-400">{title}:</span> {simpleValue('', state)}
      </div>
    );
  }
  return (
    <div className="mt-1.5 rounded-lg bg-slate-950/70 px-3 py-2 text-[11px] text-slate-300">
      <div className="font-bold text-slate-400">{title}</div>
      <div className="mt-1 space-y-0.5">
        {entries.map(([k, v]) => (
          <div key={k} className="flex flex-wrap gap-x-1.5">
            <span className="text-slate-500">{fieldLabel(k)}:</span>
            <span className="font-semibold text-slate-100">{simpleValue(k, v)}</span>
          </div>
        ))}
      </div>
    </div>
  );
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
          <h1 className="text-lg font-extrabold text-white sm:text-xl">Admin Activity Record</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Everything the admin changed, and when — all records are here. Passwords and secret values never appear in this record.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-[11px] text-slate-400">
              Who did it (admin name/ID)
              <input
                value={actorId}
                onChange={(e) => setActorId(e.target.value)}
                placeholder="optional"
                className="mt-1 block w-48 max-w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500"
              />
            </label>
            <label className="text-[11px] text-slate-400">
              What was changed
              <input
                value={targetType}
                onChange={(e) => setTargetType(e.target.value)}
                placeholder="e.g. User, DepositRequest"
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
              className="rounded-xl bg-gradient-to-r from-violet-600 to-violet-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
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
            All Records {rows.length > 0 && <span className="text-slate-400">({rows.length})</span>}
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
                    <span className="text-xs font-bold text-white">{auditActionLabel(r.action)}</span>
                    <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-purple-200">
                      {targetTypeLabel(r.targetType)}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(r.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    Who did it:{' '}
                    {r.actorRole === 'MEMBER' ? (
                      <Link href={`/admin/members/${r.actorId}`} className="font-semibold text-slate-200 underline decoration-violet-400/40 underline-offset-2 hover:text-white">{r.actorUsername}</Link>
                    ) : (
                      <span className="font-semibold text-slate-200">{r.actorUsername}</span>
                    )}
                    {r.targetId && r.targetType === 'User' ? (
                      <> · <Link href={`/admin/members/${r.targetId}`} className="font-semibold text-[#C084FC] underline decoration-violet-400/40 underline-offset-2 hover:text-white">Open member page &rsaquo;</Link></>
                    ) : r.targetId ? (
                      ` · ID: ${r.targetId.slice(0, 10)}…`
                    ) : null}
                  </div>
                  {r.reason && <div className="mt-0.5 text-[11px] text-slate-400">Reason: {r.reason}</div>}
                  {(r.beforeState != null || r.afterState != null) && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-[11px] font-semibold text-violet-300">
                        Tap to see: before and after
                      </summary>
                      <StateLines title="Before" state={r.beforeState} />
                      <StateLines title="After" state={r.afterState} />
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
