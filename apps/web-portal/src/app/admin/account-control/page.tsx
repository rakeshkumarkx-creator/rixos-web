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
  isRoiBlocked: boolean;
  sponsorWalletAddress: string | null;
  sponsor: { id: string; username: string; referralCode: string } | null;
  createdAt: string;
}

interface AccountControlResponse {
  blockedCount: number;
  roiBlockedCount: number;
  rows: AccountRow[];
}

function truncateAddress(addr: string | null): string {
  if (!addr) return '—';
  return addr.length > 14 ? `${addr.slice(0, 8)}…${addr.slice(-6)}` : addr;
}

export default function AdminAccountControlPage() {
  const [tab, setTab] = useState<'all' | 'blocked' | 'roi-blocked'>('all');
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [blockedCount, setBlockedCount] = useState(0);
  const [roiBlockedCount, setRoiBlockedCount] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ limit: '250' });
      if (tab === 'blocked') qs.set('blockedOnly', 'true');
      if (tab === 'roi-blocked') qs.set('roiBlockedOnly', 'true');
      if (appliedSearch.trim()) qs.set('search', appliedSearch.trim());
      const res = await apiFetch<AccountControlResponse>(`/admin/account-control?${qs.toString()}`);
      setRows(Array.isArray(res?.rows) ? res.rows : []);
      setBlockedCount(res?.blockedCount ?? 0);
      setRoiBlockedCount(res?.roiBlockedCount ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load account control.');
    } finally {
      setLoading(false);
    }
  }, [tab, appliedSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggleBlock = async (row: AccountRow) => {
    const nextBlocked = !row.isWithdrawalFrozen;
    if (
      !window.confirm(
        `${nextBlocked ? 'Block withdrawals for' : 'Allow withdrawals for'} ${row.username} (${row.referralCode})?`,
      )
    ) {
      return;
    }
    setBusyId(row.id);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/admin/members/${row.id}/withdrawal-block`, {
        method: 'PATCH',
        body: JSON.stringify({ blocked: nextBlocked }),
      });
      setFeedback(`${row.username} withdrawals ${nextBlocked ? 'blocked' : 'allowed'}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update withdrawal block.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleRoi = async (row: AccountRow) => {
    const nextBlocked = !row.isRoiBlocked;
    if (
      !window.confirm(
        `${nextBlocked ? 'Block ROI (daily income will stop) for' : 'Allow ROI for'} ${row.username} (${row.referralCode})?`,
      )
    ) {
      return;
    }
    setBusyId(row.id);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/admin/members/${row.id}/roi-block`, {
        method: 'PATCH',
        body: JSON.stringify({ blocked: nextBlocked }),
      });
      setFeedback(`${row.username} ROI ${nextBlocked ? 'blocked' : 'allowed'}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update ROI block.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      ['S.No', 'Joining', 'Name', 'Referral ID', 'Wallet Address', 'Sponsor Name', 'Sponsor Wallet', 'Login Status', 'Withdrawal', 'ROI'].join(','),
      ...rows.map((r, i) =>
        [
          i + 1,
          r.createdAt,
          r.username,
          r.referralCode,
          r.bep20WalletAddress ?? '',
          r.sponsor?.username ?? '',
          r.sponsorWalletAddress ?? '',
          r.isActive ? 'Active' : 'Frozen',
          r.isWithdrawalFrozen ? 'Blocked' : 'Allowed',
          r.isRoiBlocked ? 'Blocked' : 'Allowed',
        ]
          .map(esc)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rixos-account-control.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PortalShell requireAdmin>
      <div className="space-y-4">
        <section className="rixos-glass rounded-2xl p-4">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">Block Control — ROI &amp; Withdrawal</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Search a member, then press Block or Allow for ROI and Withdrawal. Blocking applies only to that member — everyone else stays normal.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:max-w-md">
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-center">
              <div className="text-base font-black text-amber-200">{roiBlockedCount}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-200/80">ROI Blocked</div>
            </div>
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-center">
              <div className="text-base font-black text-rose-200">{blockedCount}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-200/80">Withdrawal Blocked</div>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('all')}
              aria-pressed={tab === 'all'}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-[0.98] ${
                tab === 'all'
                  ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white'
                  : 'border border-purple-500/30 bg-[#120d24] text-slate-300 hover:text-white'
              }`}
            >
              All Members
            </button>
            <button
              type="button"
              onClick={() => setTab('blocked')}
              aria-pressed={tab === 'blocked'}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-[0.98] ${
                tab === 'blocked'
                  ? 'bg-gradient-to-r from-rose-600 to-rose-500 text-white'
                  : 'border border-purple-500/30 bg-[#120d24] text-slate-300 hover:text-white'
              }`}
            >
              Withdrawal-Blocked ({blockedCount})
            </button>
            <button
              type="button"
              onClick={() => setTab('roi-blocked')}
              aria-pressed={tab === 'roi-blocked'}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-[0.98] ${
                tab === 'roi-blocked'
                  ? 'bg-gradient-to-r from-rose-600 to-rose-500 text-white'
                  : 'border border-purple-500/30 bg-[#120d24] text-slate-300 hover:text-white'
              }`}
            >
              ROI-Blocked ({roiBlockedCount})
            </button>
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') setAppliedSearch(searchInput.trim()); }}
              placeholder="Search name, Referral ID, email or wallet…"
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
          <p className="py-8 text-center text-xs text-slate-300">Loading members…</p>
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            {tab === 'blocked' ? 'No withdrawal-blocked members.' : tab === 'roi-blocked' ? 'No ROI-blocked members.' : 'No members found.'}
          </p>
        ) : (
          <div className="space-y-2">
            {rows.map((r, idx) => (
              <article key={r.id} className="wo-admin-card rounded-2xl p-3.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-purple-400/50 bg-gradient-to-br from-[#9333EA] to-[#6B21A8] text-[10px] font-black text-white">
                    {r.username.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <Link href={`/admin/members/${r.id}`} className="block truncate text-sm font-black text-white underline decoration-violet-400/50 underline-offset-2 hover:text-violet-200">{r.username}</Link>
                    <span className="block font-mono text-[10px] font-bold text-[#C084FC]">{r.referralCode}</span>
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${r.isActive ? 'border border-emerald-400/50 bg-emerald-500/15 text-emerald-200' : 'border border-rose-400/50 bg-rose-500/15 text-rose-200'}`}>
                    {r.isActive ? 'Active' : 'Frozen'}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${r.isWithdrawalFrozen ? 'border border-rose-400/50 bg-rose-500/15 text-rose-200' : 'border border-emerald-400/40 bg-emerald-500/10 text-emerald-200'}`}>
                    Withdrawal: {r.isWithdrawalFrozen ? 'Blocked' : 'Allowed'}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${r.isRoiBlocked ? 'border border-rose-400/50 bg-rose-500/15 text-rose-200' : 'border border-emerald-400/40 bg-emerald-500/10 text-emerald-200'}`}>
                    ROI: {r.isRoiBlocked ? 'Blocked' : 'Allowed'}
                  </span>
                  <span className="ml-auto text-[10px] text-slate-500">#{idx + 1} · Joined {new Date(r.createdAt).toLocaleDateString()}</span>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-1 text-[11px] text-slate-400 sm:grid-cols-2">
                  <span className="truncate">
                    Wallet: <span className="font-mono text-slate-200" title={r.bep20WalletAddress ?? ''}>{truncateAddress(r.bep20WalletAddress)}</span>
                  </span>
                  <span className="truncate">
                    Sponsor: {r.sponsor ? (
                      <>
                        <Link href={`/admin/members/${r.sponsor.id}`} className="font-bold text-slate-200 underline decoration-white/25 underline-offset-2 hover:text-white">{r.sponsor.username}</Link>{' '}
                        <span className="font-mono text-slate-400">({r.sponsor.referralCode})</span>{' '}
                        <span className="font-mono text-slate-500" title={r.sponsorWalletAddress ?? ''}>{truncateAddress(r.sponsorWalletAddress)}</span>
                      </>
                    ) : (
                      'None'
                    )}
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void handleToggleBlock(r)}
                    className={`min-h-10 rounded-xl border px-3.5 text-xs font-black uppercase tracking-wider transition active:scale-[0.98] disabled:opacity-40 ${
                      r.isWithdrawalFrozen
                        ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                        : 'border-rose-400/45 bg-rose-500/12 text-rose-200 hover:bg-rose-500/20'
                    }`}
                  >
                    {r.isWithdrawalFrozen ? 'Allow Withdrawal' : 'Block Withdrawal'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void handleToggleRoi(r)}
                    className={`min-h-10 rounded-xl border px-3.5 text-xs font-black uppercase tracking-wider transition active:scale-[0.98] disabled:opacity-40 ${
                      r.isRoiBlocked
                        ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                        : 'border-amber-400/45 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20'
                    }`}
                  >
                    {r.isRoiBlocked ? 'Allow ROI' : 'Block ROI'}
                  </button>
                  <Link
                    href={`/admin/members?edit=${r.id}`}
                    className="flex min-h-10 items-center rounded-xl border border-violet-400/40 bg-violet-500/12 px-3.5 text-xs font-black uppercase tracking-wider text-violet-100 transition hover:bg-violet-500/20 active:scale-[0.98]"
                  >
                    Edit Profile
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </PortalShell>
  );
}
