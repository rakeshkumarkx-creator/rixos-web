'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';

interface PackagePlanItem {
  id: string;
  name: string;
  amountUsdt: string;
  isActive: boolean;
}

interface MemberPackageItem {
  id: string;
  planId: string;
  amountUsdt: string;
  status: 'ACTIVE' | 'CAPPED' | 'EXPIRED' | 'UPGRADED' | string;
  activatedAt: string;
  expiredAt?: string | null;
  cappedAt?: string | null;
  upgradedFromPackageId?: string | null;
  plan?: {
    id: string;
    name: string;
    amountUsdt: string;
  };
}

interface MemberPackagesResponse {
  capSummary: {
    isWorking: boolean;
    capMultiplier: string;
    combinedInvestmentUsdt: string;
    maxCapUsdt: string;
    totalConsumedForCapUsdt: string;
    remainingCapUsdt: string;
  };
  activePackageCount: number;
  packages: MemberPackageItem[];
}

interface WalletSummaryResponse {
  mainUsdtBalance: string;
}

function diffUsdt4(target: string, current: string): string {
  const parse = (s: string) => {
    const m = /^(\d+)(?:\.(\d+))?$/.exec(s.trim());
    if (!m) return 0n;
    return BigInt(m[1]) * 10_000n + BigInt((m[2] ?? '').padEnd(4, '0').slice(0, 4));
  };
  const d = parse(target) - parse(current);
  if (d <= 0n) return '0.0000';
  return `${d / 10_000n}.${(d % 10_000n).toString().padStart(4, '0')}`;
}

