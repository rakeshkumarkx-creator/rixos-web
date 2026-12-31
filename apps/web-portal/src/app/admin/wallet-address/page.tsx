'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { apiFetch } from '@/lib/api';

interface AccountRow {
  id: string;
  username: string;
  referralCode: string;
  bep20WalletAddress: string | null;
  isActive: boolean;
  isWithdrawalFrozen: boolean;
  sponsorWalletAddress: string | null;
  sponsor: { id: string; username: string; referralCode: string } | null;
  createdAt: string;
}

interface AccountControlResponse {
  blockedCount: number;
  rows: AccountRow[];
}

export default function AdminWalletAddressPage() {
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editWallet, setEditWallet] = useState('');
  const [editPassword, setEditPassword] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ limit: '250' });
      if (appliedSearch.trim()) qs.set('search', appliedSearch.trim());
      const res = await apiFetch<AccountControlResponse>(`/admin/account-control?${qs.toString()}`);
      setRows(Array.isArray(res?.rows) ? res.rows : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load wallet addresses.');
    } finally {
      setLoading(false);
    }
  }, [appliedSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveWallet = async (row: AccountRow) => {
    setBusyId(row.id);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/admin/members/${row.id}/profile`, {
        method: 'PATCH',
        body: JSON.stringify({
          bep20WalletAddress: editWallet.trim() || null,
          currentPassword: editPassword || undefined,
        }),
      });
      setFeedback(`Wallet address updated for ${row.username}.`);
      setEditingId(null);
      setEditPassword('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Wallet address update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      ['S.No', 'Name', 'Referral ID', 'Login Wallet (User ID)', 'Wallet Address'].join(','),
      ...rows.map((r, i) => [i + 1, r.username, r.referralCode, r.id, r.bep20WalletAddress ?? ''].map(esc).join(',')),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rixos-wallet-addresses.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PortalShell requireAdmin>
      <div className="space-y-4">
        <section className="rixos-glass rounded-2xl p-4">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">User Wallet Address</h1>
          <p className="mt-0.5 text-xs text-slate-400">Har member ka wallet address ek list me — galat ho to yahan se theek karo (admin password lagega).</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') setAppliedSearch(searchInput.trim()); }}
              placeholder="Search name, Referral ID or wallet address…"
              className="min-w-48 flex-1 rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500"
            />
            <button
              type="button"
              onClick={() => setAppliedSearch(searchInput.trim())}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 px-4 py-2 text-xs font-bold text-white transition hover:brightness-110 active:scale-[0.98]"
            >
              Search
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={rows.length === 0}
              className="rounded-xl border border-purple-400/40 bg-purple-500/15 px-3.5 py-2 text-xs font-bold text-purple-100 transition hover:bg-purple-500/25 disabled:opacity-40"
            >
              Export CSV
            </button>
          </div>
        </section>

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">{error}</div>
        )}
        {feedback && (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">{feedback}</div>
        )}

        {loading ? (
          <p className="py-8 text-center text-xs text-slate-300">Loading wallet addresses…</p>
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">No members found.</p>
        ) : (
          <div className="space-y-2">
            {rows.map((r, idx) => (
              <article key={r.id} className="wo-admin-card rounded-2xl p-3.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className="text-[11px] font-bold text-slate-500">#{idx + 1}</span>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-purple-400/50 bg-gradient-to-br from-[#9333EA] to-[#6B21A8] text-[10px] font-black text-white">
                    {r.username.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <Link href={`/admin/members/${r.id}`} className="block truncate text-sm font-black text-white underline decoration-violet-400/50 underline-offset-2 hover:text-violet-200">{r.username}</Link>
                    <span className="block font-mono text-[10px] font-bold text-[#C084FC]">{r.referralCode}</span>
                  </span>
                  <span className="ml-auto">
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => {
                        setEditingId(editingId === r.id ? null : r.id);
                        setEditWallet(r.bep20WalletAddress ?? '');
                        setEditPassword('');
                        setError(null);
                      }}
                      className="min-h-10 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 px-4 text-xs font-black uppercase tracking-wider text-white transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
                    >
                      {editingId === r.id ? 'Close' : 'Update'}
                    </button>
                  </span>
                </div>
                <p className="mt-2 break-all font-mono text-[11px] leading-relaxed text-slate-300">
                  {r.bep20WalletAddress ?? <span className="text-slate-500">No wallet linked yet</span>}
                </p>
                {editingId === r.id && (
                  <div className="mt-3 space-y-2 rounded-xl border border-purple-500/25 bg-black/30 p-3">
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-300">New Wallet Address</label>
                      <input
                        type="text"
                        value={editWallet}
                        onChange={(e) => setEditWallet(e.target.value)}
                        placeholder="0x… (empty = unlink wallet)"
                        className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 font-mono text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-slate-300">Your Admin Password</label>
                      <input
                        type="password"
                        value={editPassword}
                        onChange={(e) => setEditPassword(e.target.value)}
                        placeholder="Required when the wallet changes"
                        className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-xl border border-purple-400/30 px-3 py-2 text-xs text-slate-300"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void handleSaveWallet(r)}
                        className="rounded-xl bg-gradient-to-r from-sky-600 to-sky-500 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                      >
                        {busyId === r.id ? 'Saving…' : 'Save Wallet'}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </PortalShell>
  );
}
