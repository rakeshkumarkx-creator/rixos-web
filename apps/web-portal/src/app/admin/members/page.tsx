'use client';

import React, { useCallback, useEffect, useState } from 'react';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';

interface AdminMemberRow {
  id: string;
  username: string;
  email: string;
  role: string;
  referralCode: string;
  isActive: boolean;
  isWorking: boolean;
  activeDirectCount: number;
  differentialRankId: number | null;
  combinedInvestmentUsdt: string;
  activePackageUsdt: string;
  mainUsdtBalance: string;
  totalDeposited: string;
  totalWithdrawn: string;
  bep20WalletAddress: string | null;
  createdAt: string;
}

export default function AdminMembersPage() {
  const [members, setMembers] = useState<AdminMemberRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'frozen'>('all');

  const [walletModalMember, setWalletModalMember] = useState<AdminMemberRow | null>(null);
  const [adjDirection, setAdjDirection] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');

  const [pwModalMember, setPwModalMember] = useState<AdminMemberRow | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      const data = await apiFetch<AdminMemberRow[]>(`/admin/members?${qs.toString()}`);
      setMembers(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load members.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const handleToggleStatus = async (m: AdminMemberRow) => {
    if (!window.confirm(`${!m.isActive ? 'Activate' : 'Freeze'} account ${m.username} (${m.referralCode})?`)) return;
    setBusyId(m.id);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/admin/members/${m.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          isActive: !m.isActive,
          reason: !m.isActive ? 'Admin reactivated account' : 'Admin froze account',
        }),
      });
      setFeedback(`${m.username} is now ${!m.isActive ? 'ACTIVE' : 'FROZEN'}.`);
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleViewAs = async (m: AdminMemberRow, dest = '/portal/dashboard') => {
    if (!window.confirm(`Start full-access View-As session as ${m.username} (${m.referralCode})? Your actions will be audit-logged under your admin account.`)) return;
    setBusyId(m.id);
    setError(null);
    try {
      await apiFetch(`/admin/members/${m.id}/view-as`, { method: 'POST' });
      // Impersonated session cookie is set by the backend — reload as the member.
      window.location.href = dest;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start View-As session.');
      setBusyId(null);
    }
  };

  const handleCopyId = async (m: AdminMemberRow) => {
    try {
      await navigator.clipboard.writeText(m.referralCode);
      setFeedback(`Member ID copied: ${m.referralCode}`);
    } catch {
      setFeedback(`Member ID: ${m.referralCode}`);
    }
  };

  const handleExportCsv = () => {
    const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      ['Username', 'Email', 'Member ID', 'Role', 'Status', 'Working', 'Rank ID', 'Active Directs', 'Combined Investment', 'Active Package', 'Main Balance', 'Total Deposited', 'Total Withdrawn', 'BEP20 Wallet', 'Joined'].join(','),
      ...members.map((m) => [m.username, m.email, m.referralCode, m.role, m.isActive ? 'ACTIVE' : 'FROZEN', m.isWorking ? 'YES' : 'NO', String(m.differentialRankId ?? 0), String(m.activeDirectCount), m.combinedInvestmentUsdt, m.activePackageUsdt, m.mainUsdtBalance, m.totalDeposited, m.totalWithdrawn, m.bep20WalletAddress ?? '', m.createdAt].map(esc).join(',')),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rixos-members-export.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleWalletAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!walletModalMember) return;
    if (!window.confirm(`${adjDirection === 'CREDIT' ? 'Credit' : 'Debit'} $${adjAmount.trim()} USDT ${adjDirection === 'CREDIT' ? 'to' : 'from'} ${walletModalMember.username}? Reason: ${adjReason.trim() || '—'}`)) return;
    setBusyId(walletModalMember.id);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch('/admin/wallet-adjustments', {
        method: 'POST',
        body: JSON.stringify({
          userId: walletModalMember.id,
          direction: adjDirection,
          amountUsdt: adjAmount.trim(),
          reason: adjReason.trim(),
        }),
      });
      setFeedback(
        `${adjDirection} $${adjAmount.trim()} USDT applied to ${walletModalMember.username}.`,
      );
      setWalletModalMember(null);
      setAdjAmount('');
      setAdjReason('');
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Wallet adjustment failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwModalMember) return;
    if (!window.confirm(`Reset password for ${pwModalMember.username} (${pwModalMember.referralCode})? The old password will stop working immediately.`)) return;
    setBusyId(pwModalMember.id);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/admin/members/${pwModalMember.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      setFeedback(`Password reset for ${pwModalMember.username}.`);
      setPwModalMember(null);
      setNewPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setBusyId(null);
    }
  };

  const shownActive = members.filter((m) => m.isActive).length;
  const shownMainTotal = sumUsdt4(members.map((m) => m.mainUsdtBalance));
  const shownPrincipalTotal = sumUsdt4(members.map((m) => m.activePackageUsdt));

  return (
    <PortalShell requireAdmin>
      <div className="space-y-4">
        {/* Header + Search + Export */}
        <section className="wo-admin-card rixos-enter rounded-3xl p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#C084FC]">Admin · Member Control</div>
              <h1 className="mt-0.5 text-xl font-black tracking-tight text-white sm:text-2xl">Member Control Center</h1>
              <p className="mt-0.5 text-xs text-slate-400">
                Full member control: login as member (View-As), view team, freeze/activate, adjust wallet, reset password.
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={members.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#9333EA] to-[#A855F7] px-3 py-2 text-[11px] font-black uppercase tracking-wider text-white shadow-[0_8px_22px_rgba(147,51,234,0.4)] transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
              >
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => void loadMembers()}
                disabled={loading}
                aria-label="Refresh members"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-400/35 bg-purple-950/50 text-fuchsia-200 transition hover:bg-purple-800/50 active:scale-95 disabled:opacity-40"
              >
                <svg viewBox="0 0 24 24" className={`h-4.5 w-4.5 ${loading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5" /></svg>
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadMembers();
            }}
            className="mt-4 flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by User ID, username, email or referral code…"
              aria-label="Search members"
              className="min-h-11 w-full flex-1 rounded-xl border border-purple-400/30 bg-[#061733] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-fuchsia-400"
            />
            <div className="flex gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'frozen')}
                aria-label="Filter by status"
                className="min-h-11 flex-1 rounded-xl border border-purple-400/30 bg-[#120d26] px-3 py-2 text-xs text-white sm:flex-none"
              >
                <option value="all">All Status</option>
                <option value="active">Active Only</option>
                <option value="frozen">Frozen Only</option>
              </select>
              <button
                type="submit"
                className="min-h-11 rounded-xl bg-gradient-to-r from-[#9333EA] to-[#A855F7] px-5 text-xs font-black uppercase tracking-wider text-white shadow-[0_8px_22px_rgba(147,51,234,0.4)] transition hover:brightness-110 active:scale-[0.98]"
              >
                Search
              </button>
            </div>
          </form>

          {!loading && members.length > 0 && (
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: 'Showing', value: String(members.length) },
                { label: 'Active', value: String(shownActive) },
                { label: 'Main Balance (shown)', value: `$${formatUsdtDisplay(shownMainTotal)}` },
                { label: 'Active Principal (shown)', value: `$${formatUsdtDisplay(shownPrincipalTotal)}` },
              ].map((c) => (
                <div key={c.label} className="rounded-2xl bg-black/40 px-3 py-2.5 text-center">
                  <div className="truncate text-base font-black text-white">{c.value}</div>
                  <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400">{c.label}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        {error && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200" role="alert">
            <span><b>Could not load data.</b> {error}</span>
            <button
              type="button"
              onClick={() => void loadMembers()}
              className="shrink-0 rounded-lg bg-rose-500/25 px-2.5 py-1 text-[11px] font-bold text-rose-100 hover:bg-rose-500/40 active:scale-[0.98]"
            >
              Retry
            </button>
          </div>
        )}
        {feedback && (
          <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
            {feedback}
          </div>
        )}

        {/* Member Cards (mobile-first; full control per member) */}
        {loading ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Loading members">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-44 animate-pulse rounded-3xl border border-purple-500/20 bg-purple-950/25" />)}
          </div>
        ) : members.length === 0 ? (
          <div className="wo-admin-card rounded-3xl p-8 text-center">
            <p className="text-sm font-bold text-white">No members matched your filter</p>
            <p className="mt-1 text-xs text-slate-400">Try a different search or clear the status filter.</p>
            <button
              type="button"
              onClick={() => { setSearch(''); setStatusFilter('all'); }}
              className="mt-3 rounded-xl bg-gradient-to-r from-[#9333EA] to-[#A855F7] px-4 py-2 text-xs font-bold text-white transition hover:brightness-110 active:scale-[0.98]"
            >
              Show All Members
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {members.map((m) => (
              <article key={m.id} className="wo-admin-card rixos-enter rounded-3xl p-4">
                <div className="flex items-start gap-3">
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-xs font-black text-white ${m.isActive ? 'border-purple-400/50 bg-gradient-to-br from-[#9333EA] to-[#6B21A8] shadow-[0_0_14px_rgba(147,51,234,0.4)]' : 'border-white/15 bg-slate-800'}`}>
                    {m.username.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-black text-white">{m.username}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${m.isActive ? 'border border-emerald-400/50 bg-emerald-500/15 text-emerald-200' : 'border border-rose-400/50 bg-rose-500/15 text-rose-200'}`}>
                        {m.isActive ? 'Active' : 'Frozen'}
                      </span>
                      {m.isWorking && <span className="rounded-full border border-purple-400/40 bg-purple-500/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#e9d5ff]">Working</span>}
                    </div>
                    <div className="truncate text-[11px] text-slate-400">{m.email}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                      <span className="font-mono font-bold text-[#C084FC]">{m.referralCode}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyId(m)}
                        aria-label={`Copy member ID ${m.referralCode}`}
                        className="rounded-md border border-purple-400/35 bg-purple-950/50 px-1.5 py-0.5 text-[9px] font-bold text-fuchsia-200 transition hover:bg-purple-800/50 active:scale-95"
                      >
                        Copy
                      </button>
                      <span>· {m.role} · Rank {m.differentialRankId ?? 0}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-black/40 px-2 py-2">
                    <div className="truncate text-xs font-black text-white">${formatUsdtDisplay(m.activePackageUsdt)}</div>
                    <div className="text-[9px] font-bold uppercase tracking-widest text-slate-500">Active Pkg</div>
                  </div>
                  <div className="rounded-xl bg-black/40 px-2 py-2">
                    <div className="truncate text-xs font-black text-fuchsia-200">${formatUsdtDisplay(m.mainUsdtBalance)}</div>
                    <div className="text-[9px] font-bold uppercase tracking-widest text-slate-500">Main Wallet</div>
                  </div>
                  <div className="rounded-xl bg-black/40 px-2 py-2">
                    <div className="truncate text-xs font-black text-white">{m.activeDirectCount}</div>
                    <div className="text-[9px] font-bold uppercase tracking-widest text-slate-500">Directs</div>
                  </div>
                </div>
                <div className="mt-2 flex justify-between text-[10px] text-slate-500">
                  <span>Deposited <span className="font-bold text-emerald-300">+${formatUsdtDisplay(m.totalDeposited)}</span></span>
                  <span>Withdrawn <span className="font-bold text-rose-300">−${formatUsdtDisplay(m.totalWithdrawn)}</span></span>
                  <span>Joined {new Date(m.createdAt).toLocaleDateString()}</span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  {m.role === 'MEMBER' && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void handleViewAs(m)}
                        className="min-h-11 rounded-xl bg-gradient-to-r from-[#9333EA] to-[#A855F7] px-3 text-xs font-black uppercase tracking-wider text-white shadow-[0_8px_22px_rgba(147,51,234,0.35)] transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
                      >
                        Login as Member
                      </button>
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void handleViewAs(m, '/portal/dashboard/team')}
                        className="min-h-11 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3 text-xs font-black uppercase tracking-wider text-cyan-100 transition hover:bg-cyan-500/20 active:scale-[0.98] disabled:opacity-40"
                      >
                        View Team
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => void handleToggleStatus(m)}
                    className={`min-h-11 rounded-xl border px-3 text-xs font-black uppercase tracking-wider transition active:scale-[0.98] disabled:opacity-40 ${m.isActive ? 'border-rose-400/45 bg-rose-500/12 text-rose-200 hover:bg-rose-500/20' : 'border-emerald-400/45 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'}`}
                  >
                    {m.isActive ? 'Freeze Account' : 'Activate Account'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => {
                      setWalletModalMember(m);
                      setAdjDirection('CREDIT');
                      setAdjAmount('');
                      setAdjReason('');
                    }}
                    className="min-h-11 rounded-xl border border-fuchsia-400/40 bg-fuchsia-500/12 px-3 text-xs font-black uppercase tracking-wider text-fuchsia-100 transition hover:bg-fuchsia-500/20 active:scale-[0.98] disabled:opacity-40"
                  >
                    Adjust Wallet
                  </button>
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => {
                      setPwModalMember(m);
                      setNewPassword('');
                    }}
                    className="min-h-11 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 text-xs font-black uppercase tracking-wider text-amber-100 transition hover:bg-amber-500/20 active:scale-[0.98] disabled:opacity-40"
                  >
                    Reset Password
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Wallet Adjustment Modal */}
      {walletModalMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm">
          <form
            onSubmit={handleWalletAdjust}
            className="w-full max-w-md rounded-2xl border border-fuchsia-400/40 bg-[#140e29] p-5 shadow-2xl"
          >
            <h2 className="text-sm font-extrabold text-white">
              Adjust Wallet — {walletModalMember.username}
            </h2>
            <p className="mt-1 text-[11px] text-slate-300">
              Current Main Balance: ${formatUsdtDisplay(walletModalMember.mainUsdtBalance, 4)} USDT
            </p>
            <div className="mt-3 space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-slate-300">Direction</label>
                <select
                  value={adjDirection}
                  onChange={(e) => setAdjDirection(e.target.value as 'CREDIT' | 'DEBIT')}
                  className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 text-white"
                >
                  <option value="CREDIT">CREDIT (+ Add USDT)</option>
                  <option value="DEBIT">DEBIT (- Deduct USDT)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-slate-300">Amount (USDT)</label>
                <input
                  type="text"
                  required
                  value={adjAmount}
                  onChange={(e) => setAdjAmount(e.target.value)}
                  placeholder="e.g. 50.0000"
                  className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-300">Reason (logged in AuditLog)</label>
                <input
                  type="text"
                  required
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="e.g. Manual deposit reconciliation"
                  className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 text-white"
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWalletModalMember(null)}
                className="rounded-xl border border-purple-400/30 px-3 py-2 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === walletModalMember.id}
                className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-bold text-white"
              >
                Confirm {adjDirection}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reset Password Modal */}
      {pwModalMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm">
          <form
            onSubmit={handleResetPassword}
            className="w-full max-w-md rounded-2xl border border-amber-400/40 bg-[#140e29] p-5 shadow-2xl"
          >
            <h2 className="text-sm font-extrabold text-white">
              Reset Password — {pwModalMember.username}
            </h2>
            <p className="mt-1 text-[11px] text-slate-300">
              Minimum 8 characters. Action is recorded in AuditLog.
            </p>
            <div className="mt-3 text-xs">
              <label className="mb-1 block text-slate-300">New Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password"
                className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 text-white"
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPwModalMember(null)}
                className="rounded-xl border border-purple-400/30 px-3 py-2 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === pwModalMember.id}
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950"
              >
                Reset Password
              </button>
            </div>
          </form>
        </div>
      )}
    </PortalShell>
  );
}
