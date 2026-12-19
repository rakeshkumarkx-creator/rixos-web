'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay } from '@/lib/api';

interface TeamSlab {
  slabIndex: number;
  slabBv: number;
  powerLegBv: number;
  otherLegsBv: number;
  rewardUsdt: number;
  claimCount: number;
  lastClaimedAt: string | null;
  requalifyDeadlineAt: string | null;
  inCooldown: boolean;
  requiredPowerBv: string;
  requiredOtherBv: string;
  eligibleNow: boolean;
}

interface TeamRewardStatus {
  powerLegId: string | null;
  powerLegBv: string;
  otherLegsBv: string;
  totalFreshBv: string;
  slabs: TeamSlab[];
}

export default function MemberTeamRewardsPage() {
  const realMoneyEnabled = isRealMoneyOperationsEnabled();
  const [data, setData] = useState<TeamRewardStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [claimingSlab, setClaimingSlab] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await apiFetch<TeamRewardStatus>('/team-business-reward/status'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load team rewards.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleClaim = async (slabIndex: number) => {
    if (!realMoneyEnabled) return;
    setClaimingSlab(slabIndex);
    setNotice(null);
    try {
      await apiFetch('/team-business-reward/claim', {
        method: 'POST',
        body: JSON.stringify({ slabIndex }),
      });
      setNotice({ text: `Slab ${slabIndex} reward claimed successfully.` });
      await load();
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : 'Reward claim failed.',
        isError: true,
      });
    } finally {
      setClaimingSlab(null);
    }
  };

  return (
    <PortalShell>
      <div className="space-y-4">
        <section className="rixos-glass rounded-2xl p-4">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">Team Business Reward</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            40% Power Leg / 60% Other Legs fresh BV (1 USDT = 1 BV). First claim needs 100% of a
            slab; repeat claims need 20% (8% power / 12% other) after the 30-day requalification
            lock.
          </p>
          {data && (
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Power Leg BV (Fresh)</div>
                <div className="text-base font-extrabold text-sky-300">
                  {formatUsdtDisplay(data.powerLegBv)} BV
                </div>
              </div>
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Other Legs BV (Fresh)</div>
                <div className="text-base font-extrabold text-emerald-300">
                  {formatUsdtDisplay(data.otherLegsBv)} BV
                </div>
              </div>
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Total Fresh BV</div>
                <div className="text-base font-extrabold text-white">
                  {formatUsdtDisplay(data.totalFreshBv)} BV
                </div>
              </div>
            </div>
          )}
          {!realMoneyEnabled && (
            <p className="mt-2 text-[11px] text-amber-300">
              Claims disabled while REAL_MONEY_OPERATIONS_ENABLED=false.
            </p>
          )}
        </section>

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

        {loading ? (
          <p className="py-6 text-center text-xs text-slate-300">Loading reward slabs…</p>
        ) : !data ? (
          <div className="rounded-xl border border-purple-500/20 bg-[#120d24]/70 p-6 text-center text-xs text-slate-400">
            No reward data available.
          </div>
        ) : (
          <section className="rixos-glass overflow-x-auto rounded-2xl p-4">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-purple-500/25 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Slab</th>
                  <th className="py-2 pr-3">Reward</th>
                  <th className="py-2 pr-3">Required Power / Other (next claim)</th>
                  <th className="py-2 pr-3">Claims</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-purple-500/15 text-slate-200">
                {data.slabs.map((s) => (
                  <tr key={s.slabIndex}>
                    <td className="py-2 pr-3 font-bold text-white">
                      #{s.slabIndex} · {formatUsdtDisplay(s.slabBv, 0)} BV
                    </td>
                    <td className="py-2 pr-3">${formatUsdtDisplay(s.rewardUsdt, 0)} USDT</td>
                    <td className="py-2 pr-3">
                      {formatUsdtDisplay(s.requiredPowerBv)} / {formatUsdtDisplay(s.requiredOtherBv)} BV
                    </td>
                    <td className="py-2 pr-3">{s.claimCount}</td>
                    <td className="py-2 pr-3">
                      {s.inCooldown ? (
                        <span className="text-amber-300">
                          Cooldown until{' '}
                          {s.requalifyDeadlineAt
                            ? new Date(s.requalifyDeadlineAt).toLocaleDateString()
                            : '—'}
                        </span>
                      ) : s.eligibleNow ? (
                        <span className="text-emerald-300">Eligible now</span>
                      ) : (
                        <span className="text-slate-400">Not eligible</span>
                      )}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        disabled={!realMoneyEnabled || !s.eligibleNow || claimingSlab !== null}
                        onClick={() => void handleClaim(s.slabIndex)}
                        className="rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 px-3 py-1.5 text-[11px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {claimingSlab === s.slabIndex ? 'Claiming…' : 'Claim'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </PortalShell>
  );
}
