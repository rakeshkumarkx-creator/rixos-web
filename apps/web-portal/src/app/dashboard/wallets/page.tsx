'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import PortalShell from '@/components/PortalShell';
import { AnimatedMoney } from '@/components/viz';
import { apiFetch, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';
import QRCode from 'react-qr-code';

interface WalletSummaryResponse {
  userId?: string;
  mainUsdtBalance: string;
  personalRoiWallet: string;
  directLevelWallet: string;
  differentialWallet: string;
  sameRankExtraWallet: string;
  rewardPoolWallet: string;
  blockedDifferential: string;
  totalDeposited: string;
  totalWithdrawn: string;
  earningWithdrawn?: string;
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

function toAtomicUnits(value: string): string | null {
  const amt = value.trim();
  if (!/^\d+(\.\d{1,18})?$/.test(amt)) return null;
  const [whole, frac = ''] = amt.split('.');
  return (BigInt(whole || '0') * 10n ** 18n + BigInt((frac + '0'.repeat(18)).slice(0, 18) || '0')).toString();
}

function depositStatusLabel(status: string): 'Pending' | 'Approved' | 'Rejected' {
  if (status === 'VERIFIED' || status === 'COMPLETED' || status === 'APPROVED') return 'Approved';
  if (status === 'REJECTED' || status === 'FAILED' || status === 'REVERSED') return 'Rejected';
  return 'Pending';
}

function maskAddress(addr: string): string {
  return addr ? `${addr.slice(0, 6)}\u2026${addr.slice(-4)}` : '';
}

type Eip1193Provider = {
  request: (args: { method: string; params?: unknown }) => Promise<unknown>;
};

const StepDot = ({ n, label, active }: { n: string; label: string; active: boolean }) => (
    <span className={`flex items-center gap-1.5 ${active ? 'text-purple-200' : 'text-slate-500'}`}>
      <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black ${active ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white' : 'border border-white/15 text-slate-400'}`}>{n}</span>
      {label}
    </span>
  );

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
  const [depositStep, setDepositStep] = useState<'amount' | 'payment' | 'verification'>('amount');
  const [activeDepositId, setActiveDepositId] = useState<string | null>(null);
  const [expandedDepositId, setExpandedDepositId] = useState<string | null>(null);
  const [manualError, setManualError] = useState<string | null>(null);
  const [copiedTxId, setCopiedTxId] = useState<string | null>(null);
  const [connectedAddress, setConnectedAddress] = useState('');
  const [connectedBalance, setConnectedBalance] = useState<string | null>(null);
  const [walletBusy, setWalletBusy] = useState<'connect' | 'pay' | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);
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
    const atomic = toAtomicUnits(amt);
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

  const minAtomic = depositConfig ? toAtomicUnits(depositConfig.minDepositUsdt) : null;
  const belowMinimum = !!(
    depositPayment.atomic &&
    minAtomic &&
    BigInt(depositPayment.atomic) < BigInt(minAtomic)
  );
  const payDisabled = !depositPayment.atomic || belowMinimum || !realMoneyEnabled;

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
    () =>
      sumUsdt4([
        wallets?.mainUsdtBalance ?? '0',
        wallets?.personalRoiWallet ?? '0',
        wallets?.directLevelWallet ?? '0',
        wallets?.differentialWallet ?? '0',
        wallets?.sameRankExtraWallet ?? '0',
        wallets?.rewardPoolWallet ?? '0',
        pendingWithdrawal,
      ]),
    [wallets, pendingWithdrawal],
  );

  const earningWithdrawableTotal = useMemo(
    () =>
      sumUsdt4([
        wallets?.personalRoiWallet ?? '0',
        wallets?.directLevelWallet ?? '0',
        wallets?.differentialWallet ?? '0',
        wallets?.sameRankExtraWallet ?? '0',
        wallets?.rewardPoolWallet ?? '0',
      ]),
    [wallets],
  );

  const withdrawableTotal = useMemo(
    () =>
      sumUsdt4([
        wallets?.mainUsdtBalance ?? '0',
        wallets?.personalRoiWallet ?? '0',
        wallets?.directLevelWallet ?? '0',
        wallets?.differentialWallet ?? '0',
        wallets?.sameRankExtraWallet ?? '0',
        wallets?.rewardPoolWallet ?? '0',
      ]),
    [wallets],
  );

  useEffect(() => {
    if (depositStep !== 'verification' || !activeDepositId) return;
    const timer = setInterval(() => { void loadWalletsData(); }, 15000);
    return () => clearInterval(timer);
  }, [depositStep, activeDepositId, loadWalletsData]);

  const activeDeposit = deposits.find((d) => d.id === activeDepositId) ?? null;
  const activeDepositStatus = activeDeposit ? depositStatusLabel(activeDeposit.status) : null;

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
        body: JSON.stringify({ txHash: txHash.trim(), expectedAmountUsdt: depositAmount.trim() || null }),
      });
      setActiveDepositId(created.id);
      setDepositStep('verification');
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

  const handlePasteTxHash = useCallback(async () => {
    setManualError(null);
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setTxHash(text.trim());
      } else {
        setManualError('Clipboard is empty.');
      }
    } catch {
      setManualError('Clipboard access is blocked here. Long-press the field and tap Paste.');
    }
  }, []);

  const handleCopyTxId = useCallback(async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedTxId(value);
    window.setTimeout(() => setCopiedTxId(null), 2000);
  }, []);

  const getWalletProvider = useCallback((): Eip1193Provider | null => {
      if (typeof window === 'undefined') return null;
      return ((window as unknown as { ethereum?: Eip1193Provider }).ethereum ?? null) as Eip1193Provider | null;
    }, []);

  const ensureBscNetwork = useCallback(async (provider: Eip1193Provider) => {
    const chainId = (await provider.request({ method: 'eth_chainId' })) as string;
    if (chainId === '0x38') return;
    try {
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0x38' }],
      });
    } catch (err) {
      const code = (err as { code?: number })?.code;
      if (code === 4902) {
        await provider.request({
          method: 'wallet_addEthereumChain',
          params: [{
            chainId: '0x38',
            chainName: 'BNB Smart Chain',
            nativeCurrency: { name: 'BNB', symbol: 'BNB', decimals: 18 },
            rpcUrls: ['https://bsc-dataseed.binance.org/'],
            blockExplorerUrls: ['https://bscscan.com/'],
          }],
        });
      } else {
        throw err;
      }
    }
  }, []);

  const refreshWalletBalance = useCallback(async (provider: Eip1193Provider, account: string) => {
    const contract = depositConfig?.usdtContractAddress;
    if (!contract) return;
    try {
      const raw = (await provider.request({
        method: 'eth_call',
        params: [{ to: contract, data: '0x70a08231' + '0'.repeat(24) + account.slice(2).toLowerCase() }, 'latest'],
      })) as string;
      const atomic = BigInt(raw || '0x0');
      const whole = atomic / 10n ** 18n;
      const frac = (atomic % 10n ** 18n).toString().padStart(18, '0').slice(0, 4);
      setConnectedBalance(frac === '0000' ? whole.toString() : `${whole}.${frac}`);
    } catch {
      setConnectedBalance(null);
    }
  }, [depositConfig]);

  const handleConnectWallet = useCallback(async () => {
    setWalletError(null);
    const provider = getWalletProvider();
    if (!provider) {
      setWalletError('No wallet found in this browser. Open this page inside MetaMask or Trust Wallet, or pay with the buttons or QR code below.');
      return;
    }
    setWalletBusy('connect');
    try {
      const accounts = (await provider.request({ method: 'eth_requestAccounts' })) as string[];
      const account = accounts?.[0] ?? '';
      if (!account) throw new Error('No account was returned by the wallet.');
      await ensureBscNetwork(provider);
      setConnectedAddress(account);
      await refreshWalletBalance(provider, account);
    } catch (err) {
      const msg = (err as { message?: string })?.message ?? 'Wallet connection failed.';
      setWalletError(msg.includes('rejected') ? 'Connection request was rejected in your wallet.' : msg);
    } finally {
      setWalletBusy(null);
    }
  }, [getWalletProvider, ensureBscNetwork, refreshWalletBalance]);

  const handlePayWithConnectedWallet = useCallback(async () => {
    setWalletError(null);
    setNotice(null);
    const provider = getWalletProvider();
    if (!provider) {
      setWalletError('No wallet found in this browser. Open this page inside MetaMask or Trust Wallet, or pay with the buttons or QR code below.');
      return;
    }
    if (!realMoneyEnabled) return;
    if (!depositPayment.to || !depositPayment.contract || !depositPayment.atomic) {
      setWalletError('Enter a valid amount first.');
      return;
    }
    if (depositPayment.atomic && minAtomic && BigInt(depositPayment.atomic) < BigInt(minAtomic)) {
      setWalletError(`Minimum deposit is ${depositConfig?.minDepositUsdt ?? '100'} USDT.`);
      return;
    }
    setWalletBusy('pay');
    try {
      let account = connectedAddress;
      if (!account) {
        const accounts = (await provider.request({ method: 'eth_requestAccounts' })) as string[];
        account = accounts?.[0] ?? '';
        if (!account) throw new Error('No account was returned by the wallet.');
        setConnectedAddress(account);
      }
      await ensureBscNetwork(provider);
      const data =
        '0xa9059cbb' +
        depositPayment.to.slice(2).toLowerCase().padStart(64, '0') +
        BigInt(depositPayment.atomic).toString(16).padStart(64, '0');
      const hash = (await provider.request({
        method: 'eth_sendTransaction',
        params: [{ from: account, to: depositPayment.contract, value: '0x0', data }],
      })) as string;
      await refreshWalletBalance(provider, account);
      try {
        const created = await apiFetch<{ id: string }>('/deposits', {
          method: 'POST',
          body: JSON.stringify({ txHash: hash, expectedAmountUsdt: depositAmount.trim() || null }),
        });
        setActiveDepositId(created.id);
        setDepositStep('verification');
        try {
          const text = await runVerifyDeposit(created.id);
          setNotice({ text });
        } catch {
          setNotice({ text: 'Payment sent. Tap \u201cVerify Now\u201d on the transaction once it appears on-chain.' });
        }
      } catch {
        setActiveDepositId(null);
        setDepositStep('verification');
        setTxHash(hash);
        setManualError(null);
      }
      await loadWalletsData();
    } catch (err) {
      const msg = (err as { message?: string })?.message ?? 'Payment failed.';
      setWalletError(msg.includes('rejected') ? 'Payment was rejected in your wallet.' : msg);
    } finally {
      setWalletBusy(null);
    }
  }, [getWalletProvider, realMoneyEnabled, depositPayment, minAtomic, depositConfig, connectedAddress, ensureBscNetwork, refreshWalletBalance, loadWalletsData]);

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

        {!realMoneyEnabled && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            Deposits and withdrawals are currently unavailable.
          </div>
        )}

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

        {/* Wallet Overview — premium glass credit card */}
        <section className="wallet-premium-card rixos-enter rounded-3xl p-5 sm:p-6" aria-label="Wallet overview">
          <div className="flex items-start justify-between gap-3">
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-purple-200/90">USDT (BEP-20)</span>
            <button
              type="button"
              onClick={() => setHideBalance((v) => !v)}
              aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
              className="rounded-full border border-purple-400/40 bg-purple-950/50 px-2.5 py-1 text-[10px] font-bold text-fuchsia-100 transition hover:bg-purple-800/50"
            >
              {hideBalance ? 'Show' : 'Hide'}
            </button>
          </div>

          <div className="mt-4 flex items-center gap-3" aria-hidden="true">
            <svg viewBox="0 0 56 40" className="h-9 w-12 shrink-0 sm:h-10 sm:w-14">
              <defs>
                <linearGradient id="walletChipGold" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#fde68a" />
                  <stop offset="55%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#b45309" />
                </linearGradient>
              </defs>
              <rect x="2" y="4" width="52" height="32" rx="7" fill="url(#walletChipGold)" stroke="#92400e" strokeWidth="1.6" />
              <rect x="17" y="12" width="22" height="16" rx="3" fill="none" stroke="#92400e" strokeWidth="1.4" />
              <path d="M17 20h22M28 12v16M17 16.5h6M33 16.5h6M17 23.5h6M33 23.5h6" stroke="#92400e" strokeWidth="1.3" fill="none" />
            </svg>
            <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 rotate-90 text-purple-200/90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M5 12a7 7 0 0 1 14 0M8 12a4 4 0 0 1 8 0" />
            </svg>
          </div>

          <div className="mt-4 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-purple-200/90">Withdrawal Amount</div>
              <div className="mt-1 whitespace-nowrap text-[clamp(26px,8vw,38px)] font-black tracking-tight text-white sm:text-5xl">
                {hideBalance ? '••••••' : <AnimatedMoney value={earningWithdrawableTotal} />}
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-slate-300">
                Main Balance: {hideBalance ? '••••••' : `$${formatUsdtDisplay(wallets?.mainUsdtBalance ?? '0')}`}
              </div>
            </div>
            <div className="shrink-0 text-right font-mono text-xs font-bold text-purple-200/80" aria-hidden="true">
              •• {wallets?.userId ? wallets.userId.slice(-4) : '0000'}
            </div>
          </div>

          <div className="my-4 border-t border-white/15" />

          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-slate-300">Pending Withdrawal</span>
            <span className="font-black text-white">{mask(`$${formatUsdtDisplay(pendingWithdrawal)}`)}</span>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {subWallets.map((s) => (
              <span key={s.label} className="rounded-full border border-white/15 bg-black/35 px-2.5 py-1 text-[10px] font-semibold text-slate-200">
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
        <section className="wo-wallet-card rixos-enter scroll-mt-24 rounded-3xl p-4 sm:p-5" aria-label="Recent transactions" id="wallet-history">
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
          <section className="wo-wallet-card rixos-enter scroll-mt-24 rounded-3xl p-4 sm:p-5 lg:col-span-2" id="wallet-deposit">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-white">
                  {depositStep === 'amount' ? 'Deposit Amount' : depositStep === 'payment' ? 'Payment' : 'Verification'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">USDT · BNB Smart Chain (BEP-20)</p>
              </div>
              <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold text-emerald-300">
                Min {depositConfig?.minDepositUsdt ?? '100'} USDT
              </span>
            </div>

            <div className="mt-3 flex items-center gap-2 text-[10px] font-semibold">
              <StepDot n="1" label="Amount" active={depositStep === 'amount'} />
              <span className="h-px flex-1 bg-white/10" />
              <StepDot n="2" label="Payment" active={depositStep === 'payment'} />
              <span className="h-px flex-1 bg-white/10" />
              <StepDot n="3" label="Verification" active={depositStep === 'verification'} />
            </div>

            {depositStep === 'amount' && (
              <div className="mt-5">
                <label className="mb-1 block text-xs font-medium text-slate-300">Amount</label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    placeholder={depositConfig?.minDepositUsdt ?? '100'}
                    className="w-full rounded-2xl border border-white/15 bg-[#061733] px-4 py-3.5 pr-16 text-lg font-bold text-white placeholder-slate-500 outline-none transition focus:border-fuchsia-400"
                  />
                  <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs font-black tracking-wider text-slate-400">USDT</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(depositConfig?.minDepositUsdt ? [depositConfig.minDepositUsdt, '500', '1000', '5000'] : ['100', '500', '1000', '5000']).map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setDepositAmount(chip)}
                      className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition active:scale-[0.97] ${
                        depositAmount.trim() === chip
                          ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white'
                          : 'border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                {!depositPayment.atomic && (
                  <p className="mt-2 text-[11px] text-amber-300">Enter a valid amount to continue.</p>
                )}
                {belowMinimum && (
                  <p className="mt-2 text-[11px] text-amber-300">Minimum deposit is {depositConfig?.minDepositUsdt ?? '100'} USDT.</p>
                )}
                {!realMoneyEnabled && (
                  <p className="mt-2 text-[11px] text-amber-300">Deposits are currently unavailable.</p>
                )}
                <button
                  type="button"
                  disabled={!depositPayment.atomic || belowMinimum}
                  onClick={() => setDepositStep('payment')}
                  className="mt-4 w-full rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-purple-600 px-4 py-3.5 text-xs font-black uppercase tracking-widest text-white shadow-[0_10px_28px_rgba(168,85,247,0.35)] transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Continue
                </button>
              </div>
            )}

            {depositStep === 'payment' && (
              <div className="mt-5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setDepositStep('amount')}
                    className="text-[11px] font-bold text-slate-400 underline-offset-2 hover:text-white hover:underline"
                  >
                    Back
                  </button>
                  <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-bold text-slate-200">
                    {depositAmount.trim()} USDT
                  </span>
                </div>

                <div className="mt-4 flex flex-col items-center">
                  {depositPayment.to && (
                    <div className="rounded-2xl bg-white p-3 shadow-[0_8px_30px_rgba(0,0,0,0.45)]">
                      <QRCode value={depositPayment.eip681} size={168} />
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/40 px-3.5 py-3">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Deposit address</div>
                    <div className="truncate font-mono text-sm text-purple-200">
                      {depositPayment.to ? maskAddress(depositPayment.to) : 'Loading\u2026'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyDepositAddress()}
                    disabled={!depositPayment.to}
                    className="shrink-0 rounded-lg border border-purple-400/50 bg-purple-500/15 px-3 py-2 text-[11px] font-black uppercase tracking-wider text-purple-200 transition hover:bg-purple-500/25 active:scale-[0.97] disabled:opacity-40"
                  >
                    {addressCopied ? 'Copied' : 'Copy'}
                  </button>
                </div>

                <div className="mt-4 space-y-2">
                  {connectedAddress ? (
                    <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
                          <span className="truncate font-mono text-xs font-semibold text-emerald-200">{maskAddress(connectedAddress)}</span>
                          {connectedBalance !== null && (
                            <span className="shrink-0 text-[11px] font-bold text-slate-300">{connectedBalance} USDT</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => { setConnectedAddress(''); setConnectedBalance(null); setWalletError(null); }}
                          className="shrink-0 text-[11px] font-bold text-slate-400 underline-offset-2 hover:text-white hover:underline"
                        >
                          Disconnect
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handlePayWithConnectedWallet()}
                        disabled={payDisabled || walletBusy !== null}
                        className="mt-3 w-full rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-purple-600 px-4 py-3.5 text-xs font-black uppercase tracking-widest text-white shadow-[0_10px_28px_rgba(168,85,247,0.35)] transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {walletBusy === 'pay' ? 'Confirm in your wallet\u2026' : `Pay ${depositAmount.trim() || '0'} USDT`}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleConnectWallet()}
                      disabled={walletBusy !== null}
                      className="w-full rounded-2xl border border-purple-400/60 bg-purple-500/15 px-4 py-3.5 text-xs font-black uppercase tracking-widest text-purple-100 transition hover:bg-purple-500/25 active:scale-[0.99] disabled:opacity-50"
                    >
                      {walletBusy === 'connect' ? 'Connecting\u2026' : 'Connect Wallet'}
                    </button>
                  )}
                  {walletError && <p className="text-[11px] leading-relaxed text-rose-300">{walletError}</p>}
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  {depositPayment.metamask && !payDisabled ? (
                    <a
                      href={depositPayment.metamask}
                      className="flex min-h-12 items-center justify-center rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 px-3 py-3 text-center text-[11px] font-black uppercase tracking-wider text-white transition hover:brightness-110 active:scale-[0.99]"
                    >
                      MetaMask
                    </a>
                  ) : (
                    <button type="button" disabled className="min-h-12 rounded-2xl bg-slate-700 px-3 py-3 text-[11px] font-black uppercase tracking-wider text-slate-300 opacity-50">
                      MetaMask
                    </button>
                  )}
                  {depositPayment.trust && !payDisabled ? (
                    <a
                      href={depositPayment.trust}
                      className="flex min-h-12 items-center justify-center rounded-2xl bg-gradient-to-r from-sky-600 to-blue-500 px-3 py-3 text-center text-[11px] font-black uppercase tracking-wider text-white transition hover:brightness-110 active:scale-[0.99]"
                    >
                      Trust Wallet
                    </a>
                  ) : (
                    <button type="button" disabled className="min-h-12 rounded-2xl bg-slate-700 px-3 py-3 text-[11px] font-black uppercase tracking-wider text-slate-300 opacity-50">
                      Trust Wallet
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setDepositStep('verification')}
                  className="mt-4 w-full rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-purple-600 px-4 py-3.5 text-xs font-black uppercase tracking-widest text-white shadow-[0_10px_28px_rgba(168,85,247,0.35)] transition hover:brightness-110 active:scale-[0.99]"
                >
                  Continue to Verification
                </button>
              </div>
            )}

            {depositStep === 'verification' && (
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => setDepositStep('payment')}
                  className="text-[11px] font-bold text-slate-400 underline-offset-2 hover:text-white hover:underline"
                >
                  Back
                </button>

                <div className="mt-3 rounded-2xl border border-white/10 bg-black/40 px-4 py-4 text-center">
                  {activeDepositStatus === 'Approved' ? (
                    <>
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/20 text-xl font-black text-emerald-300">✓</div>
                      <div className="mt-2 text-base font-black text-emerald-300">Approved</div>
                      <div className="mt-1 text-xs text-slate-400">
                        {activeDeposit ? `${formatUsdtDisplay(activeDeposit.amountUsdt)} USDT credited` : ''}
                      </div>
                    </>
                  ) : activeDepositStatus === 'Rejected' ? (
                    <>
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/20 text-xl font-black text-rose-300">!</div>
                      <div className="mt-2 text-base font-black text-rose-300">Rejected</div>
                      <div className="mt-1 text-xs text-slate-400">{depositAmount.trim()} USDT</div>
                    </>
                  ) : (
                    <>
                      <div className="mx-auto h-3 w-3 animate-pulse rounded-full bg-amber-400" />
                      <div className="mt-2 text-base font-black text-amber-300">Pending</div>
                      <div className="mt-1 text-xs text-slate-400">{depositAmount.trim()} USDT</div>
                    </>
                  )}
                </div>

                {activeDepositStatus !== 'Approved' && (
                  <form onSubmit={handleDepositSubmit} className="mt-4 space-y-3">
                    <label className="block text-xs font-medium text-slate-300">Transaction Hash</label>
                    <input
                      type="text"
                      required
                      value={txHash}
                      onChange={(e) => { setTxHash(e.target.value); setManualError(null); }}
                      placeholder="0x…"
                      disabled={!realMoneyEnabled || submitting}
                      className="w-full rounded-xl border border-white/15 bg-[#061733] px-3 py-2.5 font-mono text-sm text-white placeholder-slate-500 outline-none transition focus:border-fuchsia-400 disabled:opacity-50"
                    />
                    {manualError && <p className="text-[11px] text-rose-300">{manualError}</p>}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => void handlePasteTxHash()}
                        disabled={!realMoneyEnabled || submitting}
                        className="rounded-xl border border-white/20 bg-white/5 px-3 py-3 text-[11px] font-black uppercase tracking-wider text-white transition hover:bg-white/10 active:scale-[0.99] disabled:opacity-40"
                      >
                        Paste
                      </button>
                      <button
                        type="submit"
                        disabled={!realMoneyEnabled || submitting}
                        className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-3 text-[11px] font-black uppercase tracking-wider text-white transition hover:brightness-110 active:scale-[0.99] disabled:opacity-40"
                      >
                        {submitting ? 'Verifying\u2026' : 'Verify'}
                      </button>
                    </div>
                  </form>
                )}

                <button
                  type="button"
                  onClick={() => { setDepositStep('amount'); setActiveDepositId(null); setTxHash(''); setManualError(null); }}
                  className="mt-4 w-full rounded-2xl border border-white/20 bg-white/5 px-4 py-3 text-xs font-black uppercase tracking-widest text-white transition hover:bg-white/10 active:scale-[0.99]"
                >
                  {activeDepositStatus === 'Approved' ? 'Done' : 'New Deposit'}
                </button>
              </div>
            )}
          </section>

          <section className="wo-wallet-card rixos-enter rounded-3xl p-4 sm:p-5 lg:col-span-2" id="wallet-deposit-history">
            <h3 className="text-base font-black text-white">Deposit History</h3>
            {deposits.length === 0 ? (
              <div className="mt-3 rounded-xl border border-white/10 bg-black/40 px-4 py-6 text-center text-sm text-slate-400">
                No deposits yet.
              </div>
            ) : (
              <div className="mt-3 divide-y divide-white/5 rounded-xl border border-white/10 bg-black/40">
                {deposits.map((d) => {
                  const label = depositStatusLabel(d.status);
                  const expanded = expandedDepositId === d.id;
                  const amountShown = Number(d.amountUsdt) > 0 ? `$${formatUsdtDisplay(d.amountUsdt)}` : '—';
                  return (
                    <div key={d.id} className="px-3.5 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-black text-white">{amountShown} <span className="text-[10px] font-bold text-slate-500">USDT</span></div>
                          <div className="truncate font-mono text-[11px] text-slate-500">
                            {d.txHash.slice(0, 10)}…{d.txHash.slice(-6)}
                          </div>
                          <div className="text-[11px] text-slate-500">{new Date(d.createdAt).toLocaleString()}</div>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                          <span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${
                            label === 'Approved'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : label === 'Rejected'
                                ? 'bg-rose-500/15 text-rose-300'
                                : 'bg-amber-500/15 text-amber-300'
                          }`}>
                            {label}
                          </span>
                          <button
                            type="button"
                            onClick={() => setExpandedDepositId(expanded ? null : d.id)}
                            className="text-[11px] font-bold text-purple-300 underline-offset-2 hover:underline"
                          >
                            {expanded ? 'Hide Details' : 'View Details'}
                          </button>
                        </div>
                      </div>
                      {expanded && (
                        <div className="mt-3 space-y-2 rounded-lg border border-white/10 bg-black/50 p-3 text-xs">
                          <div>
                            <span className="text-slate-500">TxID: </span>
                            <span className="break-all font-mono text-slate-200">{d.txHash}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleCopyTxId(d.txHash)}
                              className="rounded-lg border border-purple-400/50 bg-purple-500/15 px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider text-purple-200 transition hover:bg-purple-500/25 active:scale-[0.97]"
                            >
                              {copiedTxId === d.txHash ? 'Copied' : 'Copy TxID'}
                            </button>
                            <a
                              href={`https://bscscan.com/tx/${d.txHash}`}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-200 transition hover:bg-white/10"
                            >
                              View on BSCScan
                            </a>
                          </div>
                          <div className="text-slate-400">
                            Amount {amountShown} USDT · {new Date(d.createdAt).toLocaleString()} · {label}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="wo-wallet-card rixos-enter scroll-mt-24 rounded-3xl p-4 sm:p-5" id="wallet-withdraw">
                        <h2 className="text-base font-bold text-white">Withdraw USDT</h2>
            <p className="mt-1 text-xs text-slate-400">
              Min <strong className="text-slate-200">10 USDT</strong> · Fee <strong className="text-slate-200">10%</strong> — you receive 90%
            </p>
            <p className="mt-1 text-[11px] text-slate-400">Withdrawable (Main + Earnings): <strong className="text-emerald-300">${formatUsdtDisplay(withdrawableTotal)} USDT</strong></p>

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
                  <span>You Receive (90%):</span>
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
                {realMoneyEnabled ? 'Request Withdrawal' : 'Withdrawals unavailable right now'}
              </button>
            </form>
          </section>
        </div>
      </div>
    </PortalShell>
  );
}
