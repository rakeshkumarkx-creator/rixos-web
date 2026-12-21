'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import PortalShell from '@/components/PortalShell';
import { AnimatedMoney } from '@/components/viz';
import { apiFetch, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';
import QRCode from 'react-qr-code';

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

interface IncomeTransactionRow {
  id: string;
  incomeType: string;
  incomeAmount: string;
  entryStatus: string;
  transactionDate: string;
}

interface IncomeSummaryRow {
  totalIncomeUsdt: string;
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

const INCOME_LABELS: Record<string, { title: string; sub: string }> = {
  PERSONAL_ROI: { title: 'ROI Income', sub: 'Daily Spin ROI' },
  DIRECT_REFERRAL: { title: 'Direct Income', sub: 'Direct Referral 5%' },
  GENERATION_LEVEL: { title: 'Level Income', sub: '21-Level Generation' },
  EXCELLENCE_AWARD: { title: 'Excellence Award', sub: 'Pair Matching' },
  TEAM_BUSINESS_REWARD: { title: 'Team Reward', sub: 'Team Business Reward' },
  DIFFERENTIAL_INCOME: { title: 'Differential Income', sub: 'Rank Differential' },
  SAME_RANK_EXTRA_20: { title: 'Same Rank Extra', sub: '20% Direct Match' },
  CHAMPION_POOL_PAYOUT: { title: 'Champion Pool', sub: 'Pool Payout' },
  CAPPED_OVERFLOW: { title: 'Capped Overflow', sub: 'Blocked by Cap' },
};

function txStatusLabel(status: string): string {
  if (status === 'VERIFIED' || status === 'COMPLETED' || status === 'APPROVED' || status === 'CREDITED') return 'Completed';
  if (status === 'PENDING') return 'Pending';
  if (status === 'BLOCKED') return 'Blocked';
  if (status === 'REVERSED' || status === 'REJECTED') return 'Rejected';
  return status;
}

export default function MemberWalletsPage() {
  const realMoneyEnabled = isRealMoneyOperationsEnabled();

  const [wallets, setWallets] = useState<WalletSummaryResponse | null>(null);
  const [depositConfig, setDepositConfig] = useState<DepositConfigResponse | null>(null);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [incomeTxs, setIncomeTxs] = useState<IncomeTransactionRow[]>([]);
  const [totalEarnings, setTotalEarnings] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  const [hideBalance, setHideBalance] = useState(false);
  const [showAllTx, setShowAllTx] = useState(false);
  const [txHash, setTxHash] = useState('');
  const [depositAmount, setDepositAmount] = useState('100');
  const [addressCopied, setAddressCopied] = useState(false);
  const [wdAmount, setWdAmount] = useState('10');
  const [wdAddress, setWdAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const loadWalletsData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [wal, depCfg, depList, wdList, incList, incSummary] = await Promise.all([
        apiFetch<WalletSummaryResponse>('/wallets/me'),
        apiFetch<DepositConfigResponse>('/deposits/config').catch(() => null),
        apiFetch<DepositRecord[]>('/deposits'),
        apiFetch<WithdrawalRecord[]>('/withdrawals'),
        apiFetch<IncomeTransactionRow[]>('/income-reports/transactions').catch(() => [] as IncomeTransactionRow[]),
        apiFetch<IncomeSummaryRow[]>('/income-reports/summary?period=monthly').catch(() => null),
      ]);
      setWallets(wal);
      setDepositConfig(depCfg);
      setDeposits(Array.isArray(depList) ? depList : []);
      setWithdrawals(Array.isArray(wdList) ? wdList : []);
      setIncomeTxs(Array.isArray(incList) ? incList : []);
      setTotalEarnings(incSummary ? sumUsdt4(incSummary.map((r) => r.totalIncomeUsdt)) : null);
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

  const depositPayment = useMemo(() => {
    const to = depositConfig?.companyDepositWalletAddress ?? '';
    const contract = depositConfig?.usdtContractAddress ?? '';
    const chainId = depositConfig?.chainId ?? 56;
    const amt = depositAmount.trim();
    let atomic: string | null = null;
    if (/^\d+(\.\d{1,18})?$/.test(amt)) {
      const [whole, frac = ''] = amt.split('.');
      atomic = (BigInt(whole || '0') * 10n ** 18n + BigInt((frac + '0'.repeat(18)).slice(0, 18) || '0')).toString();
    }
    const eip681 = to && contract && atomic
      ? `ethereum:${contract}@${chainId}/transfer?address=${to}&uint256=${atomic}`
      : to;
    return {
      to,
      contract,
      chainId,
      amt,
      atomic,
      eip681,
      metamask: to && contract && atomic
        ? `https://link.metamask.io/send/${contract}@${chainId}/transfer?address=${to}&uint256=${atomic}`
        : '',
      trust: to && contract && atomic
        ? `https://link.trustwallet.com/send?asset=c714_t${contract}&address=${to}&amount=${amt}`
        : '',
    };
  }, [depositConfig, depositAmount]);

  const handleCopyDepositAddress = useCallback(async () => {
    const addr = depositConfig?.companyDepositWalletAddress ?? '';
    if (!addr) return;
    try {
      await navigator.clipboard.writeText(addr);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = addr;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setAddressCopied(true);
    window.setTimeout(() => setAddressCopied(false), 2000);
  }, [depositConfig]);

  const pendingWithdrawal = useMemo(
    () => sumUsdt4(withdrawals.filter((w) => w.status === 'PENDING').map((w) => w.grossAmount)),
    [withdrawals],
  );
  const totalBalance = useMemo(
    () => sumUsdt4([wallets?.mainUsdtBalance ?? '0', pendingWithdrawal]),
    [wallets, pendingWithdrawal],
  );

  const combinedHistory = useMemo(() => {
    const depRows = deposits.map((d) => ({
      id: `dep-${d.id}`,
      tone: 'in' as const,
      title: 'Deposit',
      sub: 'USDT (BEP-20)',
      amount: d.amountUsdt,
      statusLabel: txStatusLabel(d.status),
      date: d.createdAt,
      depositId: d.id as string | undefined,
      rawStatus: d.status as string | undefined,
    }));
    const wdRows = withdrawals.map((w) => ({
      depositId: undefined as string | undefined,
      rawStatus: undefined as string | undefined,
      id: `wd-${w.id}`,
      tone: 'out' as const,
      title: 'Withdrawal',
      sub: 'USDT (BEP-20)',
      amount: w.grossAmount,
      statusLabel: txStatusLabel(w.status),
      date: w.createdAt,
    }));
    const incRows = incomeTxs.map((t) => {
      const label = INCOME_LABELS[t.incomeType] ?? { title: t.incomeType, sub: 'Income' };
      return {
        depositId: undefined as string | undefined,
        rawStatus: undefined as string | undefined,
        id: `inc-${t.id}`,
        tone: 'in' as const,
        title: label.title,
        sub: label.sub,
        amount: t.incomeAmount,
        statusLabel: txStatusLabel(t.entryStatus),
        date: t.transactionDate,
      };
    });
    return [...depRows, ...wdRows, ...incRows].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
  }, [deposits, withdrawals, incomeTxs]);

  const visibleHistory = showAllTx ? combinedHistory : combinedHistory.slice(0, 8);

  const subWallets = [
    { label: 'Personal ROI', amount: wallets?.personalRoiWallet ?? '0' },
    { label: 'Direct / Level', amount: wallets?.directLevelWallet ?? '0' },
    { label: 'Differential', amount: wallets?.differentialWallet ?? '0' },
    { label: 'Same Rank Extra', amount: wallets?.sameRankExtraWallet ?? '0' },
    { label: 'Reward Pool', amount: wallets?.rewardPoolWallet ?? '0' },
  ];

  const runVerifyDeposit = async (depositId: string): Promise<string> => {
    const res = await apiFetch<{
      deduplicated?: boolean;
      awaitingConfirmations?: boolean;
      confirmations?: number;
      requiredConfirmations?: number;
      manualReviewRequired?: boolean;
      reason?: string;
      deposit?: { status?: string; amountUsdt?: string };
    }>(`/deposits/${depositId}/verify`, { method: 'POST' });
    if (res.manualReviewRequired) {
      return res.reason ?? 'Deposit queued for manual admin review.';
    }
    if (res.awaitingConfirmations) {
      return `Transaction found on-chain. ${res.confirmations ?? 0}/${res.requiredConfirmations ?? '?'} confirmations — tap Verify Now again in a few minutes.`;
    }
    if (res.deduplicated && res.deposit?.status !== 'VERIFIED') {
      return 'Deposit is being processed. Tap Verify Now again shortly.';
    }
    return `Deposit verified and credited: $${res.deposit?.amountUsdt ?? ''} USDT.`;
  };

  const handleVerifyDeposit = async (depositId: string) => {
    setVerifyingId(depositId);
    setNotice(null);
    try {
      const text = await runVerifyDeposit(depositId);
      setNotice({ text });
      await loadWalletsData();
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : 'Verification failed. Please try again shortly.',
        isError: true,
      });
    } finally {
      setVerifyingId(null);
    }
  };

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!realMoneyEnabled) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const created = await apiFetch<{ id: string }>('/deposits', {
        method: 'POST',
        body: JSON.stringify({ txHash: txHash.trim() }),
      });
      setTxHash('');
      try {
        const text = await runVerifyDeposit(created.id);
        setNotice({ text });
      } catch {
        setNotice({ text: 'Deposit submitted. Tap “Verify Now” on the transaction once it appears on-chain.' });
      }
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

  const mask = (v: string) => (hideBalance ? '••••••' : v);

  return (
    <PortalShell>
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">My Wallet</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Manage your USDT (BEP-20) wallet, deposit, withdraw and view transactions.
          </p>
        </div>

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

        {/* Wallet Overview */}
        <section className="wo-wallet-card rixos-enter rounded-3xl p-5 sm:p-6" aria-label="Wallet overview">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">
                Total Wallet Balance
                <button
                  type="button"
                  onClick={() => setHideBalance((v) => !v)}
                  aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
                  className="rounded-full border border-purple-400/40 bg-purple-950/50 px-2 py-0.5 text-[10px] font-bold normal-case tracking-normal text-fuchsia-100 transition hover:bg-purple-800/50"
                >
                  {hideBalance ? 'Show' : 'Hide'}
                </button>
              </div>
              <div className="mt-1 truncate text-4xl font-black tracking-tight text-white sm:text-5xl">
                {hideBalance ? '••••••' : <AnimatedMoney value={totalBalance} />}
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 text-[10px] font-black text-emerald-300">₮</span>
                USDT (BEP-20)
              </div>
            </div>
            <svg viewBox="0 0 120 120" className="h-20 w-20 shrink-0 sm:h-24 sm:w-24" aria-hidden="true">
              <defs>
                <radialGradient id="woCoin" cx="0.35" cy="0.3" r="0.9">
                  <stop offset="0%" stopColor="#c084fc" />
                  <stop offset="55%" stopColor="#7c3aed" />
                  <stop offset="100%" stopColor="#2e1065" />
                </radialGradient>
              </defs>
              <ellipse cx="60" cy="104" rx="42" ry="9" fill="rgba(168,85,247,0.45)" />
              <circle cx="60" cy="58" r="44" fill="url(#woCoin)" stroke="#ddd6fe" strokeWidth="2.5" />
              <circle cx="60" cy="58" r="36" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" />
              <text x="60" y="74" textAnchor="middle" fontSize="42" fontWeight="900" fill="#ffffff">₮</text>
            </svg>
          </div>

          <div className="my-4 border-t border-white/10" />

          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Available Balance</div>
              <div className="mt-0.5 text-lg font-black text-white sm:text-xl">
                {mask(`$${formatUsdtDisplay(wallets?.mainUsdtBalance ?? '0')}`)}
              </div>
            </div>
            <div className="border-l border-white/10 pl-4">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Pending Withdrawal</div>
              <div className="mt-0.5 text-lg font-black text-white sm:text-xl">
                {mask(`$${formatUsdtDisplay(pendingWithdrawal)}`)}
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {subWallets.map((s) => (
              <span key={s.label} className="rounded-full border border-white/10 bg-black/40 px-2.5 py-1 text-[10px] font-semibold text-slate-300">
                {s.label}: <span className="text-white">{hideBalance ? '••••' : `$${formatUsdtDisplay(s.amount)}`}</span>
              </span>
            ))}
          </div>
        </section>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-3">
          <a
            href="#wallet-deposit"
            className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-purple-600 px-4 py-3.5 text-sm font-black text-white shadow-[0_10px_28px_rgba(168,85,247,0.35)] transition hover:brightness-110 active:scale-[0.99]"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m0 0 4.5-4.5M12 15 7.5 10.5M4 20h16" /></svg>
            Deposit
          </a>
          <a
            href="#wallet-withdraw"
            className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-purple-600 px-4 py-3.5 text-sm font-black text-white shadow-[0_10px_28px_rgba(168,85,247,0.35)] transition hover:brightness-110 active:scale-[0.99]"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M4 20h16" /></svg>
            Withdraw
          </a>
        </div>

        {/* Wallet Summary */}
        <section aria-label="Wallet summary">
          <h2 className="flex items-center gap-2 text-sm font-black text-white sm:text-base">
            <span className="h-4 w-1 rounded-full bg-gradient-to-b from-fuchsia-400 to-violet-600" aria-hidden="true" />
            Wallet Summary
          </h2>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:gap-3">
            {[
              { label: 'Total Deposited', value: `$${formatUsdtDisplay(wallets?.totalDeposited ?? '0')}`, icon: <><path d="m12 3 9 5-9 5-9-5 9-5z" /><path d="m3 13 9 5 9-5" /></> },
              { label: 'Total Earnings', value: totalEarnings === null ? '—' : `$${formatUsdtDisplay(totalEarnings)}`, icon: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></> },
              { label: 'Total Withdrawn', value: `$${formatUsdtDisplay(wallets?.totalWithdrawn ?? '0')}`, icon: <><path d="M7 17 17 7M9 7h8v8" /></> },
              { label: 'Pending Withdrawal', value: `$${formatUsdtDisplay(pendingWithdrawal)}`, icon: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></> },
            ].map((c) => (
              <div key={c.label} className="wo-wallet-card flex items-center gap-3 rounded-2xl px-3.5 py-3 sm:px-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-purple-500/15 text-fuchsia-300">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{c.icon}</svg>
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[10px] font-semibold text-slate-400">{c.label}</span>
                  <span className="block truncate text-base font-black text-white sm:text-lg">
                    {hideBalance ? '••••••' : c.value}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Withdrawal Fee Information */}
        <section className="wo-wallet-card flex items-start gap-3 rounded-2xl px-4 py-3.5" aria-label="Withdrawal fee information">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-fuchsia-400/40 text-fuchsia-300">
            <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
          </span>
          <div>
            <h2 className="text-sm font-black text-fuchsia-300">Withdrawal Deduction (10%)</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
              On every withdrawal: 90% to you, 5% Company Fee and 5% to Leadership Champion Pool.
            </p>
          </div>
        </section>

        {/* Recent Transactions */}
        <section className="wo-wallet-card rixos-enter rounded-3xl p-4 sm:p-5" aria-label="Recent transactions">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-black text-white sm:text-base">
              <span className="h-4 w-1 rounded-full bg-gradient-to-b from-fuchsia-400 to-violet-600" aria-hidden="true" />
              Recent Transactions
            </h2>
            {combinedHistory.length > 8 && (
              <button
                type="button"
                onClick={() => setShowAllTx((v) => !v)}
                className="text-[11px] font-bold text-fuchsia-300 transition hover:underline"
              >
                {showAllTx ? 'Show Less ↑' : 'View All →'}
              </button>
            )}
          </div>

          {loading ? (
            <p className="py-6 text-center text-xs text-slate-300">Loading wallet transactions…</p>
          ) : visibleHistory.length === 0 ? (
            <div className="mt-3 rounded-xl border border-white/10 bg-black/40 p-6 text-center text-xs text-slate-400">
              No transactions recorded yet.
            </div>
          ) : (
            <div className="mt-2 divide-y divide-white/[0.06]">
              {visibleHistory.map((item) => (
                <div key={item.id} className="flex items-center gap-3 py-3">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${item.tone === 'in' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>
                    {item.tone === 'in' ? (
                      item.title === 'Deposit' ? (
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m0 0 4.5-4.5M12 15 7.5 10.5M4 20h16" /></svg>
                      ) : (
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="13" rx="2" /><path d="M12 8v13M3 12.5h18M7.5 8a2.5 2.5 0 0 1 2.5-2.5c1.4 0 2 1.2 2 2.5m0 0c0-1.3.6-2.5 2-2.5A2.5 2.5 0 0 1 16.5 8" /></svg>
                      )
                    ) : (
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M4 20h16" /></svg>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-white">{item.title}</div>
                    <div className="truncate text-[11px] text-slate-400">
                      {item.sub} · {new Date(item.date).toLocaleString()}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className={`text-sm font-black ${item.tone === 'in' ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {item.depositId && item.rawStatus === 'PENDING' && Number(item.amount) === 0
                        ? 'Awaiting check'
                        : `${item.tone === 'in' ? '+' : '−'} $${formatUsdtDisplay(item.amount)}`}
                    </div>
                    {item.depositId && item.rawStatus === 'PENDING' && (
                      <button
                        type="button"
                        disabled={verifyingId === item.depositId}
                        onClick={() => void handleVerifyDeposit(item.depositId as string)}
                        className="mt-1.5 min-h-9 rounded-lg bg-gradient-to-r from-[#9333EA] to-[#A855F7] px-3 text-[11px] font-black uppercase tracking-wider text-white shadow-[0_6px_18px_rgba(147,51,234,0.4)] transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
                      >
                        {verifyingId === item.depositId ? 'Verifying…' : 'Verify Now'}
                      </button>
                    )}
                    <div className={`text-[10px] font-semibold ${item.statusLabel === 'Completed' ? 'text-slate-400' : item.statusLabel === 'Pending' ? 'text-amber-300' : 'text-rose-300'}`}>
                      {item.statusLabel}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Deposit & Withdrawal Forms */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="wo-wallet-card rixos-enter scroll-mt-24 rounded-3xl p-4 sm:p-5" id="wallet-deposit">
            <h2 className="text-base font-bold text-white">BEP-20 USDT Deposit</h2>
            <p className="mt-1 text-xs text-slate-400">
              Network: BSC (BEP-20 USDT only) · Minimum Deposit:{' '}
              <strong className="text-slate-200">{depositConfig?.minDepositUsdt ?? '100'} USDT</strong>
            </p>

            <div className="mt-3 space-y-1.5 rounded-xl border border-white/10 bg-black/50 p-3 text-xs text-slate-300">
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

            <div className="mt-3 space-y-3">
              <div>
                <label className="mb-1 block text-xs text-slate-300">Amount to Pay (USDT)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  placeholder="100"
                  className="w-full rounded-xl border border-white/15 bg-[#061733] px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-fuchsia-400"
                />
                {!depositPayment.atomic && (
                  <p className="mt-1 text-[11px] text-amber-300">Enter a valid amount to enable wallet pay &amp; QR (min. {depositConfig?.minDepositUsdt ?? '100'}).</p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyDepositAddress()}
                  disabled={!depositPayment.to}
                  className="min-h-11 rounded-xl border border-purple-400/50 bg-purple-500/15 px-3 py-2.5 text-xs font-black uppercase tracking-wider text-purple-200 transition hover:bg-purple-500/25 active:scale-[0.99] disabled:opacity-40"
                >
                  {addressCopied ? '✓ Address Copied' : 'Copy Deposit Address'}
                </button>
                <div className="grid grid-cols-2 gap-2">
                  {depositPayment.metamask ? (
                    <a
                      href={depositPayment.metamask}
                      className="flex min-h-11 items-center justify-center rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-3 py-2.5 text-center text-[11px] font-black uppercase tracking-wider text-white transition hover:brightness-110 active:scale-[0.99]"
                    >
                      Pay with MetaMask
                    </a>
                  ) : (
                    <button type="button" disabled className="min-h-11 rounded-xl bg-slate-700 px-3 py-2.5 text-[11px] font-black uppercase tracking-wider text-slate-300 opacity-50">
                      Pay with MetaMask
                    </button>
                  )}
                  {depositPayment.trust ? (
                    <a
                      href={depositPayment.trust}
                      className="flex min-h-11 items-center justify-center rounded-xl bg-gradient-to-r from-sky-600 to-blue-500 px-3 py-2.5 text-center text-[11px] font-black uppercase tracking-wider text-white transition hover:brightness-110 active:scale-[0.99]"
                    >
                      Pay with Trust Wallet
                    </a>
                  ) : (
                    <button type="button" disabled className="min-h-11 rounded-xl bg-slate-700 px-3 py-2.5 text-[11px] font-black uppercase tracking-wider text-slate-300 opacity-50">
                      Pay with Trust Wallet
                    </button>
                  )}
                </div>
              </div>

              {depositPayment.to && (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-white/10 bg-black/50 p-4">
                  <div className="rounded-lg bg-white p-3">
                    <QRCode value={depositPayment.eip681} size={160} />
                  </div>
                  <p className="text-center text-[11px] leading-relaxed text-slate-400">
                    Wallet app se is QR ko scan karein — company address + amount auto-fill ho jayega, bas Pay confirm karein.
                    <br />Network BSC (BEP-20) hi select rakhein.
                  </p>
                </div>
              )}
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
                  className="w-full rounded-xl border border-white/15 bg-[#061733] px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-fuchsia-400 disabled:opacity-50"
                />
              </div>
              <button
                type="submit"
                disabled={!realMoneyEnabled || submitting}
                className="w-full rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-purple-600 px-4 py-3 text-xs font-black uppercase tracking-widest text-white shadow-[0_10px_28px_rgba(168,85,247,0.35)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {realMoneyEnabled ? 'Submit BEP-20 Deposit' : 'Disabled (REAL_MONEY_OPERATIONS_ENABLED=false)'}
              </button>
            </form>
          </section>

          <section className="wo-wallet-card rixos-enter scroll-mt-24 rounded-3xl p-4 sm:p-5" id="wallet-withdraw">
            <h2 className="text-base font-bold text-white">Request Withdrawal (90 / 5 / 5)</h2>
            <p className="mt-1 text-xs text-slate-400">
              Min: <strong className="text-slate-200">10 USDT</strong> · Max: <strong className="text-slate-200">Not Configured</strong> · Total Deduction:{' '}
              <strong className="text-slate-200">10%</strong>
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
                  className="w-full rounded-xl border border-white/15 bg-[#061733] px-3 py-2.5 text-sm text-white outline-none transition focus:border-fuchsia-400"
                />
              </div>

              <div className="rounded-xl border border-white/10 bg-black/50 p-3 text-xs">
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
                  className="w-full rounded-xl border border-white/15 bg-[#061733] px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-fuchsia-400 disabled:opacity-50"
                />
              </div>

              <button
                type="submit"
                disabled={!realMoneyEnabled || !wdPreview.valid || submitting}
                className="w-full rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-purple-600 px-4 py-3 text-xs font-black uppercase tracking-widest text-white shadow-[0_10px_28px_rgba(168,85,247,0.35)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {realMoneyEnabled ? 'Request Withdrawal' : 'Disabled (REAL_MONEY_OPERATIONS_ENABLED=false)'}
              </button>
            </form>
          </section>
        </div>
      </div>
    </PortalShell>
  );
}
