'use client';

import React, { useEffect, useState } from 'react';
import PortalShell from '@/components/PortalShell';
import { apiFetch, formatUsdtDisplay } from '@/lib/api';

interface TeamMember {
  id: string;
  username: string;
  referralCode: string;
  isActive: boolean;
  isWorking: boolean;
  activeDirectCount: number;
  combinedInvestmentUsdt: string;
  differentialRankId: number;
  rankName: string | null;
  createdAt: string;
}

interface TeamTreeResponse {
  totalMembers: number;
  truncated: boolean;
  unlockedGenerationLevels: number;
  activeDirectCount: number;
  levels: Array<{
    level: number;
    count: number;
    combinedInvestmentUsdt: string;
    members: TeamMember[];
  }>;
}

export default function MemberTeamPage() {
  const [data, setData] = useState<TeamTreeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<TeamTreeResponse>('/members/team')
      .then(setData)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Unable to load team.'),
      )
      .finally(() => setLoading(false));
  }, []);

  return (
    <PortalShell>
      <div className="space-y-4">
        <section className="rixos-glass rounded-2xl p-4">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">My Team &amp; Genealogy</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Downline tree by generation level (up to 21 levels). Generation income unlocks 2
            levels per active direct, all 21 at 10+ active directs.
          </p>
          {data && (
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Total Team Members</div>
                <div className="text-base font-extrabold text-white">{data.totalMembers}</div>
              </div>
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Active Directs</div>
                <div className="text-base font-extrabold text-fuchsia-300">
                  {data.activeDirectCount}
                </div>
              </div>
              <div className="rounded-xl bg-[#120d24]/90 p-3">
                <div className="text-[10px] text-slate-400">Unlocked Generation Levels</div>
                <div className="text-base font-extrabold text-sky-300">
                  {data.unlockedGenerationLevels} / 21
                </div>
              </div>
            </div>
          )}
          {data?.truncated && (
            <p className="mt-2 text-[11px] text-amber-300">
              Showing first 1000 team members; deeper members are truncated in this view.
            </p>
          )}
        </section>

        {/* 21-level gating strip */}
        {data && (
          <section className="rixos-glass rounded-2xl p-4">
            <h2 className="text-sm font-bold text-white">Generation Level Unlocks</h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {Array.from({ length: 21 }, (_, i) => i + 1).map((lvl) => (
                <span
                  key={lvl}
                  className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                    lvl <= data.unlockedGenerationLevels
                      ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white'
                      : 'border border-purple-500/30 bg-[#120d24] text-slate-500'
                  }`}
                >
                  L{lvl}
                </span>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              Levels up to {data.unlockedGenerationLevels} are unlocked by your{' '}
              {data.activeDirectCount} active direct(s).
            </p>
          </section>
        )}

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {loading ? (
          <p className="py-6 text-center text-xs text-slate-300">Loading team tree…</p>
        ) : !data || data.levels.length === 0 ? (
          <div className="rounded-xl border border-purple-500/20 bg-[#120d24]/70 p-6 text-center text-xs text-slate-400">
            No downline members yet. Share your referral code to grow your team.
          </div>
        ) : (
          data.levels.map((lvl) => (
            <section key={lvl.level} className="rixos-glass rounded-2xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-white">
                  Level {lvl.level}
                  <span
                    className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      lvl.level <= data.unlockedGenerationLevels
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-600/30 text-slate-300'
                    }`}
                  >
                    {lvl.level <= data.unlockedGenerationLevels ? 'UNLOCKED' : 'LOCKED'}
                  </span>
                </h2>
                <span className="text-xs text-slate-400">
                  {lvl.count} member(s) · ${formatUsdtDisplay(lvl.combinedInvestmentUsdt)} combined
                </span>
              </div>
              <div className="mt-3 space-y-2">
                {lvl.members.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-col justify-between gap-1 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 sm:flex-row sm:items-center"
                  >
                    <div>
                      <span className="text-xs font-bold text-white">{m.username}</span>
                      <span className="ml-2 text-[10px] text-slate-400">ID: {m.id.slice(0, 8)}…</span>
                      <span
                        className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          m.isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {m.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                      {m.rankName && <span className="ml-2 text-[10px] text-purple-300">{m.rankName}</span>}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Combined: ${formatUsdtDisplay(m.combinedInvestmentUsdt)} · Directs:{' '}
                      {m.activeDirectCount}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </PortalShell>
  );
}
