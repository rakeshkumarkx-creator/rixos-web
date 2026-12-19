'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay } from '@/lib/api';

interface DepositRow {
  id: string;
  userId: string;
  amountUsdt: string;
  txHash: string;
  logIndex: number | null;
  status: string;
  createdAt: string;
}

interface WithdrawalRow {
  id: string;
  userId: string;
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

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [deps, wds] = await Promise.all([
        apiFetch<DepositRow[]>('/admin/deposits'),
        apiFetch<WithdrawalRow[]>('/admin/withdrawals'),
      ]);
      setDeposits(Array.isArray(deps) ? deps : []);
      setWithdrawals(Array.isArray(wds) ? wds : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load finance queues.');
    } finally {
      setLoading(false);
    }
  }, []);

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
            Verify deposits (BEP-20 checks + confirmations), settle withdrawals 90/5/5, or reject
            with refund. Verify/approve actions are disabled{' '}
            {!realMoneyEnabled ? 'while REAL_MONEY_OPERATIONS_ENABLED=false' : 'only when you lack funds/eligibility'}.
          </p>
        </section>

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
                    · {d.status} · User {d.userId.slice(0, 8)}…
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
                          `Verify deposit ${d.id} ($${formatUsdtDisplay(d.amountUsdt)} USDT, TX ${String(d.txHash).slice(0, 18)}…)? Funds will be credited after BEP-20 checks.`,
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
          {loading ? (
            <p className="py-6 text-center text-xs text-slate-300">Loading withdrawals…</p>
          ) : withdrawals.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">No withdrawal requests.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {withdrawals.map((w) => (
                <div
                  key={w.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 lg:flex-row lg:items-center"
                >
                  <div className="text-[11px] text-slate-300">
                    <span className="font-bold text-white">${formatUsdtDisplay(w.grossAmount)} USDT</span>{' '}
                    · {w.status} · User {w.userId.slice(0, 8)}…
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
                      onClick={() =>
                        void act(
                          w.id,
                          () => apiFetch(`/admin/withdrawals/${w.id}/approve`, { method: 'POST' }),
                          'Withdrawal approved and settled 90/5/5.',
                          `Approve withdrawal ${w.id} ($${formatUsdtDisplay(w.grossAmount)} USDT gross, $${formatUsdtDisplay(w.netUserAmount)} net, 90/5/5 split)?`,
                        )
                      }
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
