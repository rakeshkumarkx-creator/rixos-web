'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import PortalShell from '@/components/PortalShell';
import Link from 'next/link';
import { apiFetch, formatUsdtDisplay } from '@/lib/api';
import { AnimatedMoney } from '@/components/viz';

interface WalletSummaryResponse {
  mainUsdtBalance: string;
  personalRoiWallet: string;
  directLevelWallet: string;
  differentialWallet: string;
  sameRankExtraWallet: string;
  rewardPoolWallet: string;
  blockedDifferential: string;
  totalDeposited: string;
  totalWithdrawn: string;
}

interface DepositConfigResponse {
  companyDepositWalletAddress: string;
  chainId: number;
  usdtContractAddress: string;
  minDepositUsdt: string;
  requiredConfirmations: number;
}

interface DepositRecord {
  id: string;
  txHash: string;
  logIndex: number | null;
  amountUsdt: string;
  status: string;
  createdAt: string;
  verifiedAt?: string | null;
}

interface WithdrawalRecord {
  id: string;
  grossAmount: string;
  netUserAmount: string;
  companyFee: string;
  poolFee: string;
  toAddress: string;
  txHash: string | null;
  status: string;
  createdAt: string;
  processedAt?: string | null;
}

function computeWithdrawalPreview(rawAmount: string): {
  valid: boolean;
  gross: string;
  net90: string;
  company5: string;
  pool5: string;
} {
  const trimmed = rawAmount.trim();
  const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(trimmed);
  if (!match) {
    return { valid: false, gross: '0.0000', net90: '0.0000', company5: '0.0000', pool5: '0.0000' };
  }
  const whole = BigInt(match[1]) * 10_000n;
  const frac = BigInt((match[2] ?? '').padEnd(4, '0'));
  const grossScaled = whole + frac;
  if (grossScaled <= 0n) {
    return { valid: false, gross: '0.0000', net90: '0.0000', company5: '0.0000', pool5: '0.0000' };
  }
  const companyScaled = (grossScaled * 5n) / 100n;
  const poolScaled = (grossScaled * 5n) / 100n;
  const netScaled = grossScaled - companyScaled - poolScaled;
  const fmt = (v: bigint) => `${v / 10_000n}.${(v % 10_000n).toString().padStart(4, '0')}`;
  return {
    valid: grossScaled >= 10n * 10_000n,
    gross: fmt(grossScaled),
    net90: fmt(netScaled),
    company5: fmt(companyScaled),
    pool5: fmt(poolScaled),
  };
}

