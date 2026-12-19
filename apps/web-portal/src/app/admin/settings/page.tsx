'use client';

import React, { useCallback, useEffect, useState } from 'react';
import PortalShell from '@/components/PortalShell';
import { apiFetch } from '@/lib/api';

interface SettingRow {
  key: string;
  value: string;
  isSecret: boolean;
  version: number;
  updatedAt: string;
}

export default function AdminSettingsPage() {
  const [rows, setRows] = useState<SettingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [isSecret, setIsSecret] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<SettingRow[]>('/admin/settings');
      setRows(Array.isArray(res) ? res : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await apiFetch('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ key: key.trim(), value, isSecret, reason: reason.trim() || undefined }),
      });
      setNotice({ text: `Setting ${key.trim()} saved.` });
      setValue('');
      await load();
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : 'Save failed.', isError: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalShell requireAdmin>
      <div className="space-y-4">
        <section className="rixos-glass rounded-2xl p-4">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">System Settings</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Dynamic PostgreSQL configuration (company wallet, BSC RPC, confirmations, minimums).
            Secret values are encrypted at rest and always masked here. Every save is versioned
            and audited.
          </p>
        </section>

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}
        {notice && (
          <div
            className={`rounded-2xl border px-4 py-3 text-xs ${
              notice.isError
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
            }`}
          >
            {notice.text}
          </div>
        )}

        <section className="rixos-glass rounded-2xl p-4">
          <h2 className="text-sm font-bold text-white">Current Settings</h2>
          {loading ? (
            <p className="py-6 text-center text-xs text-slate-300">Loading settings…</p>
          ) : rows.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">
              No stored settings yet. Environment-variable fallbacks may still apply.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {rows.map((r) => (
                <div
                  key={r.key}
                  className="flex flex-col justify-between gap-1 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 sm:flex-row sm:items-center"
                >
                  <div className="text-[11px] text-slate-300">
                    <span className="font-bold text-white">{r.key}</span>{' '}
                    <span className="text-slate-500">v{r.version}</span>
                    <div className="break-all text-slate-400">{r.value}</div>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {r.isSecret ? 'SECRET' : 'plain'} · {new Date(r.updatedAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rixos-glass rounded-2xl p-4">
          <h2 className="text-sm font-bold text-white">Upsert Setting</h2>
          <form onSubmit={save} className="mt-3 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-[11px] text-slate-400">
                Key
                <input
                  required
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder="e.g. MIN_DEPOSIT_USDT"
                  className="mt-1 w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500"
                />
              </label>
              <label className="text-[11px] text-slate-400">
                Value
                <input
                  required
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="New value"
                  className="mt-1 w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500"
                />
              </label>
            </div>
            <label className="text-[11px] text-slate-400">
              Reason (recorded in audit history)
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why is this changing?"
                className="mt-1 w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500"
              />
            </label>
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={isSecret}
                  onChange={(e) => setIsSecret(e.target.checked)}
                />
                Secret (encrypted at rest)
              </label>
              <button
                type="submit"
                disabled={saving || !key.trim()}
                className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
              >
                {saving ? 'Saving…' : 'Save Setting'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </PortalShell>
  );
}
