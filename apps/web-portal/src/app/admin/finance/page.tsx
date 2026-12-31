'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay } from '@/lib/api';
import { txStatusLabel } from '@/lib/simple-labels';

interface RowUser {
  username?: string;
  referralCode?: string;
  email?: string;
}

function userLabel(userId: string, user?: RowUser): string {
  if (user?.username) {
    return user.referralCode ? `${user.username} (${user.referralCode})` : user.username;
  }
  return `User ${userId.slice(0, 8)}…`;
}

interface DepositRow {
  id: string;
  userId: string;
  user?: RowUser;
  amountUsdt: string;
  txHash: string;
  logIndex: number | null;
  status: string;
  createdAt: string;
}

interface DepositConfig {
  companyDepositWalletAddress: string;
  chainId: number;
  usdtContractAddress: string;
  minDepositUsdt: string;
  requiredConfirmations: number;
}

interface WithdrawalRow {
  id: string;
  userId: string;
  user?: RowUser;
  grossAmount: string;
  netUserAmount: string;
  companyFee: string;
  poolFee: string;
  toAddress: string;
  status: string;
  createdAt: string;
}

export default function AdminFinancePage() {
  const realMoneyEnabled = isRealMoneyOperationsEnabled();
  const [deposits, setDeposits] = useState<DepositRow[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [depositConfig, setDepositConfig] = useState<DepositConfig | null>(null);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [wdStateFilter, setWdStateFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED' | 'REJECTED'>('ALL');
  const [wdSearch, setWdSearch] = useState('');
  const [wdMin, setWdMin] = useState('');
  const [wdMax, setWdMax] = useState('');
  const [selectedWd, setSelectedWd] = useState<string[]>([]);

  const filteredWithdrawals = useMemo(() => {
    const q = wdSearch.trim().toLowerCase();
    const min = wdMin.trim() ? Number(wdMin) : null;
    const max = wdMax.trim() ? Number(wdMax) : null;
    return withdrawals.filter((w) => {
      if (wdStateFilter !== 'ALL' && w.status !== wdStateFilter) return false;
      if (min !== null && Number.isFinite(min) && Number(w.grossAmount) < min) return false;
      if (max !== null && Number.isFinite(max) && Number(w.grossAmount) > max) return false;
      if (q) {
        const hay = `${w.user?.username ?? ''} ${w.user?.referralCode ?? ''} ${w.userId} ${w.toAddress}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [withdrawals, wdStateFilter, wdSearch, wdMin, wdMax]);

  const filteredTotals = useMemo(
    () => ({
      gross: filteredWithdrawals.reduce((a, w) => a + Number(w.grossAmount || 0), 0),
      charges: filteredWithdrawals.reduce((a, w) => a + Number(w.companyFee || 0) + Number(w.poolFee || 0), 0),
      net: filteredWithdrawals.reduce((a, w) => a + Number(w.netUserAmount || 0), 0),
    }),
    [filteredWithdrawals],
  );
  const selectedNetTotal = withdrawals
    .filter((w) => selectedWd.includes(w.id))
    .reduce((a, w) => a + Number(w.netUserAmount || 0), 0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [deps, wds, depCfg] = await Promise.all([
        apiFetch<DepositRow[]>('/admin/deposits'),
        apiFetch<WithdrawalRow[]>('/admin/withdrawals'),
        apiFetch<DepositConfig>('/deposits/config').catch(() => null),
      ]);
      setDepositConfig(depCfg);
      setDeposits(Array.isArray(deps) ? deps : []);
      setWithdrawals(Array.isArray(wds) ? wds : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load finance queues.');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleBulkApprove = async () => {
    const ids = selectedWd.filter((id) =>
      withdrawals.some((w) => w.id === id && w.status === 'PENDING'),
    );
    if (ids.length === 0) return;
    if (
      !window.confirm(
        `Approve and pay ${ids.length} selected withdrawal(s) from the company wallet? Total to pay $${selectedNetTotal.toFixed(2)} USDT.`,
      )
    ) {
      return;
    }
    setBusyId('bulk');
    setError(null);
    setNotice(null);
    let ok = 0;
    const failed: string[] = [];
    for (const id of ids) {
      try {
        await apiFetch(`/admin/withdrawals/${id}/approve`, {
          method: 'POST',
          body: JSON.stringify({ autoPayout: true }),
        });
        ok += 1;
      } catch {
        failed.push(id.slice(0, 8));
      }
    }
    setSelectedWd([]);
    setBusyId(null);
    setNotice(
      failed.length
        ? { text: `Approved ${ok} withdrawal(s). Failed: ${failed.join(', ')}.`, isError: true }
        : { text: `Approved & paid ${ok} withdrawal(s).` },
    );
    await load();
  };

  const handleExportWithdrawalsCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      ['Request ID', 'Member', 'Referral ID', 'Gross', 'Charges', 'Net', 'Wallet Address', 'State', 'Date'].join(','),
      ...filteredWithdrawals.map((w) =>
        [
          w.id,
          w.user?.username ?? w.userId,
          w.user?.referralCode ?? '',
          w.grossAmount,
          `${Number(w.companyFee || 0) + Number(w.poolFee || 0)}`,
          w.netUserAmount,
          w.toAddress,
          w.status,
          w.createdAt,
        ]
          .map(esc)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rixos-withdrawals.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (id: string, run: () => Promise<unknown>, okText: string, confirmText: string) => {
    if (!window.confirm(confirmText)) return;
    setBusyId(id);
    setNotice(null);
    try {
      await run();
      setNotice({ text: okText });
      await load();
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : 'Action failed.', isError: true });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PortalShell requireAdmin>
      <div className="space-y-4">
        <section className="rixos-glass rounded-2xl p-4">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">
            Deposits &amp; Withdrawals
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Check deposits, credit the money, approve withdrawals (member 90%, company 5%, pool 5%). If you reject, the money goes back to the member wallet
            with refund. Verify/approve actions are disabled{' '}
            {!realMoneyEnabled ? 'while live operations are disabled' : 'only when you lack funds/eligibility'}.
          </p>
        </section>


        {depositConfig?.companyDepositWalletAddress && (
          <section className="wo-admin-card rounded-3xl p-4 sm:p-5" aria-label="Company deposit address">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=8&data=${encodeURIComponent(depositConfig.companyDepositWalletAddress)}`}
                alt="QR code for company deposit wallet address"
                className="h-32 w-32 shrink-0 rounded-2xl border border-purple-400/30 bg-white p-1.5"
                loading="lazy"
              />
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-black text-white">Company ka Deposit Wallet Address</h2>
                <p className="mt-1 break-all font-mono text-xs leading-relaxed text-[#C084FC]">
                  {depositConfig.companyDepositWalletAddress}
                </p>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Minimum deposit {depositConfig.minDepositUsdt} USDT · Money is credited automatically after network confirmation
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(depositConfig.companyDepositWalletAddress);
                      setCopiedAddress(true);
                      window.setTimeout(() => setCopiedAddress(false), 2000);
                    } catch {
                      setCopiedAddress(false);
                    }
                  }}
                  className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#9333EA] to-[#A855F7] px-4 text-xs font-black uppercase tracking-wider text-white shadow-[0_8px_22px_rgba(147,51,234,0.4)] transition hover:brightness-110 active:scale-[0.98]"
                >
                  {copiedAddress ? 'Copied ✓' : 'Copy Address'}
                </button>
              </div>
            </div>
          </section>
        )}

        {error && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            <span><b>Could not load data.</b> {error}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="shrink-0 rounded-lg border border-rose-300/50 px-2.5 py-1 text-[11px] font-bold text-rose-100 hover:bg-rose-500/25"
            >
              Retry
            </button>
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
          <h2 className="text-sm font-bold text-white">Deposit Requests</h2>
          {loading ? (
            <p className="py-6 text-center text-xs text-slate-300">Loading deposits…</p>
          ) : deposits.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">No deposit requests.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {deposits.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 lg:flex-row lg:items-center"
                >
                  <div className="text-[11px] text-slate-300">
                    <span className="font-bold text-white">${formatUsdtDisplay(d.amountUsdt)} USDT</span>{' '}
                    · {txStatusLabel(d.status)} · <Link href={`/admin/members/${d.userId}`} className="font-semibold text-violet-200 underline decoration-violet-400/40 underline-offset-2 hover:text-white">{userLabel(d.userId, d.user)}</Link>
                    <div className="break-all text-slate-500">
                      Tx: {d.txHash}
                      {d.logIndex !== null ? ` · Log #${d.logIndex}` : ''} ·{' '}
                      {new Date(d.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={!realMoneyEnabled || busyId !== null}
                      onClick={() =>
                        void act(
                          d.id,
                          () => apiFetch(`/admin/deposits/${d.id}/verify`, { method: 'POST' }),
                          'Deposit verified and credited.',
                          `Verify deposit ${d.id} ($${formatUsdtDisplay(d.amountUsdt)} USDT, TX ${String(d.txHash).slice(0, 18)}…)? Money will be credited after checking.`,
                        )
                      }
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      disabled={busyId !== null || !rejectReason.trim()}
                      onClick={() =>
                        void act(
                          d.id,
                          () =>
                            apiFetch(`/admin/deposits/${d.id}/reject`, {
                              method: 'POST',
                              body: JSON.stringify({ reason: rejectReason.trim() }),
                            }),
                          'Deposit rejected.',
                          `Reject deposit ${d.id} ($${formatUsdtDisplay(d.amountUsdt)} USDT) with reason "${rejectReason.trim()}"?`,
                        )
                      }
                      className="rounded-lg border border-rose-400/40 px-3 py-1.5 text-[11px] font-bold text-rose-300 disabled:opacity-40"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <label className="mt-3 block text-[11px] text-slate-400">
            Rejection reason (required, applies to the next Reject click)
            <input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Address verification failed"
              className="mt-1 w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500"
            />
          </label>
        </section>

        <section className="rixos-glass rounded-2xl p-4">
          <h2 className="text-sm font-bold text-white">Withdrawal Requests (90 / 5 / 5)</h2>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-[11px] text-slate-400">
              State
              <select
                value={wdStateFilter}
                onChange={(e) => setWdStateFilter(e.target.value as typeof wdStateFilter)}
                className="mt-1 block rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white"
              >
                <option value="ALL">All</option>
                <option value="PENDING">Awaiting approval</option>
                <option value="COMPLETED">Completed</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </label>
            <label className="min-w-44 flex-1 text-[11px] text-slate-400">
              Member
              <input
                value={wdSearch}
                onChange={(e) => setWdSearch(e.target.value)}
                placeholder="Name, Referral ID or wallet address…"
                className="mt-1 block w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500"
              />
            </label>
            <label className="text-[11px] text-slate-400">
              Min Amount
              <input type="number" min="0" value={wdMin} onChange={(e) => setWdMin(e.target.value)} placeholder="0.00" className="mt-1 block w-24 rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500" />
            </label>
            <label className="text-[11px] text-slate-400">
              Max Amount
              <input type="number" min="0" value={wdMax} onChange={(e) => setWdMax(e.target.value)} placeholder="No limit" className="mt-1 block w-24 rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500" />
            </label>
            <button
              type="button"
              onClick={() => { setWdStateFilter('ALL'); setWdSearch(''); setWdMin(''); setWdMax(''); setSelectedWd([]); }}
              className="rounded-xl border border-purple-400/40 bg-purple-500/15 px-3.5 py-2 text-xs font-bold text-purple-100 transition hover:bg-purple-500/25"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={handleExportWithdrawalsCsv}
              disabled={filteredWithdrawals.length === 0}
              className="rounded-xl border border-purple-400/40 bg-purple-500/15 px-3.5 py-2 text-xs font-bold text-purple-100 transition hover:bg-purple-500/25 disabled:opacity-40"
            >
              Export CSV
            </button>
          </div>
          {!loading && (
            <p className="mt-2 text-[11px] text-slate-400">
              {filteredWithdrawals.length} row(s) · Gross ${formatUsdtDisplay(filteredTotals.gross.toFixed(4))} · Charges $
              {formatUsdtDisplay(filteredTotals.charges.toFixed(4))} · Net ${formatUsdtDisplay(filteredTotals.net.toFixed(4))} · Oldest first
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-purple-500/25 bg-black/30 p-2.5">
            <span className="text-[11px] font-bold text-slate-300">Bulk approve:</span>
            {[10, 25, 50, 100].map((n) => (
              <button
                key={n}
                type="button"
                disabled={busyId !== null}
                onClick={() =>
                  setSelectedWd(
                    filteredWithdrawals.filter((w) => w.status === 'PENDING').slice(0, n).map((w) => w.id),
                  )
                }
                className="rounded-lg border border-purple-400/40 bg-purple-500/15 px-2.5 py-1.5 text-[11px] font-bold text-purple-100 transition hover:bg-purple-500/25 disabled:opacity-40"
              >
                First {n}
              </button>
            ))}
            <button
              type="button"
              disabled={busyId !== null || selectedWd.length === 0}
              onClick={() => setSelectedWd([])}
              className="rounded-lg border border-white/20 bg-white/5 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 transition hover:bg-white/10 disabled:opacity-40"
            >
              Clear
            </button>
            <span className="text-[11px] text-slate-300">
              Selected: {selectedWd.length} request(s) · Net total ${formatUsdtDisplay(selectedNetTotal.toFixed(4))}
            </span>
            <button
              type="button"
              disabled={busyId !== null || selectedWd.length === 0 || !realMoneyEnabled}
              onClick={() => void handleBulkApprove()}
              className="ml-auto rounded-lg bg-emerald-600 px-3.5 py-1.5 text-[11px] font-black uppercase tracking-wider text-white transition hover:brightness-110 disabled:opacity-40"
            >
              {busyId === 'bulk' ? 'Paying…' : 'Approve & Pay Selected'}
            </button>
          </div>
          {loading ? (
            <p className="py-6 text-center text-xs text-slate-300">Loading withdrawals…</p>
          ) : filteredWithdrawals.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">
              {withdrawals.length === 0 ? 'No withdrawal requests.' : 'No withdrawal requests match these filters.'}
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {filteredWithdrawals.map((w) => (
                <div
                  key={w.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 lg:flex-row lg:items-center"
                >
                  <div className="text-[11px] text-slate-300">
                    {w.status === 'PENDING' && (
                      <input
                        type="checkbox"
                        checked={selectedWd.includes(w.id)}
                        disabled={busyId !== null}
                        onChange={(e) =>
                          setSelectedWd((prev) =>
                            e.target.checked ? [...prev, w.id] : prev.filter((x) => x !== w.id),
                          )
                        }
                        aria-label={`Select withdrawal ${w.id}`}
                        className="mr-1.5 h-4 w-4 align-middle accent-violet-500"
                      />
                    )}
                    <span className="font-bold text-white">${formatUsdtDisplay(w.grossAmount)} USDT</span>{' '}
                    · {txStatusLabel(w.status)} · <Link href={`/admin/members/${w.userId}`} className="font-semibold text-violet-200 underline decoration-violet-400/40 underline-offset-2 hover:text-white">{userLabel(w.userId, w.user)}</Link>
                    <div className="break-all text-slate-500">
                      Net ${formatUsdtDisplay(w.netUserAmount)} · Fee ${formatUsdtDisplay(w.companyFee)} ·
                      Pool ${formatUsdtDisplay(w.poolFee)} · To {w.toAddress} ·{' '}
                      {new Date(w.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={!realMoneyEnabled || busyId !== null}
                      onClick={() => {
                        const txHashInput = window.prompt(
                          `Approve payout of ${formatUsdtDisplay(w.netUserAmount)} USDT to ${w.toAddress}?\nLeave blank to send automatically from the company wallet, or paste the manual payment transaction hash:`,
                        );
                        if (txHashInput === null) return;
                        const txHash = txHashInput.trim();
                        if (txHash && !/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
                          setNotice({ text: 'Transaction hash format is not correct. Please check and paste again.', isError: true });
                          return;
                        }
                        void act(
                          w.id,
                          () =>
                            apiFetch(`/admin/withdrawals/${w.id}/approve`, {
                              method: 'POST',
                              body: JSON.stringify(txHash ? { txHash } : { autoPayout: true }),
                            }),
                          'Withdrawal completed and settled 90/5/5.',
                          txHash
                            ? `Complete withdrawal ${w.id}? Payable $${formatUsdtDisplay(w.netUserAmount)} USDT to ${w.toAddress} (gross $${formatUsdtDisplay(w.grossAmount)}, 90/5/5 split), tx ${txHash.slice(0, 18)}…`
                            : `Approve and send $${formatUsdtDisplay(w.netUserAmount)} USDT from the company wallet to ${w.toAddress}? (Total $${formatUsdtDisplay(w.grossAmount)} — member 90%, company 5%, pool 5%)`,
                        );
                      }}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId !== null || !rejectReason.trim()}
                      onClick={() =>
                        void act(
                          w.id,
                          () =>
                            apiFetch(`/admin/withdrawals/${w.id}/reject`, {
                              method: 'POST',
                              body: JSON.stringify({ reason: rejectReason.trim() }),
                            }),
                          'Withdrawal rejected and refunded.',
                          `Reject withdrawal ${w.id} ($${formatUsdtDisplay(w.grossAmount)} USDT) with reason "${rejectReason.trim()}"? The amount will be refunded.`,
                        )
                      }
                      className="rounded-lg border border-rose-400/40 px-3 py-1.5 text-[11px] font-bold text-rose-300 disabled:opacity-40"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </PortalShell>
  );
}
