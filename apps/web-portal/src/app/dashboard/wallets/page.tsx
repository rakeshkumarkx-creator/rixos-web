'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import PortalShell from '@/components/PortalShell';
import Link from 'next/link';
import { AnimatedMoney } from '@/components/viz';
import { apiFetch, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';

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
  transactionPasswordSet?: boolean;
  p2pTransferEnabled?: boolean;
}

interface P2PTransferRecord {
  id: string;
  direction: 'SENT' | 'RECEIVED';
  amountUsdt: string;
  senderWalletType?: 'MAIN' | 'EARNING';
  receiverWalletType?: 'MAIN' | 'EARNING';
  counterparty: { username: string; referralCode: string } | null;
  createdAt: string;
}

interface P2PLookupResponse {
  enabled: boolean;
  receiver: { username: string; referralCode: string } | null;
  isSelf: boolean;
}

interface MemberOverviewResponse {
  user?: { bep20WalletAddress?: string | null };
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
      <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black ${active ? 'bg-gradient-to-r from-violet-600 to-violet-600 text-white' : 'border border-white/15 text-slate-400'}`}>{n}</span>
      {label}
    </span>
  );

export function WalletsPageContent({
  forcedTab,
}: { forcedTab?: 'deposit' | 'withdraw' | 'send' } = {}) {
  const realMoneyEnabled = isRealMoneyOperationsEnabled();

  const [wallets, setWallets] = useState<WalletSummaryResponse | null>(null);
  const [depositConfig, setDepositConfig] = useState<DepositConfigResponse | null>(null);
  const [boundWalletAddress, setBoundWalletAddress] = useState<string | null>(null);
  const [boundWalletKnown, setBoundWalletKnown] = useState(false);
  const [linkWalletInput, setLinkWalletInput] = useState('');
  const [linkingWallet, setLinkingWallet] = useState(false);
  const [linkWalletMsg, setLinkWalletMsg] = useState<string | null>(null);
  const [linkWalletErr, setLinkWalletErr] = useState<string | null>(null);
  const [showLinkWalletModal, setShowLinkWalletModal] = useState(false);
  const [showWalletOptionsModal, setShowWalletOptionsModal] = useState(false);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [incomeTxs, setIncomeTxs] = useState<IncomeTransactionRow[]>([]);
  const [totalEarnings, setTotalEarnings] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  const [hideBalance, setHideBalance] = useState(false);
  const [activeWalletTab, setActiveWalletTab] = useState<'deposit' | 'withdraw' | 'send' | 'history' | 'deposit-history'>(forcedTab ?? 'history');

  useEffect(() => {
    const scrollPanelIntoView = (anchor: string) => {
      window.setTimeout(() => {
        document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    };
    const syncFromHash = () => {
      if (forcedTab) return;
      const h = window.location.hash.replace('#', '');
      // Deposit/Withdraw/Send now live on their own pages; old hash links
      // (bookmarks, cached pages) redirect to the matching page.
      if (h === 'wallet-deposit') { window.location.replace('/dashboard/wallets/deposit'); return; }
      else if (h === 'wallet-withdraw') { window.location.replace('/dashboard/wallets/withdraw'); return; }
      else if (h === 'wallet-send') { window.location.replace('/dashboard/wallets/send'); return; }
      else if (h === 'wallet-history') { setActiveWalletTab('history'); scrollPanelIntoView(h); }
      else if (h === 'wallet-deposit-history') { setActiveWalletTab('deposit-history'); scrollPanelIntoView(h); }
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  const selectWalletTab = (tab: 'deposit' | 'withdraw' | 'send' | 'history' | 'deposit-history', anchor: string) => {
    setActiveWalletTab(tab);
    try {
      window.history.replaceState(null, '', `#${anchor}`);
    } catch {
      /* hash sync is a nicety; tab switch already happened */
    }
    window.setTimeout(() => {
      document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };
  const [showAllTx, setShowAllTx] = useState(false);
  const [txHash, setTxHash] = useState('');
  const [depositAmount, setDepositAmount] = useState('100');
  const [addressCopied, setAddressCopied] = useState(false);
  const [depositStep, setDepositStep] = useState<'amount' | 'payment' | 'verification'>('amount');
  const [depositWatch, setDepositWatch] = useState<'idle' | 'pending' | 'verified'>('idle');
  const [depositWatchAmount, setDepositWatchAmount] = useState<string | null>(null);
  const depositBaselineRef = useRef<string[] | null>(null);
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
  const [wdTxnPin, setWdTxnPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [p2pTransfers, setP2pTransfers] = useState<P2PTransferRecord[]>([]);
  const [p2pReceiverInput, setP2pReceiverInput] = useState('');
  const [p2pReceiver, setP2pReceiver] = useState<{ username: string; referralCode: string } | null>(null);
  const [p2pLookupBusy, setP2pLookupBusy] = useState(false);
  const [p2pAmount, setP2pAmount] = useState('10');
  const [p2pStep, setP2pStep] = useState<'details' | 'confirm'>('details');
  const [p2pBusy, setP2pBusy] = useState(false);
  const [p2pError, setP2pError] = useState<string | null>(null);
  const [p2pIdemKey, setP2pIdemKey] = useState<string | null>(null);
  const [p2pSenderWallet, setP2pSenderWallet] = useState<'MAIN' | 'EARNING'>('MAIN');
  const [p2pReceiverWallet, setP2pReceiverWallet] = useState<'MAIN' | 'EARNING'>('MAIN');

  const loadWalletsData = useCallback(async () => {
    setLoading(true);
    setError(null);
    // Incremental load: each section fills in as its own request returns
    // instead of waiting for the slowest endpoint. Standalone pages only
    // fetch what they need (deposit page skips income reports entirely).
    const critical: Promise<unknown>[] = [];

    const walletsP = apiFetch<WalletSummaryResponse>('/wallets/me');
    critical.push(walletsP);
    walletsP.then(setWallets).catch((err) => {
      setError(err instanceof Error ? err.message : 'Unable to load wallet data.');
    });

    const overviewP = apiFetch<MemberOverviewResponse>('/members/overview').catch(() => null);
    critical.push(overviewP);
    overviewP.then((overview) => {
      if (overview) {
        setBoundWalletAddress(overview.user?.bep20WalletAddress ?? null);
        setBoundWalletKnown(true);
        if (overview.user?.bep20WalletAddress) {
          setLinkWalletInput((prev) => prev || (overview.user?.bep20WalletAddress as string));
        }
      }
    });

    if (!forcedTab || forcedTab === 'deposit') {
      const cfgP = apiFetch<DepositConfigResponse>('/deposits/config').catch(() => null);
      cfgP.then(setDepositConfig);
      critical.push(cfgP);
      const depP = apiFetch<DepositRecord[]>('/deposits').catch(() => [] as DepositRecord[]);
      depP.then((v) => setDeposits(Array.isArray(v) ? v : []));
      critical.push(depP);
    }
    if (!forcedTab || forcedTab === 'withdraw') {
      const wdP = apiFetch<WithdrawalRecord[]>('/withdrawals').catch(() => [] as WithdrawalRecord[]);
      wdP.then((v) => setWithdrawals(Array.isArray(v) ? v : []));
      critical.push(wdP);
    }
    if (!forcedTab || forcedTab === 'send') {
      const p2pP = apiFetch<P2PTransferRecord[]>('/wallets/p2p-transfers').catch(() => [] as P2PTransferRecord[]);
      p2pP.then((v) => setP2pTransfers(Array.isArray(v) ? v : []));
      if (forcedTab === 'send') critical.push(p2pP);
    }
    if (!forcedTab) {
      // Secondary history data streams in without blocking the page.
      apiFetch<IncomeTransactionRow[]>('/income-reports/transactions')
        .then((v) => setIncomeTxs(Array.isArray(v) ? v : []))
        .catch(() => undefined);
      apiFetch<IncomeSummaryRow[]>('/income-reports/summary?period=monthly')
        .then((incSummary) => setTotalEarnings(incSummary ? sumUsdt4(incSummary.map((r) => r.totalIncomeUsdt)) : null))
        .catch(() => undefined);
    }

    await Promise.allSettled(critical);
    setLoading(false);
  }, [forcedTab]);

  useEffect(() => {
    void loadWalletsData();
  }, [loadWalletsData]);

  const p2pEnabled = wallets?.p2pTransferEnabled !== false;
  const p2pEarningTotal = wallets
    ? sumUsdt4([
        wallets.personalRoiWallet ?? '0',
        wallets.directLevelWallet ?? '0',
        wallets.differentialWallet ?? '0',
        wallets.sameRankExtraWallet ?? '0',
        wallets.rewardPoolWallet ?? '0',
      ])
    : '0';
  const p2pSourceBalance = p2pSenderWallet === 'EARNING' ? p2pEarningTotal : (wallets?.mainUsdtBalance ?? '0');
  const p2pAmountValid =
    /^\d+(\.\d{1,4})?$/.test(p2pAmount.trim()) &&
    Number(p2pAmount) >= 10 &&
    Number(p2pAmount) <= Number(p2pSourceBalance);

  const resetP2PForm = useCallback(() => {
    setP2pReceiverInput('');
    setP2pReceiver(null);
    setP2pAmount('10');
    setP2pStep('details');
    setP2pError(null);
    setP2pIdemKey(null);
    setP2pSenderWallet('MAIN');
    setP2pReceiverWallet('MAIN');
  }, []);

  const handleP2PLookup = async () => {
    const receiver = p2pReceiverInput.trim();
    if (!receiver || p2pLookupBusy) return;
    setP2pLookupBusy(true);
    setP2pError(null);
    setP2pReceiver(null);
    setP2pStep('details');
    setP2pIdemKey(null);
    try {
      const res = await apiFetch<P2PLookupResponse>(
        `/wallets/p2p-transfer/lookup?receiver=${encodeURIComponent(receiver)}`,
      );
      if (!res.enabled) {
        setP2pError('P2P transfer is currently disabled.');
        return;
      }
      if (res.isSelf) {
        setP2pError('You cannot transfer to yourself.');
        return;
      }
      if (!res.receiver) {
        setP2pError('No member found with this Referral ID or username.');
        return;
      }
      setP2pReceiver(res.receiver);
    } catch (err) {
      setP2pError(err instanceof Error ? err.message : 'Receiver check failed.');
    } finally {
      setP2pLookupBusy(false);
    }
  };

  const handleP2PSend = async () => {
    if (!p2pReceiver || p2pBusy) return;
    if (!p2pAmountValid) {
      setP2pError(`Enter an amount of at least 10 USDT within your ${p2pSenderWallet === 'EARNING' ? 'Earning' : 'Main'} wallet balance.`);
      return;
    }
    // One key per transfer intent: created on first confirm tap, reused if
    // the member retries after a network error, cleared on success/edit.
    const key =
      p2pIdemKey ??
      (typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);
    if (!p2pIdemKey) setP2pIdemKey(key);
    setP2pBusy(true);
    setP2pError(null);
    try {
      await apiFetch('/wallets/p2p-transfer', {
        method: 'POST',
        body: JSON.stringify({
          receiver: p2pReceiverInput.trim(),
          amountUsdt: p2pAmount.trim(),
          idempotencyKey: key,
          senderWalletType: p2pSenderWallet,
          receiverWalletType: p2pReceiverWallet,
        }),
      });
      setNotice({
        text: `Sent $${formatUsdtDisplay(p2pAmount.trim())} USDT to ${p2pReceiver.username} (${p2pSenderWallet === 'EARNING' ? 'Earning' : 'Main'} → ${p2pReceiverWallet === 'EARNING' ? 'Earning' : 'Main'}).`,
      });
      resetP2PForm();
      await loadWalletsData();
    } catch (err) {
      setP2pError(err instanceof Error ? err.message : 'Transfer failed.');
    } finally {
      setP2pBusy(false);
    }
  };

  const wdPreview = useMemo(() => computeWithdrawalPreview(wdAmount), [wdAmount]);

  const depositPayment = useMemo(() => {
    const to = depositConfig?.companyDepositWalletAddress ?? '';
    const contract = depositConfig?.usdtContractAddress ?? '';
    const chainId = depositConfig?.chainId ?? 56;
    const amt = depositAmount.trim();
    const atomic = toAtomicUnits(amt);
    return {
      to,
      contract,
      chainId,
      amt,
      atomic,
      metamask: to && contract && atomic
        ? `https://link.metamask.io/send/${contract}@${chainId}/transfer?address=${to}&uint256=${atomic}`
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

  const handleLinkWallet = async () => {
    const addr = linkWalletInput.trim();
    setLinkWalletMsg(null);
    setLinkWalletErr(null);
    if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) {
      setLinkWalletErr('Enter a valid 42-character BEP-20 wallet address (starting with 0x).');
      return;
    }
    setLinkingWallet(true);
    try {
      await apiFetch('/members/me', {
        method: 'PATCH',
        body: JSON.stringify({ bep20WalletAddress: addr }),
      });
      setBoundWalletAddress(addr);
      setBoundWalletKnown(true);
      setLinkWalletMsg('Wallet linked for withdrawals. Deposits from any wallet will auto-verify after hash submission.');
      setShowLinkWalletModal(false);
      setNotice({ text: 'Wallet linked for withdrawals. Deposits from any wallet will auto-verify after hash submission.' });
    } catch (err) {
      setLinkWalletErr(err instanceof Error ? err.message : 'Could not link wallet. Please try again.');
    } finally {
      setLinkingWallet(false);
    }
  };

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

  // Easy deposit: while on the Payment step, watch for a payment arriving
  // via the incoming scan so linked-wallet payers never need to paste a hash.
  useEffect(() => {
    if (depositStep !== 'payment' || loading) {
      if (depositStep !== 'payment') depositBaselineRef.current = null;
      return;
    }
    if (depositBaselineRef.current === null) {
      depositBaselineRef.current = deposits.map((d) => d.id);
      setDepositWatch('idle');
      setDepositWatchAmount(null);
    }
    // deposits intentionally read only at the moment of entering the step
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depositStep, loading]);

  useEffect(() => {
    if (depositStep !== 'payment') return;
    const timer = setInterval(() => {
      void apiFetch<DepositRecord[]>('/deposits')
        .then((list) => { if (Array.isArray(list)) setDeposits(list); })
        .catch(() => undefined);
    }, 10000);
    return () => clearInterval(timer);
  }, [depositStep]);

  useEffect(() => {
    if (depositStep !== 'payment' || depositBaselineRef.current === null) return;
    const baseline = new Set(depositBaselineRef.current);
    const fresh = deposits.filter((d) => !baseline.has(d.id));
    if (fresh.length === 0) return;
    const latest = [...fresh].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))[0];
    depositBaselineRef.current = deposits.map((d) => d.id);
    if (String(latest.status).toUpperCase() === 'VERIFIED') {
      setDepositWatch('verified');
      setDepositWatchAmount(latest.amountUsdt);
      void loadWalletsData();
    } else if (String(latest.status).toUpperCase() === 'PENDING') {
      setDepositWatch('pending');
      setDepositWatchAmount(latest.amountUsdt);
      setActiveDepositId(latest.id);
      setDepositStep('verification');
    }
  }, [deposits, depositStep, loadWalletsData]);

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
    const p2pRows = p2pTransfers.map((t) => ({
      depositId: undefined as string | undefined,
      rawStatus: undefined as string | undefined,
      id: `p2p-${t.id}`,
      tone: (t.direction === 'SENT' ? 'out' : 'in') as 'out' | 'in',
      title:
        t.direction === 'SENT'
          ? `Sent to ${t.counterparty?.username ?? 'member'}`
          : `Received from ${t.counterparty?.username ?? 'member'}`,
      sub: t.senderWalletType || t.receiverWalletType
        ? `P2P Transfer · ${t.senderWalletType === 'EARNING' ? 'Earning' : 'Main'} → ${t.receiverWalletType === 'EARNING' ? 'Earning' : 'Main'}`
        : 'P2P Transfer',
      amount: t.amountUsdt,
      statusLabel: 'Completed',
      date: t.createdAt,
    }));
    return [...depRows, ...wdRows, ...incRows, ...p2pRows].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
  }, [deposits, withdrawals, incomeTxs, p2pTransfers]);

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
      return `Payment found on-chain. ${res.confirmations ?? 0}/${res.requiredConfirmations ?? '?'} confirmations — your balance will auto-credit, no action needed.`;
    }
    if (res.deduplicated && res.deposit?.status !== 'VERIFIED') {
      return 'Deposit is being processed — auto-verification is running, please wait a moment.';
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
        setNotice({ text: 'Deposit submitted. Auto-verification is running — status will update here automatically.' });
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
      const w = window as unknown as {
        ethereum?: Eip1193Provider;
        safepalProvider?: Eip1193Provider;
        okxwallet?: Eip1193Provider;
      };
      // SafePal injects safepalProvider (not window.ethereum) in its in-app
      // browser, so it must be checked or SafePal users see a false
      // "no wallet" error even though their wallet is present.
      return (w.ethereum ?? w.safepalProvider ?? w.okxwallet ?? null) as Eip1193Provider | null;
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
      // No injected wallet here: guide the member instead of showing a
      // scary "no wallet/app found" error — the options sheet explains
      // opening the site inside their wallet app or copying the address.
      setShowWalletOptionsModal(true);
      return;
    }
    setWalletBusy('connect');
    try {
      const accounts = (await provider.request({ method: 'eth_requestAccounts' })) as string[];
      const account = accounts?.[0] ?? '';
      if (!account) throw new Error('No account was returned by the wallet.');
      await ensureBscNetwork(provider);
      setConnectedAddress(account);
      setShowWalletOptionsModal(false);
      await refreshWalletBalance(provider, account);
    } catch (err) {
      const msg = (err as { message?: string })?.message ?? 'Wallet connection failed.';
      setWalletError(msg.includes('rejected') ? 'Connection request was rejected in your wallet.' : msg);
    } finally {
      setWalletBusy(null);
    }
  }, [getWalletProvider, ensureBscNetwork, refreshWalletBalance, boundWalletAddress]);

  const handlePayWithConnectedWallet = useCallback(async () => {
    setWalletError(null);
    setNotice(null);
    const provider = getWalletProvider();
    if (!provider) {
      // No injected wallet here: guide the member instead of showing a
      // scary "no wallet/app found" error — the options sheet explains
      // opening the site inside their wallet app or copying the address.
      setShowWalletOptionsModal(true);
      return;
    }
    if (!realMoneyEnabled) return;
    if (!depositPayment.atomic) {
      setWalletError('Enter a valid amount first.');
      return;
    }
    if (!depositPayment.to || !depositPayment.contract) {
      setWalletError(
        'Deposit address is still loading. Please wait a moment (or reopen the Wallet tab) and tap Pay again.',
      );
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
      // One-tap deposit: any wallet is accepted. Link this wallet
      // automatically on first use (as the withdrawal wallet) if none is linked.
      let bound = boundWalletAddress?.trim().toLowerCase() ?? '';
      try {
        const ov = await apiFetch<MemberOverviewResponse>('/members/overview');
        bound = ov.user?.bep20WalletAddress?.trim().toLowerCase() ?? '';
        setBoundWalletAddress(ov.user?.bep20WalletAddress ?? null);
        setBoundWalletKnown(true);
      } catch {
        /* fall back to the cached bound wallet from page load */
      }
      if (!bound) {
        await apiFetch('/members/me', {
          method: 'PATCH',
          body: JSON.stringify({ bep20WalletAddress: account }),
        });
        setBoundWalletAddress(account);
        setBoundWalletKnown(true);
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
          setNotice({ text: 'Payment sent. Auto-verification is running — balance will auto-credit after confirmations.' });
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
  }, [getWalletProvider, realMoneyEnabled, depositPayment, minAtomic, depositConfig, connectedAddress, ensureBscNetwork, refreshWalletBalance, loadWalletsData, boundWalletAddress]);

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
          txnPassword: wdTxnPin,
          idempotencyKey,
        }),
      });
      setWdAddress('');
      setWdTxnPin('');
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
          <div className="rounded-2xl border border-violet-500/40 bg-violet-500/10 px-4 py-3 text-xs text-violet-200">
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

        {/* Wallet navigation — Deposit/Withdraw/Send are standalone pages;
            this bar stays only on the Wallet overview page. */}
        {forcedTab ? (
          <nav id="wallet-tabs" aria-label="Wallet sections" className="wo-wallet-card sticky top-[60px] z-30 flex gap-1 overflow-x-auto rounded-full p-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
            <Link href="/dashboard/wallets" className="flex shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 py-2.5 text-[11px] font-black text-slate-300 transition hover:bg-white/5 hover:text-white active:scale-[0.97] sm:text-xs">
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></svg>
              <span>Wallet</span>
            </Link>
            <span aria-current="page" className="flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-white px-3.5 py-2.5 text-[11px] font-black text-[#17102c] shadow-[0_8px_20px_rgba(0,0,0,0.4)] sm:text-xs">
              {forcedTab === 'deposit' ? 'Deposit' : forcedTab === 'withdraw' ? 'Withdraw' : 'Send'}
            </span>
          </nav>
        ) : (
        <nav id="wallet-tabs" aria-label="Wallet sections" className="wo-wallet-card sticky top-[60px] z-30 flex gap-1 overflow-x-auto rounded-full p-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
          <Link href="/dashboard/wallets/deposit" className="flex shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 py-2.5 text-[11px] font-black text-slate-300 transition hover:bg-white/5 hover:text-white active:scale-[0.97] sm:text-xs">
            <span className="shrink-0">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/portal/assets/token-usdt.png" alt="" className="h-5 w-5 rounded-full" /></span>
            <span>Deposit</span>
          </Link>
          <Link href="/dashboard/wallets/withdraw" className="flex shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 py-2.5 text-[11px] font-black text-slate-300 transition hover:bg-white/5 hover:text-white active:scale-[0.97] sm:text-xs">
            <span className="shrink-0"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7" /><path d="M8 7h9v9" /></svg></span>
            <span>Withdraw</span>
          </Link>
          {p2pEnabled && (
            <Link href="/dashboard/wallets/send" className="flex shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 py-2.5 text-[11px] font-black text-slate-300 transition hover:bg-white/5 hover:text-white active:scale-[0.97] sm:text-xs">
              <span className="shrink-0"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></svg></span>
              <span>Send</span>
            </Link>
          )}
          {([
            { tab: 'history' as const, anchor: 'wallet-history', label: 'Transactions', icon: (<svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10" /></svg>) },
            { tab: 'deposit-history' as const, anchor: 'wallet-deposit-history', label: 'Deposit History', icon: (<svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>) },
          ]).map((item) => (
            <button
              key={item.tab}
              type="button"
              onClick={() => selectWalletTab(item.tab, item.anchor)}
              aria-pressed={activeWalletTab === item.tab}
              className={`flex shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 py-2.5 text-[11px] font-black transition active:scale-[0.97] sm:text-xs ${activeWalletTab === item.tab ? 'bg-white text-[#17102c] shadow-[0_8px_20px_rgba(0,0,0,0.4)]' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`}
            >
              <span className="shrink-0">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
        )}

        {/* Wallet Overview — premium glass credit card */}
        {!forcedTab && (
        <section className="wallet-premium-card rixos-enter rounded-3xl p-4 sm:p-5" aria-label="Wallet overview">
          <div className="flex items-start justify-between gap-3">
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-purple-200/90">USDT (BEP-20)</span>
            <button
              type="button"
              onClick={() => setHideBalance((v) => !v)}
              aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
              className="flex shrink-0 items-center gap-1.5 text-[11px] font-bold text-slate-300 transition hover:text-white"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></svg>
              {hideBalance ? 'Show' : 'Hide'}
            </button>
          </div>

          <div className="mt-2.5 flex items-center gap-2.5" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/portal/assets/icon-wallet-flat.png" alt="" className="h-9 w-9 shrink-0 object-contain invert opacity-90" />
            <span className="relative flex shrink-0 items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/portal/assets/token-usdt.png" alt="" className="h-7 w-7 rounded-full" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/portal/assets/token-bnb.png" alt="" className="-ml-2 h-7 w-7 rounded-full ring-2 ring-[#17102c]" />
            </span>
          </div>

          <div className="mt-2.5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-purple-200/90">Withdrawal Amount</div>
              <div className="mt-0.5 whitespace-nowrap text-[26px] font-black tracking-tight text-white sm:text-3xl">
                {hideBalance || (loading && !wallets) ? '••••••' : <AnimatedMoney value={earningWithdrawableTotal} />}
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-slate-300">
                Main Balance: {hideBalance || (loading && !wallets) ? '••••••' : `$${formatUsdtDisplay(wallets?.mainUsdtBalance ?? '0')}`}
              </div>
            </div>
            <div className="shrink-0 text-right font-mono text-xs font-bold text-purple-200/80" aria-hidden="true">
              •• {loading && !wallets ? '••••' : wallets?.userId ? wallets.userId.slice(-4) : '0000'}
            </div>
          </div>

          <div className="my-3 border-t border-white/15" />

          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-slate-300">Pending Withdrawal</span>
            <span className="font-black text-white">{loading && !wallets ? '••••••' : mask(`$${formatUsdtDisplay(pendingWithdrawal)}`)}</span>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
            {subWallets.map((s) => (
              <div key={s.label} className="min-w-0">
                <div className="truncate text-[9px] font-bold uppercase tracking-wide text-slate-400">{s.label}</div>
                <div className="truncate text-xs font-black text-white">{hideBalance || (loading && !wallets) ? '••••' : `$${formatUsdtDisplay(s.amount)}`}</div>
              </div>
            ))}
          </div>
        </section>
        )}

        {/* Recent Transactions */}

        <section className={`wo-wallet-card rixos-enter scroll-mt-32 rounded-3xl p-4 sm:p-5 ${activeWalletTab === 'history' ? 'wo-tab-panel-in' : 'hidden'}`} aria-label="Recent transactions" id="wallet-history">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-black text-white sm:text-base">
              <span className="h-4 w-1 rounded-full bg-gradient-to-b from-violet-400 to-violet-600" aria-hidden="true" />
              Recent Transactions
            </h2>
            {combinedHistory.length > 8 && (
              <button
                type="button"
                onClick={() => setShowAllTx((v) => !v)}
                className="text-[11px] font-bold text-violet-300 transition hover:underline"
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
                    <div className={`text-[10px] font-semibold ${item.statusLabel === 'Completed' ? 'text-slate-400' : item.statusLabel === 'Pending' ? 'text-violet-300' : 'text-rose-300'}`}>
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
          <section className={`wo-wallet-card rixos-enter scroll-mt-32 rounded-3xl p-4 sm:p-5 lg:col-span-2 ${activeWalletTab === 'deposit' ? 'wo-tab-panel-in' : 'hidden'}`} id="wallet-deposit">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-black text-white">
                  {depositStep === 'amount' ? 'Deposit' : depositStep === 'payment' ? 'Payment' : 'Verification'}
                </h2>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="relative flex shrink-0 items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/portal/assets/token-usdt.png" alt="USDT" className="h-9 w-9 rounded-full" />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/portal/assets/token-bnb.png" alt="BNB Smart Chain" className="-ml-2.5 h-9 w-9 rounded-full ring-2 ring-[#0b0817]" />
                </span>
                  <p className="text-xs text-slate-400">USDT · BNB Smart Chain (BEP-20)</p>
                </div>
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
                <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/30 p-3.5">
                  <div className="min-w-0">
                    <p className="text-xs font-black text-white">Withdrawal Wallet (Link / Bind)</p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                      {boundWalletAddress ? (
                        <span className="text-emerald-300">Linked: {maskAddress(boundWalletAddress)}</span>
                      ) : !boundWalletKnown ? (
                        'Checking linked wallet…'
                      ) : (
                        'No wallet linked yet'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setLinkWalletErr(null); setLinkWalletMsg(null); setShowLinkWalletModal(true); }}
                    className="shrink-0 rounded-full bg-white px-4 py-2.5 text-[11px] font-black text-[#17102c] transition hover:bg-violet-100 active:scale-[0.99]"
                  >
                    {boundWalletAddress ? 'Change Wallet' : 'Link Wallet'}
                  </button>
                </div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">Amount to deposit</label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    placeholder={depositConfig?.minDepositUsdt ?? '100'}
                    className="wo-txn-input pr-24"
                  />
                  <span className="pointer-events-none absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-1.5 text-sm font-black tracking-wider text-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/portal/assets/token-usdt.png" alt="" className="h-6 w-6 rounded-full" />
                    USDT
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(depositConfig?.minDepositUsdt ? [depositConfig.minDepositUsdt, '500', '1000', '5000'] : ['100', '500', '1000', '5000']).map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setDepositAmount(chip)}
                      className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition active:scale-[0.97] ${
                        depositAmount.trim() === chip
                          ? 'bg-gradient-to-r from-violet-600 to-violet-600 text-white'
                          : 'border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                {!depositPayment.atomic && (
                  <p className="mt-2 text-[11px] text-violet-300">Enter a valid amount to continue.</p>
                )}
                {belowMinimum && (
                  <p className="mt-2 text-[11px] text-violet-300">Minimum deposit is {depositConfig?.minDepositUsdt ?? '100'} USDT.</p>
                )}
                <button
                  type="button"
                  disabled={!depositPayment.atomic || belowMinimum}
                  onClick={() => setDepositStep('payment')}
                  className="mt-5 flex w-full items-center justify-between rounded-full bg-white px-6 py-4 text-sm font-black text-[#17102c] shadow-[0_14px_36px_rgba(0,0,0,0.45)] transition hover:bg-violet-100 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span>Continue</span>
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7" /><path d="M8 7h9v9" /></svg>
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

                {depositWatch === 'verified' ? (
                  <div className="mt-3 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-3 text-center">
                    <p className="text-sm font-black text-emerald-200">Payment received ✓</p>
                    <p className="mt-0.5 text-xs text-emerald-100/80">
                      ${formatUsdtDisplay(depositWatchAmount ?? depositAmount)} USDT credited to your Main Wallet.
                    </p>
                    <button
                      type="button"
                      onClick={() => { setDepositStep('amount'); setDepositWatch('idle'); setDepositWatchAmount(null); }}
                      className="mt-2.5 rounded-full bg-emerald-500 px-5 py-2 text-xs font-black text-emerald-950 transition hover:brightness-110 active:scale-[0.98]"
                    >
                      Done
                    </button>
                  </div>
                ) : (
                  <p className="mt-3 rounded-2xl border border-violet-400/25 bg-violet-500/10 px-3.5 py-2.5 text-center text-[11px] leading-relaxed text-violet-100/90">
                    {depositWatch === 'pending'
                      ? 'Payment detected — verifying on-chain, balance will auto-credit…'
                      : 'Waiting for payment… Paid from your linked wallet? It auto-detects — no hash needed. Paid from another wallet? Paste the hash below after paying.'}
                  </p>
                )}

                <div className="relative mt-5 space-y-3.5">
                  <span className="wo-txn-rail" aria-hidden="true" />
                  <div className="relative flex items-center gap-3">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/portal/assets/token-bnb.png" alt="BNB" className="h-7 w-7 rounded-full" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-white">BNB Smart Chain</span>
                      <span className="block text-[11px] text-slate-400">BEP-20 network · USDT only</span>
                    </span>
                  </div>
                  <div className="relative flex items-center gap-3">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/portal/assets/token-usdt.png" alt="USDT" className="h-7 w-7 rounded-full" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-white">{depositAmount.trim() || '0'} USDT</span>
                      <span className="block text-[11px] text-slate-400">Amount you send</span>
                    </span>
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  {connectedAddress && (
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
                        className="mt-3 w-full rounded-2xl bg-gradient-to-r from-violet-600 via-violet-600 to-purple-600 px-4 py-3.5 text-xs font-black uppercase tracking-widest text-white shadow-[0_10px_28px_rgba(168,85,247,0.35)] transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {walletBusy === 'pay' ? 'Confirm in your wallet\u2026' : `Pay ${depositAmount.trim() || '0'} USDT`}
                      </button>
                    </div>
                  )}
                  {walletError && <p className="text-[11px] leading-relaxed text-rose-300">{walletError}</p>}
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  {depositPayment.metamask && !payDisabled ? (
                    <a
                      href={depositPayment.metamask}
                      onClick={() => setDepositStep('verification')}
                      className="flex min-h-14 items-center justify-center gap-2.5 rounded-2xl border border-orange-400/40 bg-orange-500/10 px-3 py-2.5 text-[11px] font-black uppercase tracking-wider text-orange-100 transition hover:bg-orange-500/20 active:scale-[0.99]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/portal/assets/icon-metamask-logo.png" alt="MetaMask" className="h-9 w-9 shrink-0 object-contain" />
                      MetaMask
                    </a>
                  ) : (
                    <button type="button" disabled className="flex min-h-14 items-center justify-center gap-2.5 rounded-2xl bg-slate-700/60 px-3 py-2.5 text-[11px] font-black uppercase tracking-wider text-slate-400 opacity-70">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/portal/assets/icon-metamask-logo.png" alt="" className="h-9 w-9 shrink-0 object-contain grayscale opacity-60" />
                      MetaMask
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={payDisabled || !depositPayment.to}
                    onClick={() => {
                      setDepositStep('verification');
                      window.location.href = `https://link.safepal.io/wallet/openurl?url=${encodeURIComponent(window.location.href)}`;
                    }}
                    className="flex min-h-14 items-center justify-center gap-2.5 rounded-2xl border border-violet-400/40 bg-violet-500/10 px-3 py-2.5 text-[11px] font-black uppercase tracking-wider text-violet-100 transition hover:bg-violet-500/20 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/portal/assets/icon-safepal.png" alt="SafePal" className="h-9 w-9 shrink-0 object-contain" />
                    SafePal
                  </button>
                  <div className="col-span-2 rounded-2xl border border-violet-400/50 bg-gradient-to-b from-violet-600/20 to-purple-950/40 p-4 shadow-[0_0_28px_rgba(139,92,246,0.25)] ring-1 ring-violet-300/30">
                    <div className="flex items-center justify-center gap-2">
                      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-violet-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h13A2.5 2.5 0 0 1 21 8.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 15.5v-7Z" /><path d="M3 10h18" /></svg>
                      <span className="text-sm font-black tracking-wide text-white">Company Deposit Address</span>
                      <span className="rounded-full bg-violet-500/25 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-violet-100 ring-1 ring-violet-300/40">USDT · BEP-20</span>
                    </div>
                    {depositPayment.to && (
                      <div className="mt-3 flex justify-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(depositPayment.contract ? `ethereum:${depositPayment.contract}@${depositPayment.chainId}/transfer?address=${depositPayment.to}` : depositPayment.to)}`}
                          alt="Scan with any wallet app to pay this deposit address"
                          className="h-36 w-36 rounded-xl bg-white p-1.5"
                        />
                      </div>
                    )}
                    <p className="mt-1.5 text-center text-[11px] text-slate-400">Scan with any wallet app to pay</p>
                    <p className="mt-2.5 break-all text-center font-mono text-[13px] leading-relaxed text-violet-100">
                      {depositPayment.to || 'Loading\u2026'}
                    </p>
                    <p className="mt-2 text-center text-xs text-slate-200">
                      Send <span className="font-black text-violet-200">{depositAmount.trim() || '0'} USDT</span> to this address — send only USDT (BEP-20).
                    </p>
                    <button
                      type="button"
                      disabled={payDisabled || !depositPayment.to}
                      onClick={() => {
                        void handleCopyDepositAddress();
                        setNotice({
                          text: 'Address copied — open your wallet app (SafePal / MetaMask / Trust Wallet) and send USDT (BEP-20) to this address. Paid from your linked wallet? It auto-verifies, no hash needed.',
                        });
                      }}
                      className="mt-3 flex w-full min-h-14 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-600 to-purple-600 px-4 text-sm font-black uppercase tracking-widest text-white shadow-[0_10px_28px_rgba(139,92,246,0.4)] transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                      {addressCopied ? 'Address Copied \u2713' : 'Copy Address'}
                    </button>
                    <p className="mt-2 text-center text-[11px] leading-relaxed text-slate-400">
                      Paid from another wallet? Paste the hash below — payment will auto-verify.
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-center text-[11px] leading-relaxed text-slate-400">
                  Tap MetaMask or SafePal above to open your wallet app — or copy the company address above and send from your wallet app.
                </p>

                <form onSubmit={handleDepositSubmit} className="mt-4 rounded-2xl border border-white/10 bg-black/40 p-3.5">
                  <label className="block text-xs font-bold text-slate-200">
                    Already paid from another wallet? Paste tx hash here
                  </label>
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={txHash}
                      onChange={(e) => { setTxHash(e.target.value); setManualError(null); }}
                      placeholder="0x…"
                      disabled={!realMoneyEnabled || submitting}
                      className="min-w-0 flex-1 rounded-xl border border-white/15 bg-[#061733] px-3 py-2.5 font-mono text-sm text-white placeholder-slate-500 outline-none transition focus:border-violet-400 disabled:opacity-50"
                    />
                    <button
                      type="button"
                      onClick={() => void handlePasteTxHash()}
                      disabled={!realMoneyEnabled || submitting}
                      className="shrink-0 rounded-xl border border-white/20 bg-white/5 px-3 py-2.5 text-[11px] font-black uppercase tracking-wider text-white transition hover:bg-white/10 active:scale-[0.99] disabled:opacity-40"
                    >
                      Paste
                    </button>
                    <button
                      type="submit"
                      disabled={!realMoneyEnabled || submitting}
                      className="shrink-0 rounded-xl bg-gradient-to-r from-violet-600 to-violet-600 px-4 py-2.5 text-[11px] font-black uppercase tracking-wider text-white transition hover:bg-white/10 active:scale-[0.99] disabled:opacity-40"
                    >
                      {submitting ? 'Checking…' : 'Verify'}
                    </button>
                  </div>
                  {manualError && <p className="mt-2 text-[11px] text-rose-300">{manualError}</p>}
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                    Payments from any wallet are accepted — the system verifies them on-chain and credits automatically.
                  </p>
                </form>

                <div className="mt-4 rounded-2xl border border-white/10 bg-black/40 p-3.5">
                  <div className="flex items-center gap-2 text-xs font-black text-white">
                    <svg viewBox="0 0 24 24" className="h-4 w-4 text-emerald-300" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l7 2.6V11c0 4.8-3 8.2-7 10-4-1.8-7-5.2-7-10V5.6L12 3z" /><path d="m9 12 2 2 4-4.5" /></svg>
                    How auto-verification works
                  </div>
                  <ol className="mt-2.5 space-y-2">
                    {[
                      'Tap MetaMask or SafePal above to open your wallet app, or copy the company address and send the exact USDT (BEP-20) amount from any wallet app.',
                      'Payments from your linked wallet are detected and verified automatically on BNB Smart Chain — receiver wallet, amount and confirmations. Payments from any other wallet are accepted once you paste the hash below.',
                      'Once verified, USDT is credited to your Main Wallet automatically. Track it above: Sent \u2192 Pending \u2192 Complete. If the hash is ever missed, paste it in the Verification step and tap Verify.',
                    ].map((step, i) => (
                      <li key={step.slice(0, 16)} className="flex items-start gap-2.5 text-[11px] leading-relaxed text-slate-300">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400/90 text-[10px] font-black text-amber-950">{i + 1}</span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>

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

                <div className="mt-4 px-2 py-2">
                  <div className="flex items-center justify-center">
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-violet-600 text-[11px] font-black text-white shadow-[0_10px_24px_rgba(124,58,237,0.45)]">Sent</span>
                    <span className="h-px w-7 shrink-0 bg-white/50" aria-hidden="true" />
                    <span className={`flex h-[4.5rem] w-[4.5rem] shrink-0 items-center justify-center rounded-full text-[11px] font-black ring-8 ${activeDepositStatus === 'Approved' ? 'bg-emerald-400 text-emerald-950 ring-emerald-400/20' : activeDepositStatus === 'Rejected' ? 'bg-rose-400 text-rose-950 ring-rose-400/20' : 'bg-white text-[#17102c] ring-white/15'}`}>
                      {activeDepositStatus === 'Approved' ? 'Approved' : activeDepositStatus === 'Rejected' ? 'Rejected' : 'Pending'}
                    </span>
                    <span className="w-7 shrink-0 border-t-2 border-dashed border-white/30" aria-hidden="true" />
                    <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-[10px] font-black ${activeDepositStatus === 'Approved' ? 'bg-emerald-500/30 text-emerald-200' : 'bg-violet-500/25 text-violet-200'}`}>Complete</span>
                  </div>
                  <p className="mt-3 text-center text-xs text-slate-400">
                    {activeDepositStatus === 'Approved'
                      ? `${activeDeposit ? `${formatUsdtDisplay(activeDeposit.amountUsdt)} USDT credited` : ''}`
                      : `${depositAmount.trim()} USDT`}
                  </p>
                </div>

                                {activeDepositId && activeDepositStatus !== 'Approved' && (
                  <p className="mx-2 mt-4 rounded-xl border border-emerald-400/30 bg-emerald-950/30 px-4 py-3 text-center text-xs leading-relaxed text-emerald-100">
                    Auto-verification is running — your balance will auto-credit after on-chain confirmations.
                    Your payment will still credit even if you close this page — no action needed.
                  </p>
                )}

                                {!activeDepositId && activeDepositStatus !== 'Approved' && (
                  <form onSubmit={handleDepositSubmit} className="mt-4 space-y-3">
                    <label className="block text-xs font-medium text-slate-300">Transaction Hash</label>
                    <input
                      type="text"
                      required
                      value={txHash}
                      onChange={(e) => { setTxHash(e.target.value); setManualError(null); }}
                      placeholder="0x…"
                      disabled={!realMoneyEnabled || submitting}
                      className="w-full rounded-xl border border-white/15 bg-[#061733] px-3 py-2.5 font-mono text-sm text-white placeholder-slate-500 outline-none transition focus:border-violet-400 disabled:opacity-50"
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
                        className="rounded-xl bg-gradient-to-r from-violet-600 to-violet-600 px-3 py-3 text-[11px] font-black uppercase tracking-wider text-white transition hover:brightness-110 active:scale-[0.99] disabled:opacity-40"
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

          <section className={`wo-wallet-card rixos-enter scroll-mt-32 rounded-3xl p-4 sm:p-5 lg:col-span-2 ${activeWalletTab === 'deposit-history' ? 'wo-tab-panel-in' : 'hidden'}`} id="wallet-deposit-history">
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
                                : 'bg-violet-500/15 text-violet-300'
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

          <section className={`wo-wallet-card rixos-enter scroll-mt-32 rounded-3xl p-4 sm:p-5 ${activeWalletTab === 'withdraw' ? 'wo-tab-panel-in' : 'hidden'}`} id="wallet-withdraw">
                        <div className="flex items-center gap-3">
                          <span className="relative flex shrink-0 items-center">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src="/portal/assets/token-usdt.png" alt="USDT" className="h-11 w-11 rounded-full" />
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src="/portal/assets/token-bnb.png" alt="BNB Smart Chain" className="-ml-3 h-11 w-11 rounded-full ring-2 ring-[#0b0817]" />
                          </span>
                          <div>
                            <h2 className="text-xl font-black text-white">Withdraw</h2>
                            <p className="text-xs text-slate-400">USDT · BNB Smart Chain (BEP-20)</p>
                          </div>
                        </div>
            <p className="mt-1 text-xs text-slate-400">
              Min <strong className="text-slate-200">10 USDT</strong> · Fee <strong className="text-slate-200">10%</strong> — you receive 90%
            </p>
            <p className="mt-1 text-[11px] text-slate-400">Withdrawable (Main + Earnings): <strong className="text-emerald-300">${formatUsdtDisplay(withdrawableTotal)} USDT</strong></p>

            <form onSubmit={handleWithdrawalSubmit} className="mt-3 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">Amount to withdraw</label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={wdAmount}
                    onChange={(e) => setWdAmount(e.target.value)}
                    placeholder="10.0000"
                    className="wo-txn-input pr-24"
                  />
                  <span className="pointer-events-none absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-1.5 text-sm font-black tracking-wider text-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/portal/assets/token-usdt.png" alt="" className="h-6 w-6 rounded-full" />
                    USDT
                  </span>
                </div>
              </div>

              <div className="relative space-y-3.5">
                <span className="wo-txn-rail" aria-hidden="true" />
                <div className="relative flex items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-[#17102c]">
                    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h13A2.5 2.5 0 0 1 21 8.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 15.5v-7Z" /><path d="M3 10h18" /></svg>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-white">You Receive (90%)</span>
                    <span className="block text-[11px] text-slate-400">Sent to your BEP-20 wallet</span>
                  </span>
                  <strong className="shrink-0 text-sm font-black text-emerald-300">${wdPreview.net90} USDT</strong>
                </div>
                <div className="relative flex items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-black/60 ring-1 ring-white/15">
                    <svg viewBox="0 0 24 24" className="h-6 w-6 text-violet-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 20v-6M11 20V5M17 20v-9" /></svg>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-slate-200">Company Fee (5%)</span>
                    <span className="block text-[11px] text-slate-500">System fee</span>
                  </span>
                  <span className="shrink-0 text-sm font-bold text-slate-300">${wdPreview.company5} USDT</span>
                </div>
                <div className="relative flex items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-black/60 ring-1 ring-white/15">
                    <svg viewBox="0 0 24 24" className="h-6 w-6 text-violet-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /></svg>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-slate-200">Champion Pool (5%)</span>
                    <span className="block text-[11px] text-slate-500">Leadership pool share</span>
                  </span>
                  <span className="shrink-0 text-sm font-bold text-slate-300">${wdPreview.pool5} USDT</span>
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
                  className="w-full rounded-xl border border-white/15 bg-[#061733] px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-violet-400 disabled:opacity-50"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-300">Transaction Password</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={wdTxnPin}
                  onChange={(e) => setWdTxnPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6-digit PIN"
                  disabled={!realMoneyEnabled || submitting}
                  className="w-full rounded-xl border border-white/15 bg-[#061733] px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-violet-400 disabled:opacity-50"
                />
                {wallets && !wallets.transactionPasswordSet && (
                  <p className="mt-1 text-[11px] text-violet-300">
                    Not set yet —{' '}
                    <Link href="/dashboard/profile#transaction-password" className="font-bold underline">set your transaction password</Link>{' '}
                    first, you will need it for every withdrawal.
                  </p>
                )}
                <p className="mt-1 text-[11px] text-slate-400">
                  Forgot your PIN?{' '}
                  <Link href="/dashboard/profile#transaction-password" className="font-bold text-violet-300 underline">Reset it using your account password</Link>
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={!realMoneyEnabled || !wdPreview.valid || submitting || wdTxnPin.length !== 6}
                  className="flex flex-1 items-center justify-between rounded-full bg-white px-6 py-4 text-sm font-black text-[#17102c] shadow-[0_14px_36px_rgba(0,0,0,0.45)] transition hover:bg-violet-100 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span>{realMoneyEnabled ? 'Withdraw' : 'Unavailable'}</span>
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7" /><path d="M8 7h9v9" /></svg>
                </button>
                <Link
                  href="/dashboard/wallets"
                  className="flex items-center justify-between gap-2 rounded-full border border-white/30 px-5 py-4 text-sm font-black text-white transition hover:bg-white/10 active:scale-[0.99]"
                >
                  <span>History</span>
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7" /><path d="M8 7h9v9" /></svg>
                </Link>
              </div>
            </form>
          </section>

          <section className={`wo-wallet-card rixos-enter scroll-mt-32 rounded-3xl p-4 sm:p-5 ${activeWalletTab === 'send' ? 'wo-tab-panel-in' : 'hidden'}`} id="wallet-send" aria-label="Send USDT to member">
            <h2 className="text-xl font-black text-white">Send to Member</h2>
            <p className="mt-1 text-xs text-slate-400">
              P2P transfer — instant, no fee. Minimum 10 USDT. Choose which wallet to send from, and which wallet the receiver should get it in.
            </p>

            {p2pStep === 'details' ? (
              <div className="mt-4 space-y-3">
                <label className="block text-xs font-bold text-slate-300">
                  Receiver Referral ID or Username
                  <div className="mt-1.5 flex gap-2">
                    <input
                      value={p2pReceiverInput}
                      onChange={(e) => {
                        setP2pReceiverInput(e.target.value);
                        setP2pReceiver(null);
                        setP2pIdemKey(null);
                        setP2pError(null);
                      }}
                      placeholder="e.g. RX4B7CD919 or username"
                      className="min-w-0 flex-1 rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2.5 text-sm text-white placeholder-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => void handleP2PLookup()}
                      disabled={p2pLookupBusy || !p2pReceiverInput.trim()}
                      className="shrink-0 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 px-4 py-2.5 text-xs font-black text-white transition hover:brightness-110 disabled:opacity-50"
                    >
                      {p2pLookupBusy ? 'Checking…' : 'Find'}
                    </button>
                  </div>
                </label>

                {p2pReceiver && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5">
                    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-emerald-300" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                    <div className="min-w-0 text-xs">
                      <span className="font-black text-white">{p2pReceiver.username}</span>{' '}
                      <span className="text-slate-300">({p2pReceiver.referralCode})</span>
                      <span className="block text-emerald-300">Receiver verified — double-check before sending.</span>
                    </div>
                  </div>
                )}

                <div>
                  <div className="text-xs font-bold text-slate-300">Send from which wallet?</div>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {([
                      ['MAIN', 'Main Wallet', wallets?.mainUsdtBalance ?? '0'],
                      ['EARNING', 'Earning Wallet', p2pEarningTotal],
                    ] as Array<['MAIN' | 'EARNING', string, string]>).map(([value, label, balance]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={p2pSenderWallet === value}
                        onClick={() => { setP2pSenderWallet(value); setP2pIdemKey(null); setP2pError(null); }}
                        className={`rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${
                          p2pSenderWallet === value
                            ? 'border-violet-400 bg-violet-500/25 text-white'
                            : 'border-white/15 bg-slate-950/60 text-slate-300 hover:text-white'
                        }`}
                      >
                        <span className="block text-xs font-black">{label}</span>
                        <span className="block text-[10px] text-slate-400">{hideBalance ? '••••••' : `$${formatUsdtDisplay(balance)}`} USDT</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold text-slate-300">Which wallet should the receiver get it in?</div>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {([
                      ['MAIN', 'Main Wallet'],
                      ['EARNING', 'Earning Wallet'],
                    ] as Array<['MAIN' | 'EARNING', string]>).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={p2pReceiverWallet === value}
                        onClick={() => { setP2pReceiverWallet(value); setP2pIdemKey(null); setP2pError(null); }}
                        className={`rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${
                          p2pReceiverWallet === value
                            ? 'border-violet-400 bg-violet-500/25 text-white'
                            : 'border-white/15 bg-slate-950/60 text-slate-300 hover:text-white'
                        }`}
                      >
                        <span className="block text-xs font-black">{label}</span>
                        <span className="block text-[10px] text-slate-400">{value === 'MAIN' ? 'Goes to receiver Main wallet' : 'Goes to receiver Earning wallet'}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block text-xs font-bold text-slate-300">
                  Amount (USDT)
                  <input
                    value={p2pAmount}
                    onChange={(e) => {
                      setP2pAmount(e.target.value);
                      setP2pIdemKey(null);
                    }}
                    inputMode="decimal"
                    placeholder="10"
                    className="mt-1.5 w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2.5 text-sm text-white placeholder-slate-500"
                  />
                </label>
                <p className="text-[11px] text-slate-400">
                  {p2pSenderWallet === 'EARNING' ? 'Earning wallet balance' : 'Main wallet balance'}:{' '}
                  {hideBalance ? '••••••' : `$${formatUsdtDisplay(p2pSourceBalance)} USDT`} · Minimum 10 USDT
                </p>

                {p2pError && (
                  <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {p2pError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={!p2pReceiver || !p2pAmountValid}
                  onClick={() => {
                    setP2pError(null);
                    setP2pStep('confirm');
                  }}
                  className="w-full rounded-full bg-gradient-to-r from-violet-600 to-purple-600 px-5 py-3 text-sm font-black text-white shadow-[0_10px_28px_rgba(147,51,234,0.35)] transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Continue
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="space-y-2 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 text-xs text-slate-300">
                  <p className="flex justify-between"><span className="text-slate-400">To</span><span className="font-bold text-white">{p2pReceiver?.username} ({p2pReceiver?.referralCode})</span></p>
                  <p className="flex justify-between"><span className="text-slate-400">Amount</span><span className="font-bold text-white">${formatUsdtDisplay(p2pAmount.trim())} USDT</span></p>
                  <p className="flex justify-between"><span className="text-slate-400">Fee</span><span className="font-bold text-white">$0.00</span></p>
                  <p className="flex justify-between"><span className="text-slate-400">From</span><span className="font-bold text-white">{p2pSenderWallet === 'EARNING' ? 'Earning Wallet' : 'Main Wallet'}</span></p>
                  <p className="flex justify-between"><span className="text-slate-400">To Wallet</span><span className="font-bold text-white">Receiver {p2pReceiverWallet === 'EARNING' ? 'Earning Wallet' : 'Main Wallet'}</span></p>
                </div>
                <p className="text-[11px] text-amber-200">
                  Transfer is instant and cannot be reversed. Please make sure the receiver is correct.
                </p>
                {p2pError && (
                  <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {p2pError}
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={p2pBusy}
                    onClick={() => {
                      setP2pStep('details');
                      setP2pError(null);
                    }}
                    className="flex-1 rounded-full border border-white/30 px-4 py-3 text-sm font-black text-white transition hover:bg-white/10 disabled:opacity-50"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={p2pBusy}
                    onClick={() => void handleP2PSend()}
                    className="flex-[2] rounded-full bg-gradient-to-r from-emerald-500 to-green-600 px-4 py-3 text-sm font-black text-white shadow-[0_10px_28px_rgba(16,185,129,0.35)] transition hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
                  >
                    {p2pBusy ? 'Sending…' : 'Confirm Send'}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
                {/* Wallet Summary — hidden on standalone Deposit/Withdraw/Send pages */}
        {!forcedTab && (
        <>
        <section aria-label="Wallet summary">
          <h2 className="flex items-center gap-2 text-sm font-black text-white sm:text-base">
            <span className="h-4 w-1 rounded-full bg-gradient-to-b from-violet-400 to-violet-600" aria-hidden="true" />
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
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-purple-500/15 text-violet-300">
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
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-violet-400/40 text-violet-300">
            <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
          </span>
          <div>
            <h2 className="text-sm font-black text-violet-300">Withdrawal Deduction (10%)</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
              On every withdrawal: 90% to you, 5% Company Fee and 5% to Leadership Champion Pool.
            </p>
          </div>
        </section>
        </>
        )}

      </div>
      {showLinkWalletModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
          onClick={(e) => { if (e.target === e.currentTarget) setShowLinkWalletModal(false); }}
        >
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#17102c] p-5 shadow-2xl" role="dialog" aria-modal="true" aria-label="Link Withdrawal Wallet">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-black text-white">Link Withdrawal Wallet</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  This wallet is linked for withdrawals. You can deposit from any wallet — payment auto-credits once the hash is verified. Opening MetaMask / SafePal above sends payment from your wallet app.
                </p>
              </div>
              <button type="button" aria-label="Close" onClick={() => setShowLinkWalletModal(false)} className="shrink-0 rounded-full border border-white/20 bg-white/5 px-3 py-1.5 text-sm font-black text-white transition hover:bg-white/15 active:scale-95">
                ×
              </button>
            </div>
            {boundWalletAddress && (
              <p className="mt-3 truncate font-mono text-[11px] text-emerald-300">Abhi linked wallet: {maskAddress(boundWalletAddress)}</p>
            )}
            <label className="mb-1 mt-4 block text-xs font-semibold uppercase tracking-wider text-slate-400" htmlFor="link-wallet-input">
              BEP-20 Wallet Address
            </label>
            <input
              id="link-wallet-input"
              type="text"
              autoFocus
              value={linkWalletInput}
              onChange={(e) => { setLinkWalletInput(e.target.value); setLinkWalletErr(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') void handleLinkWallet(); }}
              placeholder="0x... your BEP-20 wallet address"
              className="wo-txn-input font-mono"
            />
            {linkWalletErr && <p className="mt-2 text-[11px] leading-relaxed text-rose-300">{linkWalletErr}</p>}
            {linkWalletMsg && <p className="mt-2 text-[11px] leading-relaxed text-emerald-300">{linkWalletMsg}</p>}
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setShowLinkWalletModal(false)} className="rounded-full border border-white/25 bg-white/5 px-5 py-3 text-xs font-black uppercase tracking-wider text-white transition hover:bg-white/10 active:scale-[0.99]">
                Cancel
              </button>
              <button type="button" onClick={() => void handleLinkWallet()} disabled={linkingWallet} className="flex-1 rounded-full bg-white px-5 py-3 text-xs font-black uppercase tracking-wider text-[#17102c] transition hover:bg-violet-100 active:scale-[0.99] disabled:opacity-50">
                {linkingWallet ? 'Linking\u2026' : 'Link Wallet'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showWalletOptionsModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
          onClick={(e) => { if (e.target === e.currentTarget) setShowWalletOptionsModal(false); }}
        >
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#17102c] p-5 shadow-2xl" role="dialog" aria-modal="true" aria-label="Wallet options">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-black text-white">Connect / Pay with Wallet</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">Open your wallet app with the buttons below, or copy the company address and send USDT (BEP-20) from your wallet app.</p>
                {depositPayment.to && (
                  <p className="mt-2 break-all font-mono text-[11px] leading-relaxed text-purple-200">{depositPayment.to}</p>
                )}
              </div>
              <button type="button" aria-label="Close" onClick={() => setShowWalletOptionsModal(false)} className="shrink-0 rounded-full border border-white/20 bg-white/5 px-3 py-1.5 text-sm font-black text-white transition hover:bg-white/15 active:scale-95">
                ×
              </button>
            </div>
            <div className="mt-4 space-y-2">
              {depositPayment.metamask && !payDisabled ? (
                <a href={depositPayment.metamask} onClick={() => setShowWalletOptionsModal(false)} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-orange-400/40 bg-orange-500/10 px-4 py-3.5 text-xs font-black uppercase tracking-widest text-orange-100 transition hover:bg-orange-500/20 active:scale-[0.99]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/portal/assets/icon-metamask-logo.png" alt="" className="h-7 w-7 shrink-0 object-contain" />
                  Pay with MetaMask
                </a>
              ) : (
                <button type="button" disabled className="w-full rounded-2xl bg-slate-700/60 px-4 py-3.5 text-xs font-black uppercase tracking-widest text-slate-400 opacity-70">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/portal/assets/icon-metamask-logo.png" alt="" className="mr-2 inline h-6 w-6 object-contain opacity-60 grayscale" />
                  Pay with MetaMask
                </button>
              )}
              <button
                type="button"
                disabled={payDisabled || !depositPayment.to}
                onClick={() => {
                  setShowWalletOptionsModal(false);
                  setDepositStep('verification');
                  window.location.href = `https://link.safepal.io/wallet/openurl?url=${encodeURIComponent(window.location.href)}`;
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-violet-400/40 bg-violet-500/10 px-4 py-3.5 text-xs font-black uppercase tracking-widest text-violet-100 transition hover:bg-violet-500/20 active:scale-[0.99] disabled:opacity-50"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/portal/assets/icon-safepal.png" alt="" className="h-7 w-7 shrink-0 object-contain" />
                Pay with SafePal
              </button>
              <button
                type="button"
                disabled={!depositPayment.to}
                onClick={() => {
                  void handleCopyDepositAddress();
                  setNotice({
                    text: 'Company address copied — open your wallet app (SafePal / MetaMask / Trust Wallet) and send USDT (BEP-20) to this address. Paid from your linked wallet? It auto-verifies, no hash needed.',
                  });
                  setShowWalletOptionsModal(false);
                }}
                className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-purple-600 px-4 py-3.5 text-xs font-black uppercase tracking-widest text-white shadow-[0_10px_28px_rgba(139,92,246,0.35)] transition hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
              >
                {addressCopied ? 'Company Address Copied ✓' : 'Copy Company Address'}
              </button>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
              Payments from your linked wallet auto-verify — no hash needed. Paid from another wallet? Paste the hash on the payment screen.
            </p>
          </div>
        </div>
      )}

    </PortalShell>
  );
}

export default function MemberWalletsPage() {
  return <WalletsPageContent />;
}
