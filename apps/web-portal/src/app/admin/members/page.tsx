'use client';

import React, { useCallback, useEffect, useState } from 'react';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay } from '@/lib/api';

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

  const handleViewAs = async (m: AdminMemberRow) => {
    if (!window.confirm(`Start full-access View-As session as ${m.username} (${m.referralCode})? Your actions will be audit-logged under your admin account.`)) return;
    setBusyId(m.id);
    setError(null);
    try {
      await apiFetch(`/admin/members/${m.id}/view-as`, { method: 'POST' });
      // Impersonated session cookie is set by the backend — reload as the member.
      window.location.href = '/portal/dashboard';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start View-As session.');
      setBusyId(null);
    }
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

  return (
    <PortalShell requireAdmin>
      <div className="space-y-4">
        <div className="rixos-glass rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-extrabold text-white">Member Control Center</h1>
              <p className="mt-0.5 text-xs text-slate-300">
                Search members, freeze/activate accounts, operate dashboards in full-access audited View-As mode, adjust wallets, or reset passwords.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadMembers()}
              className="rounded-xl border border-purple-400/35 bg-[#120d26] px-3 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-800/40"
            >
              Refresh
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadMembers();
            }}
            className="mt-4 flex flex-wrap gap-2"
          >
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search username, email, referral code, or ID..."
              className="min-w-[220px] flex-1 rounded-xl border border-purple-400/30 bg-[#120d26] px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'frozen')}
              className="rounded-xl border border-purple-400/30 bg-[#120d26] px-3 py-2 text-xs text-white"
            >
              <option value="all">All Status</option>
              <option value="active">Active Only</option>
              <option value="frozen">Frozen Only</option>
            </select>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-bold text-white hover:brightness-110"
            >
              Search
            </button>
          </form>
        </div>

        {error && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200">
            <span><b>Could not load data.</b> {error}</span>
            <button
              type="button"
              onClick={() => void loadMembers()}
              className="shrink-0 rounded-lg border border-rose-300/50 px-2.5 py-1 text-[11px] font-bold text-rose-100 hover:bg-rose-500/25"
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

        <div className="rixos-glass rounded-2xl p-4">
          {loading ? (
            <div className="text-xs text-slate-300">Loading members…</div>
          ) : members.length === 0 ? (
            <div className="text-xs text-slate-400">No members matched your filter.</div>
          ) : (
            <div className="wo-table-scroll overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-purple-500/20 text-[10px] uppercase text-slate-400">
                    <th className="py-2 pr-3">Member</th>
                    <th className="py-2 pr-3">Role / Rank</th>
                    <th className="py-2 pr-3">Active Pkg</th>
                    <th className="py-2 pr-3">Main Wallet</th>
                    <th className="py-2 pr-3">Dep / Wd</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Admin Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-purple-500/15">
                  {members.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-white">{m.username}</div>
                        <div className="text-[10px] text-slate-400">{m.email}</div>
                        <div className="font-mono text-[10px] text-purple-300">{m.referralCode}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="text-slate-200">{m.role}</div>
                        <div className="text-[10px] text-slate-400">
                          Rank {m.differentialRankId ?? 0} · {m.activeDirectCount} directs
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-white">
                        ${formatUsdtDisplay(m.activePackageUsdt)}
                      </td>
                      <td className="py-2.5 pr-3 font-bold text-fuchsia-300">
                        ${formatUsdtDisplay(m.mainUsdtBalance)}
                      </td>
                      <td className="py-2.5 pr-3 text-[11px] text-slate-300">
                        <div>+${formatUsdtDisplay(m.totalDeposited)}</div>
                        <div className="text-slate-400">-${formatUsdtDisplay(m.totalWithdrawn)}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            m.isActive
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {m.isActive ? 'ACTIVE' : 'FROZEN'}
                        </span>
                      </td>
                      <td className="py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {m.role === 'MEMBER' && (
                            <button
                              type="button"
                              disabled={busyId === m.id}
                              onClick={() => void handleViewAs(m)}
                              className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-2 py-1 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                            >
                              View-As
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyId === m.id}
                            onClick={() => void handleToggleStatus(m)}
                            className={`rounded-lg border px-2 py-1 text-[10px] font-semibold disabled:opacity-50 ${
                              m.isActive
                                ? 'border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                                : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                            }`}
                          >
                            {m.isActive ? 'Freeze' : 'Activate'}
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
                            className="rounded-lg border border-fuchsia-400/40 bg-fuchsia-500/15 px-2 py-1 text-[10px] font-semibold text-fuchsia-200 hover:bg-fuchsia-500/25 disabled:opacity-50"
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
                            className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                          >
                            Reset PW
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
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
