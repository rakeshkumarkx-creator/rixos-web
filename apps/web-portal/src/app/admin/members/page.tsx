'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { apiFetch, clearCachedSessionUser, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';
import { AnimatedMoney, AnimatedNumber } from '@/components/viz';
import { incomeStatusLabel } from '@/lib/simple-labels';

interface PackagePlanRow {
  id: string;
  name?: string | null;
  amountUsdt: string | number;
}

interface MemberIncomeDetail {
  memberId: string;
  username: string;
  referralCode: string;
  profile?: {
    email: string | null;
    phone: string | null;
    gender: string | null;
    bep20WalletAddress: string | null;
    isActive: boolean;
    isWorking: boolean;
    isWithdrawalFrozen: boolean;
    isRoiBlocked: boolean;
    differentialRankId: number;
    combinedInvestmentUsdt: string;
    activeDirectCount: number;
    createdAt: string | null;
    sponsor: { id: string; username: string; referralCode: string; bep20WalletAddress: string | null } | null;
  } | null;
  wallets?: {
    mainUsdtBalance: string;
    personalRoiWallet: string;
    directLevelWallet: string;
    differentialWallet: string;
    sameRankExtraWallet: string;
    rewardPoolWallet: string;
    totalDeposited: string;
    totalWithdrawn: string;
  } | null;
  incomeByType?: Array<{ incomeType: string; totalUsdt: string }>;
  totalIncomeUsdt?: string;
  directs: Array<{
    id: string;
    username: string;
    email: string;
    referralCode: string;
    isActive: boolean;
    isWorking: boolean;
    combinedInvestmentUsdt: string;
    activePackageUsdt: string;
    mainUsdtBalance: string;
    createdAt: string;
  }>;
  packages: Array<{
    id: string;
    planName: string | null;
    amountUsdt: string;
    roiEarnedUsdt: string;
    totalEarnedUsdt: string;
    status: string;
    activatedAt: string;
  }>;
}

interface IncomeSummaryRow {
  period: string;
  personalRoiUsdt: string;
  directReferralUsdt: string;
  generationLevelUsdt: string;
  excellenceAwardUsdt: string;
  teamBusinessRewardUsdt: string;
  differentialIncomeUsdt: string;
  sameRankExtraUsdt: string;
  championPoolPayoutUsdt: string;
  totalIncomeUsdt: string;
}

interface IncomeTxRow {
  id: string;
  incomeType: string;
  incomeAmount: string;
  entryStatus: string;
  transactionDate: string;
  downlineUsername: string | null;
  downlineReferralCode: string | null;
  levelNumber: number | null;
}

const INCOME_TYPE_LABELS: Record<string, string> = {
  PERSONAL_ROI: 'Personal ROI',
  DIRECT_REFERRAL: 'Direct Referral',
  GENERATION_LEVEL: 'Generation Level',
  EXCELLENCE_AWARD: 'Excellence Award',
  TEAM_BUSINESS_REWARD: 'Team Business Reward',
  DIFFERENTIAL_INCOME: 'Differential Income',
  SAME_RANK_EXTRA_20: 'Same Rank Extra',
  CHAMPION_POOL_PAYOUT: 'Champion Pool Payout',
};

interface AdminMemberRow {
  id: string;
  username: string;
  email: string;
  phone?: string | null;
  gender?: string | null;
  profilePhotoUrl?: string | null;
  role: string;
  referralCode: string;
  sponsor?: { id: string; username: string; referralCode: string } | null;
  isActive: boolean;
  isWorking: boolean;
  isWithdrawalFrozen?: boolean;
  isRoiBlocked?: boolean;
  activeDirectCount: number;
  differentialRankId: number | null;
  combinedInvestmentUsdt: string;
  activePackageUsdt: string;
  mainUsdtBalance: string;
  earningTotalUsdt?: string;
  totalIncomeUsdt?: string;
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
  const [adjActivatePackage, setAdjActivatePackage] = useState(false);
  const [adjPlanId, setAdjPlanId] = useState('');
  const [adjIdempotencyKey, setAdjIdempotencyKey] = useState('');
  const [plans, setPlans] = useState<PackagePlanRow[]>([]);
  const [packageModalMember, setPackageModalMember] = useState<AdminMemberRow | null>(null);
  const [detailMember, setDetailMember] = useState<AdminMemberRow | null>(null);
  const [detailData, setDetailData] = useState<MemberIncomeDetail | null>(null);
  const [detailSummaryRows, setDetailSummaryRows] = useState<IncomeSummaryRow[]>([]);
  const [detailTxs, setDetailTxs] = useState<IncomeTxRow[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [packagePlanId, setPackagePlanId] = useState('');
  const [packageReason, setPackageReason] = useState('');
  const [packageIdempotencyKey, setPackageIdempotencyKey] = useState('');

  useEffect(() => {
    apiFetch<PackagePlanRow[]>('/packages/plans')
      .then((d) => setPlans(Array.isArray(d) ? d : []))
      .catch(() => setPlans([]));
  }, []);

  const [pwModalMember, setPwModalMember] = useState<AdminMemberRow | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const [profileModalMember, setProfileModalMember] = useState<AdminMemberRow | null>(null);
  const [profUsername, setProfUsername] = useState('');
  const [profEmail, setProfEmail] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profGender, setProfGender] = useState('');
  const [profWallet, setProfWallet] = useState('');
  const [profSponsor, setProfSponsor] = useState('');
  const [profPassword, setProfPassword] = useState('');