export default function MemberPackagesPage() {
  const realMoneyEnabled = isRealMoneyOperationsEnabled();

  const [plans, setPlans] = useState<PackagePlanItem[]>([]);
  const [packagesData, setPackagesData] = useState<MemberPackagesResponse | null>(null);
  const [mainBalance, setMainBalance] = useState<string>('0.0000');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  const [selectedExistingPkgId, setSelectedExistingPkgId] = useState<string>('');
  const [selectedTargetPlanId, setSelectedTargetPlanId] = useState<string>('');
  const [pendingConfirm, setPendingConfirm] = useState<
    | { mode: 'activate'; plan: PackagePlanItem }
    | { mode: 'upgrade'; existing: MemberPackageItem; target: PackagePlanItem; delta: string }
    | null
  >(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [planRes, myPkgRes, walletRes] = await Promise.all([
        apiFetch<PackagePlanItem[]>('/packages/plans'),
        apiFetch<MemberPackagesResponse>('/packages/me'),
        apiFetch<WalletSummaryResponse>('/wallets/me'),
      ]);
      const planList = Array.isArray(planRes) ? planRes : [];
      setPlans(planList);
      setPackagesData(myPkgRes);
      setMainBalance(walletRes?.mainUsdtBalance ?? '0.0000');

      const firstActive = (myPkgRes?.packages ?? []).find((p) => p.status === 'ACTIVE');
      if (firstActive && !selectedExistingPkgId) {
        setSelectedExistingPkgId(firstActive.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load packages.');
    } finally {
      setLoading(false);
    }
  }, [selectedExistingPkgId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activePackages = useMemo(
    () => (packagesData?.packages ?? []).filter((p) => p.status === 'ACTIVE'),
    [packagesData],
  );

  const activePackageAmount = useMemo(
    () => sumUsdt4(activePackages.map((p) => p.amountUsdt)),
    [activePackages],
  );

  const selectedExistingPkg = useMemo(
    () => activePackages.find((p) => p.id === selectedExistingPkgId) ?? null,
    [activePackages, selectedExistingPkgId],
  );

  const upgradeTargetPlans = useMemo(() => {
    if (!selectedExistingPkg) return [];
    return plans.filter((pl) => Number(pl.amountUsdt) > Number(selectedExistingPkg.amountUsdt));
  }, [plans, selectedExistingPkg]);

  const selectedTargetPlan = useMemo(
    () => upgradeTargetPlans.find((p) => p.id === selectedTargetPlanId) ?? null,
    [upgradeTargetPlans, selectedTargetPlanId],
  );

  const upgradeDeltaUsdt = useMemo(() => {
    if (!selectedExistingPkg || !selectedTargetPlan) return '0.0000';
    return diffUsdt4(selectedTargetPlan.amountUsdt, selectedExistingPkg.amountUsdt);
  }, [selectedExistingPkg, selectedTargetPlan]);

  const handleConfirmAction = async () => {
    if (!pendingConfirm || !realMoneyEnabled) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `pkg-${Date.now()}`;

      if (pendingConfirm.mode === 'activate') {
        await apiFetch('/packages/activate', {
          method: 'POST',
          body: JSON.stringify({
            planId: pendingConfirm.plan.id,
            idempotencyKey,
          }),
        });
        setNotice({ text: `Package $${pendingConfirm.plan.amountUsdt} USDT activated.` });
      } else {
        await apiFetch('/packages/upgrade', {
          method: 'POST',
          body: JSON.stringify({
            existingPackageId: pendingConfirm.existing.id,
            targetPlanId: pendingConfirm.target.id,
            idempotencyKey,
          }),
        });
        setNotice({
          text: `Package upgraded to $${pendingConfirm.target.amountUsdt} USDT (incremental $${pendingConfirm.delta} USDT charged).`,
        });
      }
      setPendingConfirm(null);
      await loadData();
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : 'Package operation failed.',
        isError: true,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PortalShell>
      <div className="space-y-4">
        {/* Safety Gate Banner */}
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <strong>Safety Gate:</strong>{' '}
          <code>REAL_MONEY_OPERATIONS_ENABLED={String(realMoneyEnabled)}</code> —{' '}
          {realMoneyEnabled
            ? 'Live package activations & upgrades enabled.'
            : 'Development mode active. Real payments, wallet deductions, and package activations are disabled.'}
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

        {/* 1. Summary Strip */}
        <section className="rixos-glass grid grid-cols-2 gap-3 rounded-2xl p-4 sm:grid-cols-4">
          <div className="rounded-xl bg-[#120d24]/90 p-3">
            <div className="text-[10px] text-slate-400">Active Package Amount</div>
            <div className="mt-1 text-base font-extrabold text-white">
              ${formatUsdtDisplay(activePackageAmount)} USDT
            </div>
            <div className="text-[10px] text-emerald-300">
              {packagesData?.activePackageCount ?? 0} Active
            </div>
          </div>

          <div className="rounded-xl bg-[#120d24]/90 p-3">
            <div className="text-[10px] text-slate-400">Total Combined Investment</div>
            <div className="mt-1 text-base font-extrabold text-fuchsia-300">
              ${formatUsdtDisplay(packagesData?.capSummary.combinedInvestmentUsdt)} USDT
            </div>
            <div className="text-[10px] text-slate-400">Cumulative Qualifying Base</div>
          </div>

          <div className="rounded-xl bg-[#120d24]/90 p-3">
            <div className="text-[10px] text-slate-400">
              Cap ({packagesData?.capSummary.capMultiplier ?? 3}X{' '}
              {packagesData?.capSummary.isWorking ? 'Working' : 'Non-Working'})
            </div>
            <div className="mt-1 text-base font-extrabold text-sky-300">
              ${formatUsdtDisplay(packagesData?.capSummary.remainingCapUsdt)} left
            </div>
            <div className="text-[10px] text-slate-400">
              Consumed: ${formatUsdtDisplay(packagesData?.capSummary.totalConsumedForCapUsdt)} / $
              {formatUsdtDisplay(packagesData?.capSummary.maxCapUsdt)}
            </div>
          </div>

          <div className="rounded-xl bg-[#120d24]/90 p-3">
            <div className="text-[10px] text-slate-400">Main Wallet Balance</div>
            <div className="mt-1 text-base font-extrabold text-white">
              ${formatUsdtDisplay(mainBalance)} USDT
            </div>
            <div className="text-[10px] text-slate-400">Available for activation</div>
          </div>
        </section>

        {/* 2. One-Time USDT Packages ($100, $500, $1,000, $2,500, $5,000) */}
        <section className="rixos-glass rounded-2xl p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-base font-extrabold text-white sm:text-lg">
                One-Time USDT Packages
              </h1>
              <p className="text-xs text-slate-400">
                Finalized tiers: $100 · $500 · $1,000 · $2,500 · $5,000 USDT (Daily Spin 0.40%–0.70% | Auto ROI 0.50%).
              </p>
            </div>
          </div>

          {loading ? (
            <p className="py-6 text-center text-xs text-slate-300">Loading package plans…</p>
          ) : plans.length === 0 ? (
            <div className="rounded-xl border border-purple-500/20 bg-[#120d24]/70 p-6 text-center text-xs text-slate-400">
              No active package plans returned by backend (<code>GET /packages/plans</code>).
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {plans.map((plan) => (
                <div
                  key={plan.id}
                  className="flex flex-col justify-between rounded-xl border border-purple-400/35 bg-gradient-to-br from-[#191134] to-[#0d091d] p-4"
                >
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-purple-300">
                      {plan.name}
                    </div>
                    <div className="mt-1 text-2xl font-black text-white">
                      ${formatUsdtDisplay(plan.amountUsdt, 0)}
                      <span className="ml-1 text-xs font-semibold text-purple-300">USDT</span>
                    </div>
                    <p className="mt-2 text-[11px] text-slate-400">
                      3X Non-Working / 5X Working Total Cap
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={!realMoneyEnabled || submitting}
                    onClick={() => setPendingConfirm({ mode: 'activate', plan })}
                    className="mt-4 w-full rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2 text-xs font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {realMoneyEnabled ? 'Activate Package' : 'Disabled (Dev Safety)'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 3. Incremental Total Package Upgrade */}
        <section className="rixos-glass rounded-2xl p-4">
          <h2 className="text-base font-bold text-white">Incremental Package Upgrade</h2>
          <p className="mt-1 text-xs text-slate-400">
            Example: $100 &rarr; $500 charges only $400 incremental USDT. Old ROI history is
            preserved, a new ROI cycle begins, Direct Referral Income is NOT re-paid, and Team BV
            uses only the incremental amount.
          </p>

          {activePackages.length === 0 ? (
            <div className="mt-3 rounded-xl border border-purple-500/20 bg-[#120d24]/70 p-4 text-xs text-slate-400">
              No active packages available to upgrade.
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-slate-300">Active Package</label>
                <select
                  value={selectedExistingPkgId}
                  onChange={(e) => {
                    setSelectedExistingPkgId(e.target.value);
                    setSelectedTargetPlanId('');
                  }}
                  className="w-full rounded-xl border border-purple-500/30 bg-[#120d24] px-3 py-2 text-xs text-white"
                >
                  {activePackages.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      ${formatUsdtDisplay(pkg.amountUsdt)} USDT ({new Date(pkg.activatedAt).toLocaleDateString()})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-300">Upgrade To Plan</label>
                <select
                  value={selectedTargetPlanId}
                  onChange={(e) => setSelectedTargetPlanId(e.target.value)}
                  className="w-full rounded-xl border border-purple-500/30 bg-[#120d24] px-3 py-2 text-xs text-white"
                >
                  <option value="">Select higher plan…</option>
                  {upgradeTargetPlans.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.name} (${formatUsdtDisplay(pl.amountUsdt, 0)} USDT)
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col justify-end">
                <button
                  type="button"
                  disabled={!realMoneyEnabled || !selectedExistingPkg || !selectedTargetPlan || submitting}
                  onClick={() => {
                    if (selectedExistingPkg && selectedTargetPlan) {
                      setPendingConfirm({
                        mode: 'upgrade',
                        existing: selectedExistingPkg,
                        target: selectedTargetPlan,
                        delta: upgradeDeltaUsdt,
                      });
                    }
                  }}
                  className="w-full rounded-xl bg-gradient-to-r from-sky-600 to-violet-600 px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {selectedTargetPlan
                    ? `Upgrade (+$${formatUsdtDisplay(upgradeDeltaUsdt)} USDT)`
                    : 'Select Target Plan'}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Confirmation Dialog */}
        {pendingConfirm && (
          <section className="rounded-2xl border border-fuchsia-400/50 bg-[#190f35] p-4 text-xs text-slate-200">
            <div className="font-bold text-white">
              {pendingConfirm.mode === 'activate'
                ? `Confirm Activation: $${formatUsdtDisplay(pendingConfirm.plan.amountUsdt)} USDT`
                : `Confirm Upgrade: $${formatUsdtDisplay(pendingConfirm.existing.amountUsdt)} → $${formatUsdtDisplay(pendingConfirm.target.amountUsdt)} (+$${formatUsdtDisplay(pendingConfirm.delta)} USDT)`}
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={!realMoneyEnabled || submitting}
                onClick={handleConfirmAction}
                className="rounded-xl bg-fuchsia-600 px-4 py-2 font-bold text-white disabled:opacity-40"
              >
                {submitting ? 'Processing…' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="rounded-xl border border-purple-400/30 px-4 py-2 text-slate-300"
              >
                Cancel
              </button>
            </div>
          </section>
        )}

        {/* 4. Package History */}
        <section className="rixos-glass rounded-2xl p-4">
          <h2 className="mb-3 text-sm font-bold text-white sm:text-base">Package History</h2>

          {loading ? (
            <p className="py-6 text-center text-xs text-slate-300">Loading package history…</p>
          ) : (packagesData?.packages ?? []).length === 0 ? (
            <div className="rounded-xl border border-purple-500/20 bg-[#120d24]/70 p-6 text-center text-xs text-slate-400">
              No packages activated yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {(packagesData?.packages ?? []).map((pkg) => (
                <div
                  key={pkg.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-white">
                        {pkg.plan?.name ?? 'Package'} — ${formatUsdtDisplay(pkg.amountUsdt)} USDT
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          pkg.status === 'ACTIVE'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : pkg.status === 'CAPPED'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-slate-600/30 text-slate-300'
                        }`}
                      >
                        {pkg.status}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      Activated: {new Date(pkg.activatedAt).toLocaleString()}
                      {pkg.expiredAt ? ` · Closed: ${new Date(pkg.expiredAt).toLocaleString()}` : ''}
                      {pkg.cappedAt ? ` · Capped: ${new Date(pkg.cappedAt).toLocaleString()}` : ''}
                      {pkg.upgradedFromPackageId ? ' · Upgraded Package' : ''}
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">ID: {pkg.id}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </PortalShell>
  );
}