export default function MemberWalletsPage() {
  const realMoneyEnabled = isRealMoneyOperationsEnabled();

  const [wallets, setWallets] = useState<WalletSummaryResponse | null>(null);
  const [depositConfig, setDepositConfig] = useState<DepositConfigResponse | null>(null);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  const [hideBalance, setHideBalance] = useState(false);
  const [txHash, setTxHash] = useState('');
  const [wdAmount, setWdAmount] = useState('10');
  const [wdAddress, setWdAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadWalletsData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [wal, depCfg, depList, wdList] = await Promise.all([
        apiFetch<WalletSummaryResponse>('/wallets/me'),
        apiFetch<DepositConfigResponse>('/deposits/config').catch(() => null),
        apiFetch<DepositRecord[]>('/deposits'),
        apiFetch<WithdrawalRecord[]>('/withdrawals'),
      ]);
      setWallets(wal);
      setDepositConfig(depCfg);
      setDeposits(Array.isArray(depList) ? depList : []);
      setWithdrawals(Array.isArray(wdList) ? wdList : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load wallet data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWalletsData();
  }, [loadWalletsData]);

  const wdPreview = useMemo(() => computeWithdrawalPreview(wdAmount), [wdAmount]);

  const combinedHistory = useMemo(() => {
    const depRows = deposits.map((d) => ({
      id: d.id,
      kind: 'DEPOSIT (BEP-20)',
      amount: d.amountUsdt,
      detail: d.txHash,
      status: d.status,
      date: d.createdAt,
    }));
    const wdRows = withdrawals.map((w) => ({
      id: w.id,
      kind: w.status === 'REJECTED' ? 'WITHDRAWAL (REFUNDED)' : 'WITHDRAWAL (90/5/5)',
      amount: w.grossAmount,
      detail: `Net $${formatUsdtDisplay(w.netUserAmount)} · To ${w.toAddress}`,
      status: w.status,
      date: w.createdAt,
    }));
    return [...depRows, ...wdRows].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
  }, [deposits, withdrawals]);

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!realMoneyEnabled) return;
    setSubmitting(true);
    setNotice(null);
    try {
      await apiFetch('/deposits', {
        method: 'POST',
        body: JSON.stringify({ txHash: txHash.trim() }),
      });
      setTxHash('');
      setNotice({ text: 'Deposit submitted for verification.' });
      await loadWalletsData();
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : 'Deposit submission failed.',
        isError: true,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!realMoneyEnabled) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `wd-${Date.now()}`;
      await apiFetch('/withdrawals/request', {
        method: 'POST',
        body: JSON.stringify({
          grossAmountUsdt: wdPreview.gross,
          toAddress: wdAddress.trim(),
          idempotencyKey,
        }),
      });
      setWdAddress('');
      setNotice({ text: 'Withdrawal request submitted to escrow.' });
      await loadWalletsData();
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : 'Withdrawal request failed.',
        isError: true,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const walletCards = [
    {
      label: 'Main USDT Balance',
      sub: `Deposited: $${formatUsdtDisplay(wallets?.totalDeposited)} · Withdrawn: $${formatUsdtDisplay(wallets?.totalWithdrawn)}`,
      amount: wallets?.mainUsdtBalance ?? '0.0000',
      tone: 'border-sky-400/40 from-sky-500/20 to-blue-950/35',
    },
    {
      label: 'Personal ROI Wallet',
      sub: 'Daily Spin & Auto ROI Credits',
      amount: wallets?.personalRoiWallet ?? '0.0000',
      tone: 'border-blue-400/40 from-blue-600/20 to-indigo-950/40',
    },
    {
      label: 'Direct / Generation Wallet',
      sub: 'Direct Referral + 21-Level + Excellence Award',
      amount: wallets?.directLevelWallet ?? '0.0000',
      tone: 'border-violet-400/40 from-violet-600/20 to-purple-950/40',
    },
    {
      label: 'Differential Wallet',
      sub: 'Rank Differential Credits',
      amount: wallets?.differentialWallet ?? '0.0000',
      tone: 'border-fuchsia-400/40 from-fuchsia-600/20 to-purple-950/40',
    },
    {
      label: 'Same Rank Extra Wallet',
      sub: '20% Direct Same-Rank Match',
      amount: wallets?.sameRankExtraWallet ?? '0.0000',
      tone: 'border-amber-400/40 from-amber-500/20 to-orange-950/35',
    },
    {
      label: 'Reward Pool Wallet',
      sub: 'Team Business Reward + Champion Pool',
      amount: wallets?.rewardPoolWallet ?? '0.0000',
      tone: 'border-emerald-400/40 from-emerald-600/20 to-teal-950/35',
    },
  ];

  return (
    <PortalShell>
      <div className="space-y-4">
        {/* Safety Gate Banner */}
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <strong>Safety Gate:</strong>{' '}
          <code>REAL_MONEY_OPERATIONS_ENABLED={String(realMoneyEnabled)}</code> —{' '}
          {realMoneyEnabled
            ? 'Live BEP-20 financial operations enabled.'
            : 'Development mode active. Real deposits, withdrawals, payouts, and transfers are disabled.'}
        </div>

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

        {/* Available balance hero: purple gradient accent on black */}
        <section className="wallet-hero rixos-enter relative overflow-hidden rounded-3xl p-5 sm:p-6" aria-label="Available balance">
          <img
            src="/portal/assets/rixos-logo-official.png"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 -top-4 h-32 w-32 rounded-[28px] object-cover opacity-25"
          />
          <div className="relative flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.22em] text-purple-100/90">
                Available Balance
                <button
                  type="button"
                  onClick={() => setHideBalance((v) => !v)}
                  aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
                  className="rounded-full border border-white/30 bg-white/10 px-2 py-0.5 text-[10px] font-bold normal-case tracking-normal text-white backdrop-blur transition hover:bg-white/20"
                >
                  {hideBalance ? 'Show' : 'Hide'}
                </button>
              </div>
              <div className="mt-1.5 text-4xl font-black tracking-tight text-white sm:text-5xl">
                {hideBalance ? '••••••' : <AnimatedMoney value={wallets?.mainUsdtBalance ?? '0'} />}
              </div>
              <div className="mt-1 text-xs text-purple-100/85">
                Overall deposited{' '}
                <strong className="text-white">${formatUsdtDisplay(wallets?.totalDeposited ?? '0')}</strong>
                {' '}· Withdrawn{' '}
                <strong className="text-white">${formatUsdtDisplay(wallets?.totalWithdrawn ?? '0')}</strong>
              </div>
            </div>
          </div>
          <div className="relative mt-5 grid grid-cols-3 gap-2">
            <a
              href="#wallet-deposit"
              className="rounded-2xl bg-white px-3 py-3 text-center text-xs font-black text-purple-950 shadow-lg shadow-black/30 transition hover:brightness-110 active:scale-[0.98]"
            >
              ↑ Deposit
            </a>
            <a
              href="#wallet-withdraw"
              className="rounded-2xl border border-white/35 bg-white/10 px-3 py-3 text-center text-xs font-bold text-white backdrop-blur transition hover:bg-white/20 active:scale-[0.98]"
            >
              ↓ Withdraw
            </a>
            <Link
              href="/dashboard/packages"
              className="rounded-2xl border border-white/35 bg-black/25 px-3 py-3 text-center text-xs font-bold text-white backdrop-blur transition hover:bg-black/40 active:scale-[0.98]"
            >
              Invest
            </Link>
          </div>
        </section>

        {/* 1. Wallet Overview */}
        <section className="wallet-panel rixos-enter rounded-3xl p-4 sm:p-5" style={{ animationDelay: '70ms' }}>
          <h1 className="text-lg font-extrabold text-white sm:text-xl">My Wallets (USDT)</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Live balances from PostgreSQL Wallet &amp; Double-Entry Ledger.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {walletCards.map((card) => (
              <div
                key={card.label}
                className={`rounded-2xl border bg-[#0a0a12] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${card.tone}`}
              >
                <div className="text-xs font-semibold text-slate-200">{card.label}</div>
                <div className="mt-1 text-lg font-black text-white">
                  <AnimatedMoney value={card.amount} />
                </div>
                <div className="mt-1 text-[10px] text-slate-300/80">{card.sub}</div>
              </div>
            ))}
          </div>

          {/* Blocked Differential (Separate Non-Spendable Display) */}
          <div className="mt-3 flex flex-col justify-between gap-2 rounded-xl border border-rose-400/35 bg-rose-950/20 px-4 py-3 sm:flex-row sm:items-center">
            <div>
              <div className="text-xs font-bold text-rose-200">
                Blocked Differential (Non-Spendable)
              </div>
              <div className="text-[11px] text-slate-400">
                Recorded for A &rarr; B &rarr; C rank-blocking audit traceability; cannot be withdrawn.
              </div>
            </div>
            <div className="text-base font-extrabold text-rose-300">
              ${formatUsdtDisplay(wallets?.blockedDifferential ?? '0.0000', 4)} USDT
            </div>
          </div>
        </section>

        {/* 2. Deposit & Withdrawal Interfaces */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* BEP-20 Deposit Interface */}
          <section className="wallet-panel rixos-enter scroll-mt-24 rounded-3xl p-4 sm:p-5" style={{ animationDelay: '140ms' }} id="wallet-deposit">
            <h2 className="text-base font-bold text-white">BEP-20 USDT Deposit</h2>
            <p className="mt-1 text-xs text-slate-400">
              Network: BSC (BEP-20 USDT only) · Minimum Deposit:{' '}
              <strong>{depositConfig?.minDepositUsdt ?? '100'} USDT</strong>
            </p>

            <div className="mt-3 space-y-1.5 rounded-xl border border-white/10 bg-black/60 p-3 text-xs text-slate-300">
              <div>
                <span className="text-slate-400">Company Deposit Address: </span>
                <code className="break-all text-purple-200">
                  {depositConfig?.companyDepositWalletAddress ?? 'Configured on backend'}
                </code>
              </div>
              <div>
                <span className="text-slate-400">USDT Contract: </span>
                <code className="break-all text-slate-300">
                  {depositConfig?.usdtContractAddress ?? 'Configured on backend'}
                </code>
              </div>
              <div>
                <span className="text-slate-400">Required Confirmations: </span>
                <span>{depositConfig?.requiredConfirmations ?? 15}</span>
              </div>
            </div>

            <form onSubmit={handleDepositSubmit} className="mt-3 space-y-3">
              <div>
                <label className="mb-1 block text-xs text-slate-300">BEP-20 Transaction Hash</label>
                <input
                  type="text"
                  required
                  value={txHash}
                  onChange={(e) => setTxHash(e.target.value)}
                  placeholder="0x..."
                  disabled={!realMoneyEnabled || submitting}
                  className="w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500 disabled:opacity-50"
                />
              </div>
              <button
                type="submit"
                disabled={!realMoneyEnabled || submitting}
                className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-3 text-xs font-bold text-white shadow-lg shadow-fuchsia-600/30 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {realMoneyEnabled ? 'Submit BEP-20 Deposit' : 'Disabled (REAL_MONEY_OPERATIONS_ENABLED=false)'}
              </button>
            </form>
          </section>

          {/* 90/5/5 Withdrawal Interface */}
          <section className="wallet-panel rixos-enter scroll-mt-24 rounded-3xl p-4 sm:p-5" style={{ animationDelay: '200ms' }} id="wallet-withdraw">
            <h2 className="text-base font-bold text-white">Request Withdrawal (90 / 5 / 5)</h2>
            <p className="mt-1 text-xs text-slate-400">
              Min: <strong>10 USDT</strong> · Max: <strong>Not Configured</strong> · Total Deduction:{' '}
              <strong>10%</strong>
            </p>

            <form onSubmit={handleWithdrawalSubmit} className="mt-3 space-y-3">
              <div>
                <label className="mb-1 block text-xs text-slate-300">Gross Amount (USDT)</label>
                <input
                  type="text"
                  required
                  value={wdAmount}
                  onChange={(e) => setWdAmount(e.target.value)}
                  placeholder="10.0000"
                  className="w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white"
                />
              </div>

              {/* Live Deduction Breakdown */}
              <div className="rounded-xl border border-white/10 bg-black/60 p-3 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span>Member Receives (90%):</span>
                  <strong className="text-emerald-300">${wdPreview.net90} USDT</strong>
                </div>
                <div className="mt-1 flex justify-between text-slate-400">
                  <span>Company / System Fee (5%):</span>
                  <span>${wdPreview.company5} USDT</span>
                </div>
                <div className="mt-1 flex justify-between text-slate-400">
                  <span>Leadership Champion Pool (5%):</span>
                  <span>${wdPreview.pool5} USDT</span>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-300">Recipient BEP-20 Address</label>
                <input
                  type="text"
                  required
                  value={wdAddress}
                  onChange={(e) => setWdAddress(e.target.value)}
                  placeholder="0x..."
                  disabled={!realMoneyEnabled || submitting}
                  className="w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500 disabled:opacity-50"
                />
              </div>

              <button
                type="submit"
                disabled={!realMoneyEnabled || !wdPreview.valid || submitting}
                className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-3 text-xs font-bold text-white shadow-lg shadow-fuchsia-600/30 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {realMoneyEnabled ? 'Request Withdrawal' : 'Disabled (REAL_MONEY_OPERATIONS_ENABLED=false)'}
              </button>
            </form>
          </section>
        </div>

        {/* 3. Transaction History */}
        <section className="wallet-panel rixos-enter scroll-mt-24 rounded-3xl p-4 sm:p-5" style={{ animationDelay: '260ms' }} id="wallet-history">
          <h2 className="mb-3 text-sm font-bold text-white sm:text-base">
            Deposits, Withdrawals &amp; Refund History
          </h2>

          {loading ? (
            <p className="py-6 text-center text-xs text-slate-300">Loading wallet transactions…</p>
          ) : combinedHistory.length === 0 ? (
            <div className="rounded-xl border border-purple-500/20 bg-black/60/70 p-6 text-center text-xs text-slate-400">
              No deposit or withdrawal transactions recorded yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {combinedHistory.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-purple-500/25 bg-[#0a0a12] p-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-white">{item.kind}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          item.status === 'COMPLETED' || item.status === 'APPROVED'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : item.status === 'PENDING'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <div className="mt-1 break-all text-[11px] text-slate-400">
                      ID: {item.id} · {new Date(item.date).toLocaleString()} · {item.detail}
                    </div>
                  </div>
                  <div className="text-right text-sm font-extrabold text-white">
                    ${formatUsdtDisplay(item.amount, 4)} USDT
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