  const [platform, setPlatform] = useState<{
    total: number;
    active: number;
    inactive: number;
    withdrawalBlocked: number;
    roiBlocked: number;
    activeInvestment: string;
    activePackages: number;
    totalDeposits: string;
    paidOut: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiFetch<{ members: { total: number; active: number; inactive: number; blocked: number }; wallets: { totalInFundUsdt: string; totalPackagesUsdt: string; totalPackagesCount: number }; withdrawals: { totalNetUsdt: string } }>('/admin/dashboard-summary').catch(() => null),
      apiFetch<{ roiBlockedCount?: number }>('/admin/account-control?limit=1').catch(() => null),
    ]).then(([d, a]) => {
      if (cancelled || !d) return;
      setPlatform({
        total: d.members.total,
        active: d.members.active,
        inactive: d.members.inactive,
        withdrawalBlocked: d.members.blocked,
        roiBlocked: a?.roiBlockedCount ?? 0,
        activeInvestment: d.wallets.totalPackagesUsdt,
        activePackages: d.wallets.totalPackagesCount,
        totalDeposits: d.wallets.totalInFundUsdt,
        paidOut: d.withdrawals.totalNetUsdt,
      });
    });
    return () => { cancelled = true; };
  }, []);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ limit: '250' });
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
    if (!window.confirm(`Sign in as member: ${m.username} (${m.referralCode})? all your actions will be recorded.`)) return;
    setBusyId(m.id);
    setError(null);
    try {
      await apiFetch(`/admin/members/${m.id}/view-as`, { method: 'POST' });
      // Signed-in session is set by the server — reload as the member.
      clearCachedSessionUser();
      window.location.href = dest;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start member sign-in.');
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
      ['Username', 'Email', 'Member ID', 'Sponsor Name', 'Sponsor ID', 'Role', 'Status', 'Working', 'Rank ID', 'Active Directs', 'Combined Investment', 'Active Package', 'Main Balance', 'Earning Total', 'Total Income', 'Total Deposited', 'Total Withdrawn', 'ROI Blocked', 'Withdrawal Blocked', 'Wallet Address', 'Joined'].join(','),
      ...members.map((m) => [m.username, m.email, m.referralCode, m.sponsor?.username ?? '', m.sponsor?.referralCode ?? '', m.role, m.isActive ? 'ACTIVE' : 'FROZEN', m.isWorking ? 'YES' : 'NO', String(m.differentialRankId ?? 0), String(m.activeDirectCount), m.combinedInvestmentUsdt, m.activePackageUsdt, m.mainUsdtBalance, m.earningTotalUsdt ?? '0', m.totalIncomeUsdt ?? '0', m.totalDeposited, m.totalWithdrawn, m.isRoiBlocked ? 'YES' : 'NO', m.isWithdrawalFrozen ? 'YES' : 'NO', m.bep20WalletAddress ?? '', m.createdAt].map(esc).join(',')),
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
    const activatePackage = adjDirection === 'CREDIT' && adjActivatePackage;
    if (activatePackage && !adjPlanId) {
      setError('Please select a package plan to activate.');
      return;
    }
    const confirmText = activatePackage
      ? `Credit $${adjAmount.trim()} USDT to ${walletModalMember.username} AND activate the selected package? Reason: ${adjReason.trim() || '—'}`
      : `${adjDirection === 'CREDIT' ? 'Credit' : 'Debit'} $${adjAmount.trim()} USDT ${adjDirection === 'CREDIT' ? 'to' : 'from'} ${walletModalMember.username}? Reason: ${adjReason.trim() || '—'}`;
    if (!window.confirm(confirmText)) return;
    setBusyId(walletModalMember.id);
    setError(null);
    setFeedback(null);
    try {
      if (activatePackage) {
        await apiFetch(`/admin/members/${walletModalMember.id}/top-up-activate`, {
          method: 'POST',
          body: JSON.stringify({
            amountUsdt: adjAmount.trim(),
            planId: adjPlanId,
            reason: adjReason.trim(),
            idempotencyKey: adjIdempotencyKey,
          }),
        });
        setFeedback(`Top-up $${adjAmount.trim()} credited and package activated for ${walletModalMember.username}.`);
      } else {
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
      }
      setWalletModalMember(null);
      setAdjAmount('');
      setAdjReason('');
      setAdjActivatePackage(false);
      setAdjPlanId('');
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : (activatePackage ? 'Top-up + activation failed.' : 'Wallet adjustment failed.'));
    } finally {
      setBusyId(null);
    }
  };

  const openProfileModal = (m: AdminMemberRow) => {
    setProfileModalMember(m);
    setProfUsername(m.username);
    setProfEmail(m.email);
    setProfPhone(m.phone ?? '');
    setProfGender(m.gender ?? '');
    setProfWallet(m.bep20WalletAddress ?? '');
    setProfSponsor(m.sponsor?.referralCode ?? '');
    setProfPassword('');
    setError(null);
  };

  // Deep link from Account Control: /admin/members?edit=<memberId>
  useEffect(() => {
    const editId = new URLSearchParams(window.location.search).get('edit');
    if (!editId || members.length === 0) return;
    const target = members.find((m) => m.id === editId);
    if (!target) return;
    openProfileModal(target);
    window.history.replaceState(null, '', window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members]);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileModalMember) return;
    setBusyId(profileModalMember.id);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/admin/members/${profileModalMember.id}/profile`, {
        method: 'PATCH',
        body: JSON.stringify({
          username: profUsername.trim(),
          email: profEmail.trim(),
          phone: profPhone.trim() || null,
          gender: profGender || null,
          bep20WalletAddress: profWallet.trim() || null,
          sponsorReferralCode: profSponsor.trim() || null,
          currentPassword: profPassword || undefined,
        }),
      });
      setFeedback(`Profile updated for ${profileModalMember.username}.`);
      setProfileModalMember(null);
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profile update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleActivatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!packageModalMember) return;
    if (!packagePlanId) {
      setError('Please select a package plan to activate.');
      return;
    }
    if (!window.confirm(`Activate the selected package for ${packageModalMember.username}? No amount will be deducted from the member's existing balance. Reason: ${packageReason.trim() || '—'}`)) return;
    setBusyId(packageModalMember.id);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/admin/members/${packageModalMember.id}/activate-package`, {
        method: 'POST',
        body: JSON.stringify({
          planId: packagePlanId,
          reason: packageReason.trim(),
          idempotencyKey: packageIdempotencyKey,
        }),
      });
      setFeedback(`Package activated for ${packageModalMember.username}.`);
      setPackageModalMember(null);
      setPackagePlanId('');
      setPackageReason('');
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Package activation failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenIncomeDetail = async (m: AdminMemberRow) => {
    setDetailMember(m);
    setDetailData(null);
    setDetailSummaryRows([]);
    setDetailTxs([]);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const [detailRes, summaryRes, txRes] = await Promise.all([
        apiFetch<MemberIncomeDetail>(`/admin/members/${m.id}/income-detail`).catch(() => null),
        apiFetch<IncomeSummaryRow[]>(`/admin/income-reports/summary?userId=${encodeURIComponent(m.id)}&period=monthly`).catch(() => [] as IncomeSummaryRow[]),
        apiFetch<IncomeTxRow[]>(`/admin/income-reports/transactions?userId=${encodeURIComponent(m.id)}&take=100`).catch(() => [] as IncomeTxRow[]),
      ]);
      setDetailData(detailRes);
      setDetailSummaryRows(Array.isArray(summaryRes) ? summaryRes : []);
      setDetailTxs(Array.isArray(txRes) ? txRes : []);
      if (!detailRes) setDetailError('Member detail could not be loaded.');
    } finally {
      setDetailLoading(false);
    }
  };

  const detailTotals = detailSummaryRows.length
    ? {
        personal: sumUsdt4(detailSummaryRows.map((r) => r.personalRoiUsdt)),
        direct: sumUsdt4(detailSummaryRows.map((r) => r.directReferralUsdt)),
        generation: sumUsdt4(detailSummaryRows.map((r) => r.generationLevelUsdt)),
        excellence: sumUsdt4(detailSummaryRows.map((r) => r.excellenceAwardUsdt)),
        team: sumUsdt4(detailSummaryRows.map((r) => r.teamBusinessRewardUsdt)),
        differential: sumUsdt4(detailSummaryRows.map((r) => r.differentialIncomeUsdt)),
        sameRank: sumUsdt4(detailSummaryRows.map((r) => r.sameRankExtraUsdt)),
        champion: sumUsdt4(detailSummaryRows.map((r) => r.championPoolPayoutUsdt)),
        total: sumUsdt4(detailSummaryRows.map((r) => r.totalIncomeUsdt)),
      }
    : null;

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

  const workingCount = members.filter((m) => m.isWorking).length;

  // Income-by-stream rows for the detail panel: all-time per-type totals
  // (detail data, monthly summary as backup)
  const detailStreamRows: Array<[string, string]> = (() => {
    const order = [
      'PERSONAL_ROI',
      'DIRECT_REFERRAL',
      'GENERATION_LEVEL',
      'EXCELLENCE_AWARD',
      'TEAM_BUSINESS_REWARD',
      'DIFFERENTIAL_INCOME',
      'SAME_RANK_EXTRA_20',
      'CHAMPION_POOL_PAYOUT',
    ];
    const byType = new Map((detailData?.incomeByType ?? []).map((r) => [r.incomeType, r.totalUsdt]));
    const fallback: Record<string, string> = {
      PERSONAL_ROI: detailTotals?.personal ?? '0',
      DIRECT_REFERRAL: detailTotals?.direct ?? '0',
      GENERATION_LEVEL: detailTotals?.generation ?? '0',
      EXCELLENCE_AWARD: detailTotals?.excellence ?? '0',
      TEAM_BUSINESS_REWARD: detailTotals?.team ?? '0',
      DIFFERENTIAL_INCOME: detailTotals?.differential ?? '0',
      SAME_RANK_EXTRA_20: detailTotals?.sameRank ?? '0',
      CHAMPION_POOL_PAYOUT: detailTotals?.champion ?? '0',
    };
    return order.map((k) => [INCOME_TYPE_LABELS[k] ?? k, byType.get(k) ?? fallback[k] ?? '0'] as [string, string]);
  })();
  const detailAllIncome = detailData?.totalIncomeUsdt ?? detailTotals?.total ?? '0';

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
                Everything about a member in one place — sponsor (who referred them), packages, wallets, income breakdown and direct members. No need to sign in as the member: just open their full page.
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
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-400/35 bg-purple-950/50 text-violet-200 transition hover:bg-purple-800/50 active:scale-95 disabled:opacity-40"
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
              placeholder="Search name, Referral ID, email…"
              aria-label="Search members"
              className="min-h-11 w-full flex-1 rounded-xl border border-purple-400/30 bg-[#061733] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-violet-400"
            />
            <div className="flex gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'frozen')}
                aria-label="Filter by status"
                className="min-h-11 w-36 shrink-0 rounded-xl border border-purple-400/30 bg-[#120d26] px-3 py-2 text-xs text-white sm:w-44"
              >
                <option value="all">All Status</option>
                <option value="active">Active Only</option>
                <option value="frozen">Frozen Only</option>
              </select>
              <button
                type="submit"
                className="min-h-11 shrink-0 rounded-xl bg-gradient-to-r from-[#9333EA] to-[#A855F7] px-4 text-[11px] font-black uppercase tracking-wider text-white transition hover:brightness-110 active:scale-[0.98]"
              >
                Search
              </button>
            </div>
          </form>

          {platform && (
            <div className="wo-admin-card mt-4 rounded-2xl p-3.5 sm:p-4" aria-label="Platform totals">
              <div className="grid grid-cols-2 gap-x-2 gap-y-3 text-center sm:grid-cols-4">
                <div>
                  <div className="text-lg font-black text-white sm:text-xl"><AnimatedNumber value={platform.total} /></div>
                  <div className="mt-0.5 text-[9px] font-bold uppercase tracking-widest text-slate-400">Total Members</div>
                  <div className="text-[10px] text-slate-500">{platform.active} login active</div>
                </div>
                <div>
                  <div className="text-lg font-black text-emerald-300 sm:text-xl"><AnimatedMoney value={platform.activeInvestment} suffix="" durationMs={1100} /></div>
                  <div className="mt-0.5 text-[9px] font-bold uppercase tracking-widest text-slate-400">Active Investment</div>
                  <div className="text-[10px] text-slate-500">{platform.activePackages} active packages</div>
                </div>
                <div>
                  <div className="text-lg font-black text-white sm:text-xl"><AnimatedNumber value={workingCount} /></div>
                  <div className="mt-0.5 text-[9px] font-bold uppercase tracking-widest text-slate-400">Working Members</div>
                  <div className="text-[10px] text-slate-500">package active right now</div>
                </div>
                <div>
                  <div className="text-base font-black text-rose-300 sm:text-lg">{platform.roiBlocked} ROI · {platform.withdrawalBlocked} Withdrawal</div>
                  <div className="mt-0.5 text-[9px] font-bold uppercase tracking-widest text-slate-400">Blocked Accounts</div>
                  <div className="text-[10px] text-slate-500">login stopped: {platform.inactive}</div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-white/[0.07] pt-2.5 text-[11px] text-slate-400">
                <span>Showing <b className="text-slate-100">{members.length}</b> members below</span>
                <span>Deposits (since restart): <b className="text-slate-100">${formatUsdtDisplay(platform.totalDeposits)}</b></span>
                <span>Paid out to members: <b className="text-emerald-300">${formatUsdtDisplay(platform.paidOut)}</b></span>
              </div>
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
                      <Link
                        href={`/admin/members/${m.id}`}
                        title="Open full member page (sponsor chain, wallets, income breakdown, directs, deposits)"
                        className="min-w-0 truncate text-left text-sm font-black text-white underline decoration-violet-400/50 underline-offset-2 transition hover:text-violet-200"
                      >
                        {m.username}
                      </Link>
                      <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${m.isActive ? 'border border-emerald-400/50 bg-emerald-500/15 text-emerald-200' : 'border border-rose-400/50 bg-rose-500/15 text-rose-200'}`}>
                        {m.isActive ? 'Active' : 'Frozen'}
                      </span>
                      {m.isWorking && <span className="rounded-full border border-purple-400/40 bg-purple-500/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#e9d5ff]">Working</span>}
                      {m.isWithdrawalFrozen && <span className="rounded-full border border-rose-400/50 bg-rose-500/15 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-rose-200">Withdrawal Blocked</span>}
                      {m.isRoiBlocked && <span className="rounded-full border border-rose-400/50 bg-rose-500/15 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-rose-200">ROI Blocked</span>}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-300">
                      <span className="font-mono font-bold text-[#C084FC]">{m.referralCode}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyId(m)}
                        aria-label={`Copy member ID ${m.referralCode}`}
                        className="mx-1 rounded-md border border-purple-400/35 bg-purple-950/50 px-1.5 py-0.5 text-[9px] font-bold text-violet-200 transition hover:bg-purple-800/50 active:scale-95"
                      >
                        Copy
                      </button>
                      <span>· Sponsor: </span>
                      {m.sponsor ? (
                        <>
                          <span className="font-bold text-slate-200">{m.sponsor.username}</span>{' '}
                          <span className="font-mono text-slate-400">({m.sponsor.referralCode})</span>
                        </>
                      ) : (
                        <span className="text-slate-500">None</span>
                      )}
                    </div>
                    <div className="mt-1 grid grid-cols-3 gap-1.5 text-center">
                      <div className="rounded-lg bg-black/40 px-1 py-1.5">
                        <div className="truncate text-[11px] font-black text-white">${formatUsdtDisplay(m.activePackageUsdt)}</div>
                        <div className="text-[8px] font-bold uppercase tracking-wider text-slate-500">Package</div>
                      </div>
                      <div className="rounded-lg bg-black/40 px-1 py-1.5">
                        <div className="truncate text-[11px] font-black text-white">${formatUsdtDisplay(m.mainUsdtBalance)}</div>
                        <div className="text-[8px] font-bold uppercase tracking-wider text-slate-500">Main Wallet</div>
                      </div>
                      <div className="rounded-lg bg-black/40 px-1 py-1.5">
                        <div className="truncate text-[11px] font-black text-amber-200">${formatUsdtDisplay(m.totalIncomeUsdt ?? '0')}</div>
                        <div className="text-[8px] font-bold uppercase tracking-wider text-slate-500">Total Income</div>
                      </div>
                    </div>
                    <div className="mt-1 truncate text-[11px] text-slate-300">
                      <span>Earning ${formatUsdtDisplay(m.earningTotalUsdt ?? '0')} · Directs {m.activeDirectCount} · Rank {m.differentialRankId ?? 0} · Invested ${formatUsdtDisplay(m.combinedInvestmentUsdt)}</span>
                    </div>
                    <div className="mt-0.5 truncate text-[10px] text-slate-500">
                      {m.email}
                      {m.phone ? ` · ${m.phone}` : ''}
                      {` · Dep +$${formatUsdtDisplay(m.totalDeposited)} · Wd −$${formatUsdtDisplay(m.totalWithdrawn)} · Joined ${new Date(m.createdAt).toLocaleDateString()}`}
                    </div>
                  </div>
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
                      setAdjActivatePackage(false);
                      setAdjPlanId('');
                      setAdjIdempotencyKey(`admin-topup-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
                    }}
                    className="min-h-11 rounded-xl border border-violet-400/40 bg-violet-500/12 px-3 text-xs font-black uppercase tracking-wider text-violet-100 transition hover:bg-violet-500/20 active:scale-[0.98] disabled:opacity-40"
                  >
                    Top-up / Adjust Wallet
                  </button>
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => {
                      setPackageModalMember(m);
                      setPackagePlanId('');
                      setPackageReason('');
                      setPackageIdempotencyKey(`admin-activate-pkg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
                    }}
                    className="min-h-11 rounded-xl border border-emerald-400/40 bg-emerald-500/12 px-3 text-xs font-black uppercase tracking-wider text-emerald-100 transition hover:bg-emerald-500/20 active:scale-[0.98] disabled:opacity-40"
                  >
                    Activate Package
                  </button>
                  <Link
                    href={`/admin/members/${m.id}`}
                    className="flex min-h-11 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/12 px-3 text-xs font-black uppercase tracking-wider text-amber-100 transition hover:bg-amber-500/20 active:scale-[0.98]"
                  >
                    Full Member Page
                  </Link>
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => {
                      setPwModalMember(m);
                      setNewPassword('');
                    }}
                    className="min-h-11 rounded-xl border border-violet-400/40 bg-violet-500/10 px-3 text-xs font-black uppercase tracking-wider text-violet-100 transition hover:bg-violet-500/20 active:scale-[0.98] disabled:opacity-40"
                  >
                    Reset Password
                  </button>
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => openProfileModal(m)}
                    className="min-h-11 rounded-xl border border-sky-400/40 bg-sky-500/10 px-3 text-xs font-black uppercase tracking-wider text-sky-100 transition hover:bg-sky-500/20 active:scale-[0.98] disabled:opacity-40"
                  >
                    Edit Profile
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
            className="w-full max-w-md rounded-2xl border border-violet-400/40 bg-[#140e29] p-5 shadow-2xl"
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
                  onChange={(e) => {
                    const v = e.target.value as 'CREDIT' | 'DEBIT';
                    setAdjDirection(v);
                    if (v === 'DEBIT') setAdjActivatePackage(false);
                  }}
                  className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 text-white"
                >
                  <option value="CREDIT">+ Add money</option>
                  <option value="DEBIT">- Remove money</option>
                </select>
              </div>
              {adjDirection === 'CREDIT' && (
                <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3">
                  <label className="flex items-center gap-2 text-slate-200">
                    <input
                      type="checkbox"
                      checked={adjActivatePackage}
                      onChange={(e) => setAdjActivatePackage(e.target.checked)}
                    />
                    Also activate a package after top-up (member becomes working/invested)
                  </label>
                  {adjActivatePackage && (
                    <select
                      value={adjPlanId}
                      onChange={(e) => {
                        setAdjPlanId(e.target.value);
                        const plan = plans.find((pl) => pl.id === e.target.value);
                        if (plan) setAdjAmount(String(plan.amountUsdt));
                      }}
                      className="mt-2 w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 text-white"
                    >
                      <option value="">Select package plan</option>
                      {plans.map((plan) => (
                        <option key={plan.id} value={plan.id}>
                          {plan.name ?? 'Plan'} — ${String(plan.amountUsdt)} USDT
                        </option>
                      ))}
                    </select>
                  )}
                  <p className="mt-1 text-[10px] text-slate-400">
                    Amount must be at least the plan amount. Leave this unchecked for a plain top-up only.
                  </p>
                </div>
              )}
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
                <label className="mb-1 block text-slate-300">Reason (record ho jayega)</label>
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
                className="rounded-xl bg-gradient-to-r from-violet-600 to-violet-600 px-4 py-2 text-xs font-bold text-white"
              >
                Confirm {adjDirection}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Profile Modal */}
      {profileModalMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-4 backdrop-blur-sm">
          <form
            onSubmit={handleProfileSave}
            className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-sky-400/40 bg-[#140e29] p-5 shadow-2xl"
          >
            <h2 className="text-sm font-extrabold text-white">
              Edit Profile — {profileModalMember.username}
            </h2>
            <p className="mt-1 text-[11px] text-slate-400">
              Referral ID {profileModalMember.referralCode} cannot be changed. Sponsor field takes the sponsor's Referral ID — leave it empty to remove the sponsor.
            </p>
            <div className="mt-3 space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-slate-300">Username</label>
                <input type="text" required value={profUsername} onChange={(e) => setProfUsername(e.target.value)} className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 text-white" />
              </div>
              <div>
                <label className="mb-1 block text-slate-300">Email</label>
                <input type="email" required value={profEmail} onChange={(e) => setProfEmail(e.target.value)} className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 text-white" />
              </div>
              <div>
                <label className="mb-1 block text-slate-300">Mobile (optional)</label>
                <input type="text" value={profPhone} onChange={(e) => setProfPhone(e.target.value)} placeholder="Leave empty to remove" className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 text-white" />
              </div>
              <div>
                <label className="mb-1 block text-slate-300">Gender</label>
                <select value={profGender} onChange={(e) => setProfGender(e.target.value)} className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 text-white">
                  <option value="">Not set</option>
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-slate-300">Wallet Address</label>
                <input type="text" value={profWallet} onChange={(e) => setProfWallet(e.target.value)} placeholder="0x… (empty = unlink wallet)" className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 font-mono text-white" />
              </div>
              <div>
                <label className="mb-1 block text-slate-300">Sponsor Referral ID</label>
                <input type="text" value={profSponsor} onChange={(e) => setProfSponsor(e.target.value)} placeholder="e.g. RXDDCA08D9 (empty = no sponsor)" className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 font-mono text-white" />
              </div>
              <div>
                <label className="mb-1 block text-slate-300">Your Admin Password</label>
                <input type="password" value={profPassword} onChange={(e) => setProfPassword(e.target.value)} placeholder="Required only if wallet or sponsor changes" className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 text-white" />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setProfileModalMember(null)} className="rounded-xl border border-purple-400/30 px-3 py-2 text-xs text-slate-300">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === profileModalMember.id}
                className="rounded-xl bg-gradient-to-r from-sky-600 to-sky-500 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {busyId === profileModalMember.id ? 'Saving…' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Activate Package Modal */}
      {packageModalMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm">
          <form
            onSubmit={handleActivatePackage}
            className="w-full max-w-md rounded-2xl border border-emerald-400/40 bg-[#140e29] p-5 shadow-2xl"
          >
            <h2 className="text-sm font-extrabold text-white">
              Activate Package — {packageModalMember.username}
            </h2>
            <p className="mt-1 text-[11px] text-slate-300">
              No amount will be deducted from the member's existing balance. The plan amount is funded by the company and spent on activation. The account must be active.
            </p>
            <div className="mt-3 space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-slate-300">Package Plan</label>
                <select
                  value={packagePlanId}
                  onChange={(e) => setPackagePlanId(e.target.value)}
                  required
                  className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 text-white"
                >
                  <option value="">Select package plan</option>
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name ?? 'Plan'} — ${String(plan.amountUsdt)} USDT
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-slate-300">Reason (record ho jayega)</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={packageReason}
                  onChange={(e) => setPackageReason(e.target.value)}
                  placeholder="e.g. Manual activation on member request"
                  className="w-full rounded-xl border border-purple-400/30 bg-[#0d0820] px-3 py-2 text-white"
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPackageModalMember(null)}
                className="rounded-xl border border-purple-400/30 px-3 py-2 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === packageModalMember.id}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
              >
                Activate Package
              </button>
            </div>
          </form>
        </div>
      )}


      {/* Member Income & Directs Detail Modal */}
      {detailMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm"
          onClick={(e) => { if (e.target === e.currentTarget) setDetailMember(null); }}
        >
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-purple-400/40 bg-[#140e29] p-5 shadow-2xl" role="dialog" aria-modal="true" aria-label="Member income and directs detail">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-base font-extrabold text-white">
                  {detailMember.username} — Full Member Detail
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Member ID: <span className="font-mono font-bold text-[#C084FC]">{detailMember.referralCode}</span>
                  {' '}· Joined {new Date(detailMember.createdAt).toLocaleDateString()}
                  {' '}· Sponsor:{' '}
                  {detailMember.sponsor ? (
                    <>
                      <span className="font-bold text-slate-200">{detailMember.sponsor.username}</span>{' '}
                      <span className="font-mono text-slate-400">({detailMember.sponsor.referralCode})</span>
                    </>
                  ) : (
                    'None (top level)'
                  )}
                </p>
              </div>
              <button type="button" aria-label="Close" onClick={() => setDetailMember(null)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/5 text-base font-black text-white transition hover:bg-white/15 active:scale-95">
                ×
              </button>
            </div>

            {detailLoading && <p className="mt-6 text-center text-xs text-slate-300">Loading detail…</p>}
            {detailError && !detailLoading && (
              <p className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{detailError}</p>
            )}

            {!detailLoading && detailData && (
              <div className="mt-4 space-y-5">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-black/40 px-2 py-2.5">
                    <div className="text-sm font-black text-white">{detailData.directs.length}</div>
                    <div className="text-[9px] font-bold uppercase tracking-widest text-slate-500">Directs</div>
                  </div>
                  <div className="rounded-xl bg-black/40 px-2 py-2.5">
                    <div className="truncate text-sm font-black text-amber-200">${formatUsdtDisplay(detailStreamRows[0]?.[1] ?? '0')}</div>
                    <div className="text-[9px] font-bold uppercase tracking-widest text-slate-500">Total ROI (Own)</div>
                  </div>
                  <div className="rounded-xl bg-black/40 px-2 py-2.5">
                    <div className="truncate text-sm font-black text-emerald-300">${formatUsdtDisplay(detailAllIncome)}</div>
                    <div className="text-[9px] font-bold uppercase tracking-widest text-slate-500">All Income (All Time)</div>
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-300">Profile & Referral — Who Referred Them</h3>
                  <div className="mt-2 grid grid-cols-1 gap-1.5 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-[11px] text-slate-300 sm:grid-cols-2">
                    <span><span className="text-slate-500">Name / ID:</span> <b className="text-white">{detailMember.username}</b> <span className="font-mono text-[#C084FC]">({detailMember.referralCode})</span></span>
                    <span><span className="text-slate-500">Email:</span> {detailData.profile?.email ?? detailMember.email}</span>
                    <span><span className="text-slate-500">Phone:</span> {detailData.profile?.phone ?? detailMember.phone ?? '—'}</span>
                    <span><span className="text-slate-500">Rank:</span> <b className="text-white">Rank {detailData.profile?.differentialRankId ?? detailMember.differentialRankId ?? 0}</b></span>
                    <span className="break-all sm:col-span-2"><span className="text-slate-500">Wallet:</span> <span className="font-mono text-slate-200">{detailData.profile?.bep20WalletAddress ?? detailMember.bep20WalletAddress ?? '—'}</span></span>
                    <span><span className="text-slate-500">Sponsor (referrer):</span> {detailData.profile?.sponsor ? <><b className="text-white">{detailData.profile.sponsor.username}</b> <span className="font-mono text-slate-400">({detailData.profile.sponsor.referralCode})</span></> : detailMember.sponsor ? <><b className="text-white">{detailMember.sponsor.username}</b> <span className="font-mono text-slate-400">({detailMember.sponsor.referralCode})</span></> : 'None'}</span>
                    <span><span className="text-slate-500">Status:</span> {detailMember.isActive ? 'Active' : 'Frozen'}{detailMember.isWorking ? ' · Working' : ''}{detailData.profile?.isRoiBlocked ?? detailMember.isRoiBlocked ? ' · ROI BLOCKED' : ''}{detailData.profile?.isWithdrawalFrozen ?? detailMember.isWithdrawalFrozen ? ' · WITHDRAWAL BLOCKED' : ''}</span>
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-300">Money — Wallets, Deposit, Withdrawal</h3>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {([
                      ['Main Wallet', detailData.wallets?.mainUsdtBalance ?? detailMember.mainUsdtBalance],
                      ['Earning Wallets Total', detailData.wallets ? sumUsdt4([detailData.wallets.personalRoiWallet, detailData.wallets.directLevelWallet, detailData.wallets.differentialWallet, detailData.wallets.sameRankExtraWallet, detailData.wallets.rewardPoolWallet]) : (detailMember.earningTotalUsdt ?? '0')],
                      ['Active Package', detailMember.activePackageUsdt],
                      ['Total Invested', detailData.profile?.combinedInvestmentUsdt ?? detailMember.combinedInvestmentUsdt],
                      [`Deposited (total)`, detailData.wallets?.totalDeposited ?? detailMember.totalDeposited],
                      [`Withdrawn (total)`, detailData.wallets?.totalWithdrawn ?? detailMember.totalWithdrawn],
                    ] as Array<[string, string]>).map(([label, amount]) => (
                      <div key={label} className="rounded-xl bg-black/40 px-3 py-2.5">
                        <div className="text-[9px] font-bold uppercase tracking-widest text-slate-500">{label}</div>
                        <div className="mt-0.5 text-xs font-black text-white">${formatUsdtDisplay(amount)} USDT</div>
                      </div>
                    ))}
                  </div>
                  {detailData.wallets && (
                    <p className="mt-1.5 text-[10px] text-slate-500">
                      Earning buckets — ROI: ${formatUsdtDisplay(detailData.wallets.personalRoiWallet)} · Direct/Level: ${formatUsdtDisplay(detailData.wallets.directLevelWallet)} · Differential: ${formatUsdtDisplay(detailData.wallets.differentialWallet)} · Same Rank: ${formatUsdtDisplay(detailData.wallets.sameRankExtraWallet)} · Rewards: ${formatUsdtDisplay(detailData.wallets.rewardPoolWallet)}
                    </p>
                  )}
                </div>

                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-300">Income Breakdown — How Much From Each Stream (All Time)</h3>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {detailStreamRows.map(([label, amount]) => (
                      <div key={label} className="rounded-xl bg-black/40 px-3 py-2.5">
                        <div className="text-[9px] font-bold uppercase tracking-widest text-slate-500">{label}</div>
                        <div className="mt-0.5 text-xs font-black text-white">${formatUsdtDisplay(amount)} USDT</div>
                      </div>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    Total Income (lifetime): <b className="text-emerald-300">${formatUsdtDisplay(detailAllIncome)}</b>
                  </p>
                </div>

                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-300">Direct Members ({detailData.directs.length})</h3>
                  {detailData.directs.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-400">No direct members yet.</p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {detailData.directs.map((d) => (
                        <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs">
                          <div className="min-w-0">
                            <span className="font-bold text-white">{d.username}</span>
                            <span className="ml-2 font-mono text-[#C084FC]">{d.referralCode}</span>
                            {d.isWorking && <span className="ml-2 rounded-full border border-purple-400/40 bg-purple-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#e9d5ff]">Working</span>}
                            {!d.isActive && <span className="ml-2 rounded-full border border-rose-400/50 bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-200">Frozen</span>}
                            <div className="mt-0.5 text-[10px] text-slate-400">Joined {new Date(d.createdAt).toLocaleDateString()}</div>
                          </div>
                          <div className="text-right">
                            <div className="font-bold text-white">Pkg ${formatUsdtDisplay(d.activePackageUsdt)} · Invested ${formatUsdtDisplay(d.combinedInvestmentUsdt)}</div>
                            <div className="text-[10px] text-slate-400">Main ${formatUsdtDisplay(d.mainUsdtBalance)}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-300">Packages and ROI Earned</h3>
                  {detailData.packages.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-400">No packages yet.</p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {detailData.packages.map((pkg) => (
                        <div key={pkg.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs">
                          <div>
                            <span className="font-bold text-white">{pkg.planName ?? 'Package'}</span>
                            <span className="ml-2 text-slate-300">${formatUsdtDisplay(pkg.amountUsdt)} USDT</span>
                            <span className="ml-2 rounded-full border border-white/15 bg-white/5 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-300">{pkg.status}</span>
                          </div>
                          <div className="text-right">
                            <div>ROI Earned <span className="font-bold text-amber-200">${formatUsdtDisplay(pkg.roiEarnedUsdt)}</span></div>
                            <div className="text-[10px] text-slate-400">Total Earned ${formatUsdtDisplay(pkg.totalEarnedUsdt)} · {new Date(pkg.activatedAt).toLocaleDateString()}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-300">Recent Income — Which Member It Came From</h3>
                  {detailTxs.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-400">No income transactions found.</p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {detailTxs.map((tx) => (
                        <div key={tx.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs">
                          <div>
                            <div className="font-bold text-white">{INCOME_TYPE_LABELS[tx.incomeType] ?? tx.incomeType}{tx.levelNumber ? ` · Level ${tx.levelNumber}` : ''}</div>
                            <div className="mt-0.5 text-[10px] text-slate-400">
                              {tx.incomeType === 'PERSONAL_ROI'
                                ? 'ROI from own package'
                                : tx.downlineUsername
                                  ? `From direct: ${tx.downlineUsername} (${tx.downlineReferralCode ?? ''})`
                                  : '—'}
                              {' '}· {new Date(tx.transactionDate).toLocaleString()}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-bold text-emerald-300">+${formatUsdtDisplay(tx.incomeAmount)}</div>
                            <div className="text-[10px] text-slate-500">{incomeStatusLabel(tx.entryStatus)}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {pwModalMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm">
          <form
            onSubmit={handleResetPassword}
            className="w-full max-w-md rounded-2xl border border-violet-400/40 bg-[#140e29] p-5 shadow-2xl"
          >
            <h2 className="text-sm font-extrabold text-white">
              Reset Password — {pwModalMember.username}
            </h2>
            <p className="mt-1 text-[11px] text-slate-300">
              Minimum 8 characters. This change will be recorded.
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
                className="rounded-xl bg-violet-500 px-4 py-2 text-xs font-bold text-slate-950"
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
