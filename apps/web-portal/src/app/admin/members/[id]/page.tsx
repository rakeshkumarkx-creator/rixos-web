'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import PortalShell from '@/components/PortalShell';
import { apiFetch, clearCachedSessionUser, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';
import { incomeStatusLabel, txStatusLabel } from '@/lib/simple-labels';

interface MemberDetail {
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
  sponsorChain?: Array<{ id: string; username: string; referralCode: string }>;
  directCount?: number;
  teamCount?: number;
  deposits?: Array<{ id: string; amountUsdt: string; status: string; txHash: string; createdAt: string }>;
  withdrawals?: Array<{ id: string; grossAmount: string; netUserAmount: string; status: string; txHash: string | null; createdAt: string }>;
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
    nextSpinAt?: string | null;
  }>;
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

const STREAM_ORDER = [
  'PERSONAL_ROI',
  'DIRECT_REFERRAL',
  'GENERATION_LEVEL',
  'EXCELLENCE_AWARD',
  'TEAM_BUSINESS_REWARD',
  'DIFFERENTIAL_INCOME',
  'SAME_RANK_EXTRA_20',
  'CHAMPION_POOL_PAYOUT',
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rixos-glass rounded-2xl p-4">
      <h2 className="text-sm font-bold text-white">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Tile({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl bg-[#120d24]/90 p-3">
      <div className="text-[10px] text-slate-400">{label}</div>
      <div className={`mt-0.5 truncate text-sm font-extrabold ${accent ? 'text-emerald-300' : 'text-white'}`}>{value}</div>
    </div>
  );
}

export default function AdminMemberFullPage() {
  const params = useParams<{ id: string }>();
  const id = String(params?.id ?? '');
  const [detail, setDetail] = useState<MemberDetail | null>(null);
  const [txs, setTxs] = useState<IncomeTxRow[]>([]);
  const [monthlyRows, setMonthlyRows] = useState<Array<{ personalRoiUsdt: string; totalIncomeUsdt: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      apiFetch<MemberDetail>(`/admin/members/${id}/income-detail`).catch(() => null),
      apiFetch<IncomeTxRow[]>(`/admin/income-reports/transactions?userId=${encodeURIComponent(id)}`).catch(() => [] as IncomeTxRow[]),
      apiFetch<Array<{ personalRoiUsdt: string; totalIncomeUsdt: string }>>(`/admin/income-reports/summary?userId=${encodeURIComponent(id)}&period=monthly`).catch(() => [] as Array<{ personalRoiUsdt: string; totalIncomeUsdt: string }>),
    ])
      .then(([d, t, m]) => {
        if (cancelled) return;
        if (!d) setError('Member detail could not be loaded.');
        setDetail(d);
        setTxs(Array.isArray(t) ? t : []);
        setMonthlyRows(Array.isArray(m) ? m : []);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id]);

  const handleViewAs = async (dest = '/portal/dashboard') => {
    if (!detail || busy) return;
    if (!window.confirm(`Sign in as member: ${detail.username} (${detail.referralCode})? all actions will be recorded.`)) return;
    setBusy(true);
    try {
      await apiFetch(`/admin/members/${detail.memberId}/view-as`, { method: 'POST' });
      clearCachedSessionUser();
      window.location.href = dest;
    } catch {
      setError('Could not start member sign-in.');
      setBusy(false);
    }
  };

  const p = detail?.profile ?? null;
  const w = detail?.wallets ?? null;
  const byType = new Map((detail?.incomeByType ?? []).map((r) => [r.incomeType, r.totalUsdt]));
  const activePackageTotal = sumUsdt4((detail?.packages ?? []).filter((x) => x.status === 'ACTIVE').map((x) => x.amountUsdt));
  const earningTotal = w
    ? sumUsdt4([w.personalRoiWallet, w.directLevelWallet, w.differentialWallet, w.sameRankExtraWallet, w.rewardPoolWallet])
    : '0';
  const roiLifetime = byType.get('PERSONAL_ROI') ?? '0';
  const incomeThisMonth = sumUsdt4(monthlyRows.map((r) => r.totalIncomeUsdt));
  const roiThisMonth = sumUsdt4(monthlyRows.map((r) => r.personalRoiUsdt));

  return (
    <PortalShell requireAdmin>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link href="/admin/members" className="rounded-full border border-purple-400/40 bg-purple-500/15 px-3 py-1.5 font-bold text-purple-100 transition hover:bg-purple-500/25">&larr; All Members</Link>
          <Link href="/admin/income" className="rounded-full border border-purple-400/40 bg-purple-500/15 px-3 py-1.5 font-bold text-purple-100 transition hover:bg-purple-500/25">Income Monitoring</Link>
          <Link href="/admin/account-control" className="rounded-full border border-purple-400/40 bg-purple-500/15 px-3 py-1.5 font-bold text-purple-100 transition hover:bg-purple-500/25">Block Control</Link>
        </div>

        {loading ? (
          <p className="py-10 text-center text-xs text-slate-300">Loading full member detail…</p>
        ) : error || !detail ? (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">{error ?? 'Member not found.'}</div>
        ) : (
          <>
            <section className="rixos-glass rounded-2xl p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="truncate text-lg font-extrabold text-white sm:text-xl">{detail.username}</h1>
                  <p className="mt-0.5 text-xs text-slate-400">
                    <span className="font-mono font-bold text-[#C084FC]">{detail.referralCode}</span>
                    {p?.createdAt ? ` · Joined ${new Date(p.createdAt).toLocaleDateString()}` : ''}
                    {p?.email ? ` · ${p.email}` : ''}
                    {p?.phone ? ` · ${p.phone}` : ''}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${p?.isActive ? 'border border-emerald-400/50 bg-emerald-500/15 text-emerald-200' : 'border border-rose-400/50 bg-rose-500/15 text-rose-200'}`}>
                      {p?.isActive ? 'Active' : 'Frozen'}
                    </span>
                    {p?.isWorking && <span className="rounded-full border border-purple-400/40 bg-purple-500/15 px-2 py-0.5 text-[9px] font-bold uppercase text-[#e9d5ff]">Working</span>}
                    {p?.isWithdrawalFrozen && <span className="rounded-full border border-rose-400/50 bg-rose-500/15 px-2 py-0.5 text-[9px] font-black uppercase text-rose-200">Withdrawal Blocked</span>}
                    {p?.isRoiBlocked && <span className="rounded-full border border-rose-400/50 bg-rose-500/15 px-2 py-0.5 text-[9px] font-black uppercase text-rose-200">ROI Blocked</span>}
                    <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[9px] font-black uppercase text-amber-200">Rank {p?.differentialRankId ?? 0}</span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => void handleViewAs()} className="rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 px-3.5 py-2 text-[11px] font-black uppercase tracking-wider text-white transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40">
                    {busy ? 'Starting…' : 'Login as Member'}
                  </button>
                  <Link href={`/admin/members?edit=${detail.memberId}`} className="rounded-xl border border-sky-400/40 bg-sky-500/10 px-3.5 py-2 text-[11px] font-black uppercase tracking-wider text-sky-100 transition hover:bg-sky-500/20 active:scale-[0.98]">
                    Edit Profile
                  </Link>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-4">
                <Tile label="Total Income (lifetime)" value={`$${formatUsdtDisplay(detail.totalIncomeUsdt ?? '0')}`} accent />
                <Tile label="ROI Earned (all time)" value={`$${formatUsdtDisplay(roiLifetime)}`} />
                <Tile label="Income This Month" value={`$${formatUsdtDisplay(incomeThisMonth)}`} />
                <Tile label="ROI This Month" value={`$${formatUsdtDisplay(roiThisMonth)}`} />
                <Tile label="Active Package" value={`$${formatUsdtDisplay(activePackageTotal)}`} />
                <Tile label="Main Wallet" value={`$${formatUsdtDisplay(w?.mainUsdtBalance ?? '0')}`} />
                <Tile label="Earning Wallets Total" value={`$${formatUsdtDisplay(earningTotal)}`} />
                <Tile label="Total Invested" value={`$${formatUsdtDisplay(p?.combinedInvestmentUsdt ?? '0')}`} />
                <Tile label="Direct Members" value={String(detail.directCount ?? detail.directs.length)} />
                <Tile label="Full Team (all levels)" value={String(detail.teamCount ?? detail.directs.length)} />
                <Tile label="Deposited Total" value={`$${formatUsdtDisplay(w?.totalDeposited ?? '0')}`} />
                <Tile label="Withdrawn Total" value={`$${formatUsdtDisplay(w?.totalWithdrawn ?? '0')}`} />
                <Tile label="Wallet Address" value={p?.bep20WalletAddress ? `${p.bep20WalletAddress.slice(0, 8)}…${p.bep20WalletAddress.slice(-6)}` : '—'} />
              </div>
            </section>

            <Section title="Profile & Referral — Who Referred This Member (Sponsor Chain)">
              {!detail.sponsorChain?.length && !p?.sponsor ? (
                <p className="text-xs text-slate-400">No sponsor — this is a top-level account.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="rounded-xl border border-violet-400/50 bg-violet-500/20 px-3 py-2 font-bold text-white">
                    {detail.username} <span className="font-mono text-[10px] text-[#C084FC]">({detail.referralCode})</span>
                  </span>
                  {(detail.sponsorChain?.length ? detail.sponsorChain : p?.sponsor ? [p.sponsor] : []).map((s) => (
                    <React.Fragment key={s.id}>
                      <span className="text-slate-500">&larr; refer by</span>
                      <Link href={`/admin/members/${s.id}`} className="rounded-xl border border-white/15 bg-black/40 px-3 py-2 font-bold text-slate-100 transition hover:border-violet-400/50 hover:text-white">
                        {s.username} <span className="font-mono text-[10px] text-[#C084FC]">({s.referralCode})</span>
                      </Link>
                    </React.Fragment>
                  ))}
                </div>
              )}
              <div className="mt-3 grid grid-cols-1 gap-1.5 text-[11px] text-slate-300 sm:grid-cols-2">
                <span><span className="text-slate-500">Email:</span> {p?.email ?? '—'}</span>
                <span><span className="text-slate-500">Phone:</span> {p?.phone ?? '—'}</span>
                <span><span className="text-slate-500">Gender:</span> {p?.gender ?? '—'}</span>
                <span className="break-all"><span className="text-slate-500">Wallet Address:</span> <span className="font-mono text-slate-200">{p?.bep20WalletAddress ?? '—'}</span></span>
              </div>
            </Section>

            <Section title="Money — Har Wallet Bucket">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                <Tile label="Main Wallet" value={`$${formatUsdtDisplay(w?.mainUsdtBalance ?? '0')}`} />
                <Tile label="Personal ROI Wallet" value={`$${formatUsdtDisplay(w?.personalRoiWallet ?? '0')}`} />
                <Tile label="Direct / Level Wallet" value={`$${formatUsdtDisplay(w?.directLevelWallet ?? '0')}`} />
                <Tile label="Differential Wallet" value={`$${formatUsdtDisplay(w?.differentialWallet ?? '0')}`} />
                <Tile label="Same Rank Extra Wallet" value={`$${formatUsdtDisplay(w?.sameRankExtraWallet ?? '0')}`} />
                <Tile label="Reward Pool Wallet" value={`$${formatUsdtDisplay(w?.rewardPoolWallet ?? '0')}`} />
                <Tile label="Total Deposited" value={`$${formatUsdtDisplay(w?.totalDeposited ?? '0')}`} />
                <Tile label="Total Withdrawn" value={`$${formatUsdtDisplay(w?.totalWithdrawn ?? '0')}`} />
              </div>
            </Section>

            <Section title="Income Breakdown — How Much From Each Stream (All Time)">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {STREAM_ORDER.map((k) => (
                  <Tile key={k} label={INCOME_TYPE_LABELS[k]} value={`$${formatUsdtDisplay(byType.get(k) ?? '0')}`} />
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-400">
                Total Income (lifetime): <b className="text-emerald-300">${formatUsdtDisplay(detail.totalIncomeUsdt ?? '0')} USDT</b>
              </p>
            </Section>

            <Section title={`Packages (${detail.packages.length}) — How Much Invested, How Much ROI Earned`}>
              {detail.packages.length === 0 ? (
                <p className="text-xs text-slate-400">No packages yet.</p>
              ) : (
                <div className="space-y-2">
                  {detail.packages.map((pkg) => (
                    <div key={pkg.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs">
                      <div>
                        <span className="font-bold text-white">{pkg.planName ?? 'Package'}</span>
                        <span className="ml-2 text-slate-300">${formatUsdtDisplay(pkg.amountUsdt)} USDT</span>
                        <span className="ml-2 rounded-full border border-white/15 bg-white/5 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-300">{pkg.status}</span>
                      </div>
                      <div className="text-right">
                        <div>ROI Earned <span className="font-bold text-amber-200">${formatUsdtDisplay(pkg.roiEarnedUsdt)}</span></div>
                        <div className="text-[10px] text-slate-400">
                          Total Earned ${formatUsdtDisplay(pkg.totalEarnedUsdt)} · Invested {new Date(pkg.activatedAt).toLocaleDateString()}
                          {pkg.status === 'ACTIVE' && pkg.nextSpinAt ? ` · Next ROI ${new Date(pkg.nextSpinAt).toLocaleString()}` : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Section>

            <Section title={`Direct Members (${detail.directCount ?? detail.directs.length}) — Tap to Open Their Full Page`}>
              {detail.directs.length === 0 ? (
                <p className="text-xs text-slate-400">No direct members yet.</p>
              ) : (
                <div className="space-y-2">
                  {detail.directs.map((d) => (
                    <Link key={d.id} href={`/admin/members/${d.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs transition hover:border-violet-400/50">
                      <span className="min-w-0">
                        <span className="font-bold text-white">{d.username}</span>
                        <span className="ml-2 font-mono text-[#C084FC]">{d.referralCode}</span>
                        {d.isWorking && <span className="ml-2 rounded-full border border-purple-400/40 bg-purple-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#e9d5ff]">Working</span>}
                        {!d.isActive && <span className="ml-2 rounded-full border border-rose-400/50 bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-200">Frozen</span>}
                        <span className="mt-0.5 block text-[10px] text-slate-400">Joined {new Date(d.createdAt).toLocaleDateString()} · {d.email}</span>
                      </span>
                      <span className="text-right">
                        <span className="block font-bold text-white">Pkg ${formatUsdtDisplay(d.activePackageUsdt)} · Invested ${formatUsdtDisplay(d.combinedInvestmentUsdt)}</span>
                        <span className="block text-[10px] text-slate-400">Main ${formatUsdtDisplay(d.mainUsdtBalance)} &rsaquo;</span>
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </Section>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Section title={`Recent Deposits (${detail.deposits?.length ?? 0})`}>
                {!detail.deposits?.length ? (
                  <p className="text-xs text-slate-400">No deposits found.</p>
                ) : (
                  <div className="space-y-1.5">
                    {detail.deposits.map((d) => (
                      <div key={d.id} className="flex items-center justify-between gap-2 rounded-lg bg-black/30 px-3 py-2 text-[11px]">
                        <span className="text-slate-300">{new Date(d.createdAt).toLocaleString()} <span className="text-slate-500">· {txStatusLabel(d.status)}</span></span>
                        <span className="font-black text-emerald-300">+${formatUsdtDisplay(d.amountUsdt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Section>
              <Section title={`Recent Withdrawals (${detail.withdrawals?.length ?? 0})`}>
                {!detail.withdrawals?.length ? (
                  <p className="text-xs text-slate-400">No withdrawals found.</p>
                ) : (
                  <div className="space-y-1.5">
                    {detail.withdrawals.map((wd) => (
                      <div key={wd.id} className="flex items-center justify-between gap-2 rounded-lg bg-black/30 px-3 py-2 text-[11px]">
                        <span className="text-slate-300">{new Date(wd.createdAt).toLocaleString()} <span className="text-slate-500">· {txStatusLabel(wd.status)}</span></span>
                        <span className="font-black text-rose-300">-${formatUsdtDisplay(wd.grossAmount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Section>
            </div>

            <Section title="Recent Income — Where It Came From (source of every credit)">
              {txs.length === 0 ? (
                <p className="text-xs text-slate-400">No income transactions found.</p>
              ) : (
                <div className="space-y-1.5">
                  {txs.map((tx) => (
                    <div key={tx.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-black/30 px-3 py-2 text-[11px]">
                      <span>
                        <span className="font-bold text-white">{INCOME_TYPE_LABELS[tx.incomeType] ?? tx.incomeType}{tx.levelNumber ? ` · Level ${tx.levelNumber}` : ''}</span>
                        <span className="block text-[10px] text-slate-400">
                          {tx.incomeType === 'PERSONAL_ROI' ? 'ROI from own package' : tx.downlineUsername ? `From: ${tx.downlineUsername} (${tx.downlineReferralCode ?? ''})` : '—'}
                          {' '}· {new Date(tx.transactionDate).toLocaleString()}
                        </span>
                      </span>
                      <span className="text-right">
                        <span className={`font-black ${tx.entryStatus === 'BLOCKED' ? 'text-rose-300' : 'text-emerald-300'}`}>+${formatUsdtDisplay(tx.incomeAmount)}</span>
                        <span className="block text-[9px] uppercase text-slate-500">{incomeStatusLabel(tx.entryStatus)}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Section>
          </>
        )}
      </div>
    </PortalShell>
  );
}
