'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import PortalShell from '@/components/PortalShell';
import MemberHumanIcon from '@/components/MemberHumanIcon';
import { AnimatedBar, AnimatedMoney, AnimatedNumber } from '@/components/viz';
import { apiFetch, formatUsdtDisplay, sumUsdt4 } from '@/lib/api';

interface TeamMember {
  id: string;
  username: string;
  referralCode: string;
  sponsorId: string | null;
  placementSide?: 'LEFT' | 'RIGHT' | null;
  placementParentId?: string | null;
  isActive: boolean;
  isWorking: boolean;
  activeDirectCount: number;
  combinedInvestmentUsdt: string;
  differentialRankId: number;
  rankName: string | null;
  gender?: string | null;
  profilePhotoUrl?: string | null;
  createdAt: string;
}

type EnrichedMember = TeamMember & { level: number };

interface TeamTreeResponse {
  rootUserId: string;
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

interface OverviewResponse {
  user: {
    id: string;
    username: string;
    referralCode: string;
    gender?: string | null;
    profilePhotoUrl?: string | null;
  };
}

type FilterKey = 'all' | 'direct' | 'indirect' | 'active' | 'inactive' | 'left' | 'right';

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: 'all', label: 'All Members' },
  { key: 'direct', label: 'Direct Members' },
  { key: 'indirect', label: 'Indirect Members' },
  { key: 'active', label: 'Active Members' },
  { key: 'inactive', label: 'Inactive Members' },
  { key: 'left', label: 'Left Leg' },
  { key: 'right', label: 'Right Leg' },
];

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

function MetricIcon({ d, className }: { d: string; className: string }) {
  return (
    <svg {...iconProps} className={`h-6 w-6 ${className}`}>
      <path d={d} />
    </svg>
  );
}

type TeamView = 'overview' | 'direct' | 'downline' | 'levels' | 'genealogy' | 'business' | 'today' | 'total';
const TEAM_VIEWS: readonly TeamView[] = ['overview', 'direct', 'downline', 'levels', 'genealogy', 'business', 'today', 'total'];

function MemberTeamPageContent() {
  const searchParams = useSearchParams();
  const rawView = searchParams.get('view') ?? 'overview';
  const view: TeamView = (TEAM_VIEWS as readonly string[]).includes(rawView) ? (rawView as TeamView) : 'overview';
  const [levelFilter, setLevelFilter] = useState<number | 'all'>('all');
  const [data, setData] = useState<TeamTreeResponse | null>(null);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<EnrichedMember | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [reloadKey, setReloadKey] = useState(0);
  const [directQuery, setDirectQuery] = useState('');
  const [directStatus, setDirectStatus] = useState<'all' | 'active' | 'inactive'>('all');

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      apiFetch<TeamTreeResponse>('/members/team'),
      apiFetch<OverviewResponse>('/members/overview'),
    ]).then(([teamRes, ovRes]) => {
      if (cancelled) return;
      if (ovRes.status === 'fulfilled') setOverview(ovRes.value);
      if (teamRes.status === 'fulfilled') {
        setData(teamRes.value);
      } else {
        setError(teamRes.reason instanceof Error ? teamRes.reason.message : 'Unable to load team.');
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const model = useMemo(() => {
    if (!data) return null;
    const all: EnrichedMember[] = data.levels.flatMap((lvl) =>
      lvl.members.map((m) => ({ ...m, level: lvl.level })),
    );
    const byId = new Map(all.map((m) => [m.id, m]));
    const children = new Map<string, EnrichedMember[]>();
    for (const m of all) {
      if (!m.sponsorId) continue;
      const list = children.get(m.sponsorId) ?? [];
      list.push(m);
      children.set(m.sponsorId, list);
    }
    const subtreeIds = (rootId: string): Set<string> => {
      const seen = new Set<string>();
      const stack = [rootId];
      while (stack.length > 0) {
        const id = stack.pop() as string;
        if (seen.has(id)) continue;
        seen.add(id);
        for (const c of children.get(id) ?? []) stack.push(c.id);
      }
      return seen;
    };
    const legBusiness = (rootId: string): string => {
      const ids = subtreeIds(rootId);
      return sumUsdt4(all.filter((m) => ids.has(m.id)).map((m) => m.combinedInvestmentUsdt));
    };
    // Placement tree (spillover): explicit placementParentId wins; legacy
    // placed members sit under their sponsor. Unplaced members (both null)
    // have no placement parent until backfill.
    const placementParentOf = (m: EnrichedMember): string | null =>
      m.placementParentId ?? (m.placementSide && m.sponsorId ? m.sponsorId : null);
    const placementChildren = new Map<string, EnrichedMember[]>();
    for (const m of all) {
      const parent = placementParentOf(m);
      if (!parent || parent === m.id) continue;
      const list = placementChildren.get(parent) ?? [];
      list.push(m);
      placementChildren.set(parent, list);
    }
    const placementSubtreeIds = (rootId: string): Set<string> => {
      const seen = new Set<string>();
      const stack = [rootId];
      while (stack.length > 0) {
        const id = stack.pop() as string;
        if (seen.has(id)) continue;
        seen.add(id);
        for (const c of placementChildren.get(id) ?? []) stack.push(c.id);
      }
      return seen;
    };
    const placementLegBusiness = (rootId: string): string => {
      const ids = placementSubtreeIds(rootId);
      return sumUsdt4(all.filter((m) => ids.has(m.id)).map((m) => m.combinedInvestmentUsdt));
    };

    const directs = all.filter((m) => m.level === 1);
    // Binary placement is persisted at registration (placementSide). Only members
    // with an explicitly stored LEFT/RIGHT side are shown as binary legs. Everyone
    // else (including all legacy members, whose placementSide is NULL) is grouped
    // under Placement Pending — an unknown placement is never shown as LEFT/RIGHT.
    const leftRoot =
      directs.find((d) => placementParentOf(d) === data.rootUserId && d.placementSide === 'LEFT') ?? null;
    const rightRoot =
      directs.find((d) => placementParentOf(d) === data.rootUserId && d.placementSide === 'RIGHT') ?? null;
    const additionalDirects = directs.filter((d) => placementParentOf(d) === null);
    const leftIds = leftRoot ? placementSubtreeIds(leftRoot.id) : new Set<string>();
    const rightIds = rightRoot ? placementSubtreeIds(rightRoot.id) : new Set<string>();
    const additionalIds = new Set(additionalDirects.flatMap((d) => Array.from(placementSubtreeIds(d.id))));
    const leftBusiness = leftRoot ? placementLegBusiness(leftRoot.id) : '0';
    const rightBusiness = rightRoot ? placementLegBusiness(rightRoot.id) : '0';
    const additionalBusiness = sumUsdt4(additionalDirects.map((d) => placementLegBusiness(d.id)));
    const totalBusiness = sumUsdt4(all.map((m) => m.combinedInvestmentUsdt));
    const matchingBusiness = sumUsdt4([
      Number(leftBusiness) <= Number(rightBusiness) ? leftBusiness : rightBusiness,
    ]);

    const activeCount = all.filter((m) => m.isActive).length;
    const legTotal = Number(leftBusiness) + Number(rightBusiness);
    return {
      all,
      byId,
      children,
      directs,
      additionalDirects,
      leftRoot,
      rightRoot,
      leftIds,
      rightIds,
      additionalIds,
      leftBusiness,
      rightBusiness,
      additionalBusiness,
      totalBusiness,
      matchingBusiness,
      activeCount,
      inactiveCount: all.length - activeCount,
      leftCount: leftIds.size,
      rightCount: rightIds.size,
      leftSharePct: legTotal > 0 ? (Number(leftBusiness) / legTotal) * 100 : 0,
      rightSharePct: legTotal > 0 ? (Number(rightBusiness) / legTotal) * 100 : 0,
      descendantCount: (rootId: string) => subtreeIds(rootId).size - 1,
      placementChildren,
      placementParentOf,
      placementDescendantCount: (rootId: string) => placementSubtreeIds(rootId).size - 1,
      subtreeBusiness: (rootId: string) => legBusiness(rootId),
      legOf: (id: string) => (leftIds.has(id) ? 'Left' : rightIds.has(id) ? 'Right' : additionalIds.has(id) ? 'Placement Pending' : null),
    };
  }, [data]);

  // Expand the two leg roots by default once data arrives.
  useEffect(() => {
    if (!model) return;
    setExpanded((prev) => {
      if (prev.size > 0) return prev;
      const next = new Set<string>([data?.rootUserId ?? '']);
      if (model.leftRoot) next.add(model.leftRoot.id);
      if (model.rightRoot) next.add(model.rightRoot.id);
      for (const d of model.directs) next.add(d.id);
      return next;
    });
  }, [model, data]);

  const filteredMembers = useMemo(() => {
    if (!model) return [];
    const q = query.trim().toLowerCase();
    return model.all.filter((m) => {
      if (q && !m.username.toLowerCase().includes(q) && !m.referralCode.toLowerCase().includes(q) && !m.id.toLowerCase().includes(q)) {
        return false;
      }
      switch (filter) {
        case 'direct':
          return m.level === 1;
        case 'indirect':
          return m.level > 1;
        case 'active':
          return m.isActive;
        case 'inactive':
          return !m.isActive;
        case 'left':
          return model.leftIds.has(m.id);
        case 'right':
          return model.rightIds.has(m.id);
        default:
          return true;
      }
    });
  }, [model, filter, query]);

  const filteredDirects = useMemo(() => {
    if (!model) return [];
    const q = directQuery.trim().toLowerCase();
    return model.directs.filter((m) => {
      if (directStatus === 'active' && !m.isActive) return false;
      if (directStatus === 'inactive' && m.isActive) return false;
      if (q && !m.username.toLowerCase().includes(q) && !m.referralCode.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [model, directQuery, directStatus]);

  const filterCounts = useMemo(() => {
    if (!model) return null;
    return {
      all: model.all.length,
      direct: model.directs.length,
      indirect: model.all.filter((m) => m.level > 1).length,
      active: model.activeCount,
      inactive: model.inactiveCount,
      left: model.leftCount,
      right: model.rightCount,
    } as Record<FilterKey, number>;
  }, [model]);

  const todayKeyUtc = new Date().toISOString().slice(0, 10);
  const todayMembers = model?.all.filter((m) => (m.createdAt || '').slice(0, 10) === todayKeyUtc) ?? [];
  const todayInvestmentUsdt = sumUsdt4(todayMembers.map((m) => m.combinedInvestmentUsdt));
  const todayActiveCount = todayMembers.filter((m) => m.isActive).length;

  const expandAll = () => {
    if (!model) return;
    setExpanded(new Set([data?.rootUserId ?? '', ...model.all.map((m) => m.id)]));
  };
  const collapseAll = () => {
    if (!model) return;
    setExpanded(new Set([data?.rootUserId ?? '', ...(model.leftRoot ? [model.leftRoot.id] : []), ...(model.rightRoot ? [model.rightRoot.id] : [])]));
  };

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selected]);

  const toggleNode = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const sponsorOf = (m: EnrichedMember): EnrichedMember | null =>
    m.sponsorId ? (model?.byId.get(m.sponsorId) ?? null) : null;

  const renderNode = (member: EnrichedMember, depth: number, mode: 'sponsor' | 'placement' = 'sponsor'): React.ReactNode => {
    if (!model) return null;
    const kids = (mode === 'placement' ? model.placementChildren.get(member.id) : model.children.get(member.id)) ?? [];
    const isOpen = expanded.has(member.id);
    const hiddenCount = isOpen ? 0 : mode === 'placement' ? model.placementDescendantCount(member.id) : model.descendantCount(member.id);
    const legLabel = model.leftIds.has(member.id) ? 'L' : model.rightIds.has(member.id) ? 'R' : model.additionalIds.has(member.id) ? 'PEND' : null;

    return (
      <div key={member.id} className="relative">
        <div
          className="rixos-tile flex items-center gap-2.5 rounded-2xl px-3 py-2.5"
          style={{ marginLeft: depth > 0 ? Math.min(depth * 12, 60) : 0 }}
        >
          <button
            type="button"
            onClick={() => setSelected(member)}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
            aria-label={`View ${member.username} details`}
          >
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-[11px] font-black text-white ${
                member.isActive
                  ? 'border-emerald-400/60 bg-[#2a1b4d]'
                  : 'border-slate-500/50 bg-slate-700/60'
              }`}
            >
              <MemberHumanIcon gender={member.gender} photoUrl={member.profilePhotoUrl} className="h-full w-full" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="truncate text-xs font-bold text-white">{member.username}</span>
                <span className={`h-2 w-2 shrink-0 rounded-full ${member.isActive ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]' : 'bg-slate-500'}`} aria-label={member.isActive ? 'Active' : 'Inactive'} />
                {legLabel && (
                  <span className={`rounded px-1 py-px text-[9px] font-black ${legLabel === 'L' ? 'bg-sky-500/25 text-sky-200' : 'bg-violet-500/25 text-violet-200'}`}>
                    {legLabel}
                  </span>
                )}
              </span>
              <span className="block truncate text-[10px] text-slate-400">
                ID {member.referralCode} · {mode === 'placement' ? `Level ${depth + 1}` : `L${member.level}`}
                {member.rankName ? ` · ${member.rankName}` : ''}
              </span>
            </span>
          </button>
          {kids.length > 0 && (
            <button
              type="button"
              onClick={() => toggleNode(member.id)}
              aria-expanded={isOpen}
              aria-label={isOpen ? `Collapse ${member.username} branch` : `Expand ${member.username} branch`}
              className="flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full border border-purple-400/40 bg-purple-950/50 px-1.5 text-[10px] font-bold text-violet-200 transition hover:bg-purple-800/50"
            >
              {isOpen ? '−' : `+${hiddenCount}`}
            </button>
          )}
        </div>
        {isOpen &&
          kids.map((kid) => (
            <div key={kid.id} className="relative mt-2">
              <span className="absolute -top-2 left-4 h-2 w-px bg-gradient-to-b from-violet-400/70 to-transparent" aria-hidden="true" />
              {renderNode(kid, depth + 1, mode)}
            </div>
          ))}
      </div>
    );
  };

  const rootLabel = overview?.user.username ?? (data ? data.rootUserId.slice(0, 8) : 'You');

  return (
    <PortalShell>
      <div className="space-y-5">
        {/* Header */}
        <section className="rixos-glass rixos-enter overflow-hidden rounded-3xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-violet-300">Team Network</div>
              <h1 className="mt-1 text-xl font-black tracking-tight text-white sm:text-2xl">My Team &amp; Genealogy</h1>
              <p className="mt-0.5 text-xs text-slate-400">
                Binary sponsor tree with leg business — tap any member to view details.
              </p>
            </div>
            {data && (
              <div className="w-full shrink-0 sm:w-48">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-slate-300">Generation Levels</span>
                  <span className="text-emerald-300">{data.unlockedGenerationLevels} / 21 unlocked</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`${data.unlockedGenerationLevels} of 21 generation levels unlocked`}>
                  <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-all duration-700" style={{ width: `${Math.min(100, (data.unlockedGenerationLevels / 21) * 100)}%` }} />
                </div>
              </div>
            )}
          </div>

          {loading ? (
            <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4" aria-label="Loading team metrics">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="rixos-tile h-[92px] animate-pulse rounded-2xl" />
              ))}
            </div>
          ) : model ? (
            <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              {[
                {
                  label: 'Total Team Members',
                  value: <AnimatedNumber value={data?.totalMembers ?? 0} />,
                  img: '/portal/assets/icon-group.png',
                  imgClass: '',
                },
                {
                  label: 'Active Members',
                  value: <AnimatedNumber value={model.activeCount} />,
                  img: '/portal/assets/icon-manager.png',
                  imgClass: '',
                },
                {
                  label: 'Inactive Members',
                  value: <AnimatedNumber value={(data?.totalMembers ?? 0) - model.activeCount} />,
                  img: '/portal/assets/icon-manager.png',
                  imgClass: 'opacity-55 grayscale',
                },
                {
                  label: 'Direct Referrals',
                  value: <AnimatedNumber value={model.directs.length} />,
                  img: '/portal/assets/icon-handshake.png',
                  imgClass: '',
                },
              ].map((card) => (
                <div key={card.label} className="rixos-tile rounded-2xl p-3.5">
                  <span className="inline-flex">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={card.img} alt="" className={`h-11 w-11 object-contain ${card.imgClass}`} />
                  </span>
                  <div className="mt-2 text-2xl font-black text-white">{card.value}</div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{card.label}</div>
                </div>
              ))}
            </div>
          ) : null}
          {model && (view === 'business' || view === 'total') && (
            <div className="mt-4">
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rixos-tile rounded-2xl px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wide text-sky-300">Left Business</div>
                  <div className="mt-0.5 text-sm font-extrabold text-white"><AnimatedMoney value={model.leftBusiness} /></div>
                  <div className="text-[10px] text-slate-400">{model.leftCount} member(s)</div>
                </div>
                <div className="rixos-tile rounded-2xl px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wide text-violet-300">Right Business</div>
                  <div className="mt-0.5 text-sm font-extrabold text-white"><AnimatedMoney value={model.rightBusiness} /></div>
                  <div className="text-[10px] text-slate-400">{model.rightCount} member(s)</div>
                </div>
                <div className="rixos-tile rounded-2xl px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wide text-violet-300">Total Team Business</div>
                  <div className="mt-0.5 text-sm font-extrabold text-white"><AnimatedMoney value={model.totalBusiness} /></div>
                  <div className="text-[10px] text-slate-400">all levels</div>
                </div>
              </div>
              {(Number(model.leftBusiness) + Number(model.rightBusiness)) > 0 && (
                <div className="mt-3">
                  <div className="flex h-2.5 overflow-hidden rounded-full bg-purple-950/70" role="img" aria-label={`Left ${model.leftSharePct.toFixed(1)} percent, Right ${model.rightSharePct.toFixed(1)} percent of leg business`}>
                    <AnimatedBar pct={model.leftSharePct} className="bg-gradient-to-r from-sky-500 to-blue-500" />
                    <AnimatedBar pct={model.rightSharePct} className="bg-gradient-to-r from-violet-500 to-indigo-400" />
                  </div>
                  <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                    <span>Left {model.leftSharePct.toFixed(1)}%</span>
                    <span>Right {model.rightSharePct.toFixed(1)}%</span>
                  </div>
                </div>
              )}
              {model.all.length > 0 && (
                <div className="mt-2">
                  <div className="flex h-2 overflow-hidden rounded-full bg-purple-950/70" role="img" aria-label={`${model.activeCount} of ${model.all.length} members active`}>
                    <AnimatedBar pct={(model.activeCount / Math.max(model.all.length, 1)) * 100} className="bg-gradient-to-r from-emerald-500 to-teal-400" />
                  </div>
                  <div className="mt-1 text-[10px] text-slate-400">
                    Active ratio {((model.activeCount / Math.max(model.all.length, 1)) * 100).toFixed(1)}% · {model.activeCount} active / {model.inactiveCount} inactive
                  </div>
                </div>
              )}
              <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                Left and Right are auto-placed at joining (sponsor's free leg first, then spillover). Members not yet placed are shown under Placement Pending.
              </p>
            </div>
          )}
          {data?.truncated && (
            <p className="mt-2 text-[11px] text-violet-300">
              Showing first 1000 team members; deeper members are truncated in this view.
            </p>
          )}
        </section>

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => { setError(null); setLoading(true); setReloadKey((k) => k + 1); }}
              className="rounded-lg bg-rose-500/25 px-3 py-1.5 font-bold text-rose-100 transition hover:bg-rose-500/40 active:scale-[0.98]"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <section className="rixos-glass rounded-3xl p-5" aria-label="Loading genealogy">
            <div className="space-y-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="rixos-tile h-14 animate-pulse rounded-2xl" style={{ marginLeft: i * 18 }} />
              ))}
            </div>
          </section>
        ) : !model || model.all.length === 0 ? (
          <section className="rixos-glass rixos-enter rounded-3xl p-8 text-center" aria-label="No team members">
            <svg {...iconProps} className="mx-auto h-14 w-14 text-violet-300/70">
              <path d="M12 21s-7-4.6-7-11a7 7 0 0 1 14 0c0 6.4-7 11-7 11zM12 12h.01" />
            </svg>
            <h2 className="mt-3 text-base font-bold text-white">No team members yet</h2>
            <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-slate-400">
              Share your referral code{overview?.user.referralCode ? ` (${overview.user.referralCode})` : ''} to grow your
              network — your directs will appear here as Left &amp; Right legs.
            </p>
          </section>
        ) : (
          <>
            <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Team views">
            {([
              { id: 'overview', label: 'Overview' },
              { id: 'direct', label: 'Direct Team' },
              { id: 'downline', label: 'Downline' },
              { id: 'levels', label: 'Level Team' },
              { id: 'genealogy', label: 'Genealogy' },
              { id: 'business', label: 'Team Business' },
              { id: 'today', label: "Today's Business" },
              { id: 'total', label: 'Total Business' },
            ] as const).map((tab) => (
              <Link
                key={tab.id}
                href={`/dashboard/team?view=${tab.id}`}
                role="tab"
                aria-selected={view === tab.id}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition active:scale-[0.98] ${
                  view === tab.id
                    ? 'bg-white text-[#17102c] shadow-[0_8px_20px_rgba(0,0,0,0.4)]'
                    : 'border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {tab.label}
              </Link>
            ))}
          </div>

          {view === 'overview' && model && (
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4" aria-label="Team view shortcuts">
              {[
                { href: '/dashboard/team?view=direct', img: '/portal/assets/icon-handshake.png', label: 'Direct Team', value: String(model.directs.length), sub: `${model.directs.filter((d) => d.isActive).length} active directs` },
                { href: '/dashboard/team?view=downline', img: '/portal/assets/icon-group.png', label: 'Downline', value: String(model.all.length), sub: 'sponsor tree members' },
                { href: '/dashboard/team?view=levels', img: '/portal/assets/icon-manager.png', label: 'Level Team', value: `${data?.unlockedGenerationLevels ?? 0} / 21`, sub: 'levels unlocked' },
                { href: '/dashboard/team?view=genealogy', img: '/portal/assets/icon-money-bag.png', label: 'Genealogy', value: `$${formatUsdtDisplay(model.leftBusiness, 0)} / $${formatUsdtDisplay(model.rightBusiness, 0)}`, sub: 'Left / Right business' },
                { href: '/dashboard/team?view=business', img: '/portal/assets/icon-coins.png', label: 'Team Business', value: `$${formatUsdtDisplay(model.totalBusiness, 0)}`, sub: 'all-level team volume' },
                { href: '/dashboard/team?view=today', img: '/portal/assets/icon-plus.png', label: "Today's Business", value: String(todayMembers.length), sub: `$${formatUsdtDisplay(todayInvestmentUsdt, 0)} joined today` },
                { href: '/dashboard/team?view=total', img: '/portal/assets/icon-wallet.png', label: 'Total Business', value: String(model.all.length), sub: `$${formatUsdtDisplay(model.totalBusiness, 0)} lifetime` },
              ].map((card) => (
                <Link
                  key={card.label}
                  href={card.href}
                  className="rixos-tile group rounded-2xl px-3.5 py-3 transition hover:-translate-y-0.5 hover:border-violet-400/50 active:scale-[0.99]"
                >
                  <div className="flex items-center gap-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={card.img} alt="" className="h-8 w-8 shrink-0 object-contain" />
                    <span className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-400">{card.label}</span>
                  </div>
                  <div className="mt-1 truncate text-base font-black text-white group-hover:text-violet-200">{card.value}</div>
                  <div className="truncate text-[10px] text-slate-500">{card.sub}</div>
                </Link>
              ))}
            </div>
          )}

          {(view === 'overview' || view === 'downline') && (<>
            {/* Direct structure — every direct referral with full downline */}
            <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" aria-label="Direct structure" style={{ animationDelay: '60ms' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-widest text-violet-300">Direct Structure</h2>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {model.directs.length} direct · {model.all.length} total team members — tap a member for details, +N expands their downline.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={expandAll} className="rounded-lg border border-purple-400/35 bg-purple-950/50 px-3 py-1.5 text-[11px] font-bold text-violet-200 transition hover:bg-purple-800/50 active:scale-[0.98]">Expand all</button>
                  <button type="button" onClick={collapseAll} className="rounded-lg border border-purple-400/35 bg-purple-950/50 px-3 py-1.5 text-[11px] font-bold text-slate-300 transition hover:bg-purple-800/50 active:scale-[0.98]">Collapse all</button>
                </div>
              </div>

              <div className="mx-auto mt-4 max-w-xs">
                <div className="rounded-2xl border border-violet-400/50 bg-gradient-to-b from-violet-500/20 to-purple-950/40 px-4 py-3 text-center shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-white text-xs font-black text-violet-950">
                    <MemberHumanIcon gender={overview?.user.gender} photoUrl={overview?.user.profilePhotoUrl} className="h-full w-full" />
                  </div>
                  <div className="mt-1.5 truncate text-sm font-black text-white">{rootLabel}</div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-violet-200">
                    You · Root{overview?.user.referralCode ? ` · ID ${overview.user.referralCode}` : ''}
                  </div>
                </div>
                <div className="mx-auto h-5 w-px bg-gradient-to-b from-violet-400/70 to-violet-400/70" aria-hidden="true" />
              </div>

              {model.directs.length === 0 ? (
                <div className="rixos-tile mt-4 rounded-2xl border-dashed px-4 py-5 text-center text-xs text-slate-500">
                  No direct members yet — share your referral code{overview?.user.referralCode ? ` (${overview.user.referralCode})` : ''} and your directs will appear here.
                </div>
              ) : (
                <div className="mt-2 grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {model.directs.map((d) => (
                    <div key={d.id} className="min-w-0">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest ${
                          model.legOf(d.id) === 'Left'
                            ? 'text-sky-300 border-sky-400/40 bg-sky-500/10'
                            : model.legOf(d.id) === 'Right'
                              ? 'text-violet-300 border-violet-400/40 bg-violet-500/10'
                              : 'text-violet-300 border-violet-400/40 bg-violet-500/10'
                        }`}>
                          {model.legOf(d.id) === 'Left' ? 'Left Leg' : model.legOf(d.id) === 'Right' ? 'Right Leg' : 'Placement Pending'}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {model.descendantCount(d.id) + 1} member(s) · ${formatUsdtDisplay(model.subtreeBusiness(d.id))}
                        </span>
                      </div>
                      {renderNode(d, 0)}
                    </div>
                  ))}
                </div>
              )}
            </section>

            </>)}
            {(view === 'direct') && (<>
            {/* Direct referrals */}
            <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" style={{ animationDelay: '225ms' }} aria-label="Direct referrals">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-widest text-violet-300">Direct Referrals</h2>
                  <p className="mt-0.5 text-[11px] text-slate-400">{model.directs.length} direct members · total investment</p>
                </div>
                <span className="text-[11px] text-slate-400">{filteredDirects.length} shown</span>
              </div>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  type="search"
                  value={directQuery}
                  onChange={(e) => setDirectQuery(e.target.value)}
                  placeholder="Search directs by name or ID…"
                  aria-label="Search direct referrals"
                  className="w-full flex-1 rounded-2xl border border-purple-400/30 bg-[#120d26] px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-violet-400"
                />
                <select
                  value={directStatus}
                  onChange={(e) => setDirectStatus(e.target.value as 'all' | 'active' | 'inactive')}
                  aria-label="Filter directs by status"
                  className="rounded-2xl border border-purple-400/30 bg-[#120d26] px-3 py-2.5 text-sm text-white outline-none focus:border-violet-400"
                >
                  <option value="all">All status</option>
                  <option value="active">Active only</option>
                  <option value="inactive">Inactive only</option>
                </select>
              </div>
              {filteredDirects.length === 0 ? (
                <div className="rixos-tile mt-4 rounded-2xl px-4 py-5 text-center">
                  <p className="text-sm font-bold text-white">No direct referrals match</p>
                  <p className="mt-1 text-xs text-slate-400">Try a different search or clear the status filter.</p>
                  <button type="button" onClick={() => { setDirectQuery(''); setDirectStatus('all'); }} className="mt-3 rounded-xl bg-gradient-to-r from-violet-600 to-violet-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/30 transition hover:brightness-110">Show All Directs</button>
                </div>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {filteredDirects.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(m)}
                        className="rixos-tile flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-left transition hover:border-violet-400/50 active:scale-[0.995]"
                        aria-label={`View ${m.username} details`}
                      >
                        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-xs font-black text-white ${m.isActive ? 'border-emerald-400/60 bg-[#2a1b4d]' : 'border-slate-500/50 bg-slate-700/60'}`}>
                          <MemberHumanIcon gender={m.gender} photoUrl={m.profilePhotoUrl} className="h-full w-full" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-white">{m.username}</span>
                            <span className={`rounded px-1.5 py-px text-[9px] font-black ${m.isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-500/25 text-slate-300'}`}>{m.isActive ? 'ACTIVE' : 'INACTIVE'}</span>
                            {model.legOf(m.id) && <span className="rounded bg-violet-500/20 px-1.5 py-px text-[9px] font-bold text-violet-200">{model.legOf(m.id) === 'Placement Pending' ? 'Placement Pending' : `${model.legOf(m.id)} Leg`}</span>}
                            <span className="rounded bg-purple-500/20 px-1.5 py-px text-[9px] font-bold text-purple-200">{m.rankName ?? `Rank #${m.differentialRankId}`}</span>
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-slate-400">
                            ID {m.referralCode} · Joined {new Date(m.createdAt).toLocaleDateString()}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-xs font-extrabold text-white">${formatUsdtDisplay(m.combinedInvestmentUsdt)}</span>
                          <span className="block text-[10px] text-slate-400">combined invest.</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            </>)}
            {(view === 'genealogy') && (<>
            {/* Binary genealogy */}
            <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" style={{ animationDelay: '90ms' }} aria-label="Binary genealogy">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold uppercase tracking-widest text-violet-300">Binary Genealogy</h2>
                <span className="text-[11px] text-slate-400">Tap a member card for details · +N expands branch</span>
              </div>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={expandAll} className="rounded-lg border border-purple-400/35 bg-purple-950/50 px-3 py-1.5 text-[11px] font-bold text-violet-200 transition hover:bg-purple-800/50 active:scale-[0.98]">Expand all</button>
                <button type="button" onClick={collapseAll} className="rounded-lg border border-purple-400/35 bg-purple-950/50 px-3 py-1.5 text-[11px] font-bold text-slate-300 transition hover:bg-purple-800/50 active:scale-[0.98]">Collapse all</button>
              </div>

              {/* Root */}
              <div className="mx-auto mt-4 max-w-xs">
                <div className="rounded-2xl border border-violet-400/50 bg-gradient-to-b from-violet-500/20 to-purple-950/40 px-4 py-3 text-center shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-white text-xs font-black text-violet-950">
                    <MemberHumanIcon gender={overview?.user.gender} photoUrl={overview?.user.profilePhotoUrl} className="h-full w-full" />
                  </div>
                  <div className="mt-1.5 truncate text-sm font-black text-white">{rootLabel}</div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-violet-200">You · Root</div>
                </div>
                <div className="mx-auto h-5 w-px bg-gradient-to-b from-violet-400/70 to-violet-400/70" aria-hidden="true" />
                <div className="relative mx-6 h-px bg-gradient-to-r from-sky-400/70 via-violet-400/70 to-violet-400/70" aria-hidden="true">
                  <span className="absolute left-0 top-0 h-4 w-px bg-sky-400/70" />
                  <span className="absolute right-0 top-0 h-4 w-px bg-violet-400/70" />
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                {[
                  { label: 'Left Leg', root: model.leftRoot, tone: 'text-sky-300 border-sky-400/40 bg-sky-500/10' },
                  { label: 'Right Leg', root: model.rightRoot, tone: 'text-violet-300 border-violet-400/40 bg-violet-500/10' },
                ].map((leg) => (
                  <div key={leg.label} className="min-w-0">
                    <div className="mb-2 flex items-center justify-between">
                      <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest ${leg.tone}`}>
                        {leg.label}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {leg.root
                          ? `${model.descendantCount(leg.root.id) + 1} member(s) · $${formatUsdtDisplay(leg.root.id === model.leftRoot?.id ? model.leftBusiness : model.rightBusiness)}`
                          : 'No direct here yet'}
                      </span>
                    </div>
                    {leg.root ? (
                      <div className="overflow-x-auto pb-1">
                        <div className="min-w-[260px]">{renderNode(leg.root, 0, 'placement')}</div>
                      </div>
                    ) : (
                      <div className="rixos-tile rounded-2xl border-dashed px-4 py-5 text-center text-xs text-slate-500">
                        None placed yet — a direct who chooses this side at registration will appear here.
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {model.additionalDirects.length > 0 && (
                <div className="mt-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full border border-violet-400/40 bg-violet-500/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-violet-300">Placement Pending</span>
                    <span className="text-[11px] text-slate-400">
                      {model.additionalDirects.length} direct(s) without a confirmed Left/Right placement · ${formatUsdtDisplay(model.additionalBusiness)} business — shown separately, never auto-assigned to a leg.
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                    {model.additionalDirects.map((d) => (
                      <div key={d.id} className="min-w-0">
                        {renderNode(d, 0, 'placement')}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            </>)}
            {(view === 'business') && (<>
            {/* Left / Right business analytics */}
            <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" style={{ animationDelay: '180ms' }} aria-label="Leg business analytics">
              <h2 className="text-sm font-bold uppercase tracking-widest text-violet-300">Left vs Right Business</h2>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Binary team business from sponsor tree — separate from Differential First/Second leg qualification.
              </p>
              <div className="mt-4 space-y-4">
                {[
                  { label: 'Left Leg Business', value: model.leftBusiness, bar: 'bg-gradient-to-r from-sky-500 to-blue-500', text: 'text-sky-300' },
                  { label: 'Right Leg Business', value: model.rightBusiness, bar: 'bg-gradient-to-r from-violet-500 to-indigo-400', text: 'text-violet-300' },
                ].map((row, i) => (
                  <div key={row.label}>
                    <div className="mb-1.5 flex items-baseline justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-widest text-slate-300">{row.label} <span className="text-slate-500">· {(i === 0 ? model.leftSharePct : model.rightSharePct).toFixed(1)}% of leg business</span></span>
                      <AnimatedMoney value={row.value} />
                    </div>
                    <div className="h-3.5 overflow-hidden rounded-full bg-purple-950/70">
                      <AnimatedBar
                        pct={i === 0 ? model.leftSharePct : model.rightSharePct}
                        className={row.bar}
                        delayMs={i * 140}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
                <div className="rixos-tile rounded-2xl px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wide text-slate-400">Total Team Business</div>
                  <div className="mt-0.5 text-sm font-extrabold text-white">
                    <AnimatedMoney value={model.totalBusiness} />
                  </div>
                </div>
                <div className="rixos-tile rounded-2xl px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wide text-slate-400">Matching Business</div>
                  <div className="mt-0.5 text-sm font-extrabold text-violet-300">
                    <AnimatedMoney value={model.matchingBusiness} />
                  </div>
                </div>
                <div className="rixos-tile rounded-2xl px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wide text-slate-400">Balance Gap</div>
                  <div className="mt-0.5 text-sm font-extrabold text-sky-300">
                    <AnimatedMoney value={String(Math.abs(Number(model.leftBusiness) - Number(model.rightBusiness)))} />
                  </div>
                </div>
              </div>
            </section>

            </>)}
            {(view === 'business' || view === 'total') && (<>
            {/* Volume by generation level (backend level aggregates) */}
            {data && data.levels.length > 0 && (
              <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" aria-label="Team volume by level" style={{ animationDelay: '200ms' }}>
                <h2 className="text-sm font-bold uppercase tracking-widest text-violet-300">Team Volume by Level</h2>
                <p className="mt-0.5 text-[11px] text-slate-400">Members and combined investment at each generation level.</p>
                <div className="mt-3 space-y-2">
                  {data.levels.map((lvl) => {
                    const maxCount = Math.max(...data.levels.map((l) => l.count), 1);
                    return (
                      <div key={lvl.level} className="flex items-center gap-2.5 text-[11px]">
                        <span className="w-8 shrink-0 font-bold text-slate-300">L{lvl.level}</span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-purple-950/70">
                          <AnimatedBar pct={(lvl.count / maxCount) * 100} className="bg-gradient-to-r from-violet-500 via-violet-500 to-violet-400" delayMs={lvl.level * 60} />
                        </div>
                        <span className="w-20 shrink-0 text-right text-slate-300">{lvl.count} member{lvl.count === 1 ? '' : 's'}</span>
                        <span className="hidden w-28 shrink-0 text-right font-semibold text-white sm:block">${formatUsdtDisplay(lvl.combinedInvestmentUsdt)}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            </>)}
            {(view === 'downline') && (<>
            {/* Search + filters */}
            <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" style={{ animationDelay: '270ms' }} aria-label="Members list">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold uppercase tracking-widest text-violet-300">Team Members</h2>
                <span className="text-[11px] text-slate-400">
                  {filteredMembers.length} shown
                </span>
              </div>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by username, member ID or referral code…"
                aria-label="Search members"
                className="mt-3 w-full rounded-2xl border border-purple-400/30 bg-[#120d26] px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-violet-400"
              />
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Member filters">
                {FILTERS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    role="tab"
                    aria-selected={filter === f.key}
                    onClick={() => setFilter(f.key)}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition active:scale-[0.98] ${
                      filter === f.key
                        ? 'bg-white text-[#17102c] shadow-[0_8px_20px_rgba(0,0,0,0.35)]'
                        : 'border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {f.label}{filterCounts ? ` (${filterCounts[f.key]})` : ''}
                  </button>
                ))}
              </div>

              {filteredMembers.length === 0 ? (
                <div className="rixos-tile mt-4 rounded-2xl px-4 py-6 text-center">
                  <p className="text-sm font-bold text-white">No members match this filter</p>
                  <p className="mt-1 text-xs text-slate-400">Try a different search or clear the filter.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('all');
                      setQuery('');
                    }}
                    className="mt-3 rounded-xl bg-gradient-to-r from-violet-600 to-violet-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/30 transition hover:brightness-110"
                  >
                    Show All Members
                  </button>
                </div>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {filteredMembers.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(m)}
                        className="rixos-tile flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-left transition hover:border-violet-400/50 active:scale-[0.995]"
                        aria-label={`View ${m.username} details`}
                      >
                        <span
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-xs font-black text-white ${
                            m.isActive
                              ? 'border-emerald-400/60 bg-[#2a1b4d]'
                              : 'border-slate-500/50 bg-slate-700/60'
                          }`}
                        >
                          <MemberHumanIcon gender={m.gender} photoUrl={m.profilePhotoUrl} className="h-full w-full" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-bold text-white">{m.username}</span>
                            <span className={`rounded px-1.5 py-px text-[9px] font-black ${m.isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-500/25 text-slate-300'}`}>
                              {m.isActive ? 'ACTIVE' : 'INACTIVE'}
                            </span>
                            <span className="rounded bg-purple-500/20 px-1.5 py-px text-[9px] font-bold text-purple-200">L{m.level}</span>
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-slate-400">
                            ID {m.referralCode} · Joined {new Date(m.createdAt).toLocaleDateString()}
                            {m.level === 1 ? ' · Direct' : ''}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-xs font-extrabold text-white">${formatUsdtDisplay(m.combinedInvestmentUsdt)}</span>
                          <span className="block text-[10px] text-slate-400">investment</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            </>)}
{(view === 'levels' || view === 'total') && data && (
            <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" aria-label="Level team">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-widest text-violet-300">Level Team</h2>
                  <p className="mt-0.5 text-[11px] text-slate-400">Members grouped by generation level — {model?.all.length ?? 0} total in network</p>
                </div>
                <span className="rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  {data.unlockedGenerationLevels} / 21 unlocked
                </span>
              </div>
              {view === 'levels' && (
                <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filter by level">
                  <button
                    type="button"
                    onClick={() => setLevelFilter('all')}
                    aria-pressed={levelFilter === 'all'}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold transition active:scale-[0.98] ${levelFilter === 'all' ? 'bg-white text-[#17102c] shadow-[0_8px_20px_rgba(0,0,0,0.35)]' : 'border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'}`}
                  >
                    All Levels
                  </button>
                  {data.levels.map((lvl) => (
                    <button
                      key={lvl.level}
                      type="button"
                      onClick={() => setLevelFilter(lvl.level)}
                      aria-pressed={levelFilter === lvl.level}
                      className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold transition active:scale-[0.98] ${levelFilter === lvl.level ? 'bg-white text-[#17102c] shadow-[0_8px_20px_rgba(0,0,0,0.35)]' : 'border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'}`}
                    >
                      L{lvl.level} · {lvl.count}
                    </button>
                  ))}
                </div>
              )}
              <div className="mt-3 space-y-3">
                {data.levels
                  .filter((lvl) => view === 'total' || levelFilter === 'all' || levelFilter === lvl.level)
                  .map((lvl) => (
                    <div key={lvl.level} className="overflow-hidden rounded-2xl border border-purple-400/20">
                      <div className="flex items-center justify-between gap-2 bg-purple-950/60 px-3.5 py-2">
                        <span className="text-xs font-black text-white">Level {lvl.level}</span>
                        <span className="text-[11px] font-semibold text-slate-300">{lvl.count} member{lvl.count === 1 ? '' : 's'} · ${formatUsdtDisplay(lvl.combinedInvestmentUsdt)}</span>
                      </div>
                      <div className="divide-y divide-white/5 bg-black/30">
                        {lvl.members.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setSelected({ ...m, level: lvl.level })}
                            className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-purple-500/10 active:scale-[0.995]"
                            aria-label={`View ${m.username} details`}
                          >
                            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-[10px] font-black text-white ${m.isActive ? 'border-emerald-400/60 bg-[#2a1b4d]' : 'border-slate-500/50 bg-slate-700/60'}`}>
                              <MemberHumanIcon gender={m.gender} photoUrl={m.profilePhotoUrl} className="h-full w-full" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-bold text-white">{m.username}</span>
                              <span className="block truncate text-[10px] text-slate-400">ID {m.referralCode}{m.rankName ? ` · ${m.rankName}` : ''}</span>
                            </span>
                            <span className="shrink-0 text-right">
                              <span className="block text-xs font-extrabold text-white">${formatUsdtDisplay(m.combinedInvestmentUsdt)}</span>
                              <span className={`text-[9px] font-bold uppercase ${m.isActive ? 'text-emerald-300' : 'text-slate-500'}`}>{m.isActive ? 'Active' : 'Inactive'}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                {data.levels.filter((lvl) => view === 'total' || levelFilter === 'all' || levelFilter === lvl.level).length === 0 && (
                  <p className="rounded-2xl border border-dashed border-purple-400/30 px-4 py-6 text-center text-xs text-slate-400">No members at this level yet.</p>
                )}
              </div>
            </section>
          )}

          {view === 'today' && (
            <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" aria-label="Today's business">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-widest text-violet-300">Today&apos;s Business</h2>
                  <p className="mt-0.5 text-[11px] text-slate-400">New members who joined your network today (UTC)</p>
                </div>
                <span className="rounded-full border border-sky-400/40 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                  {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2.5">
                <div className="rixos-tile rounded-2xl px-3 py-3 text-center">
                  <div className="text-lg font-black text-white">{todayMembers.length}</div>
                  <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Joined Today</div>
                </div>
                <div className="rixos-tile rounded-2xl px-3 py-3 text-center">
                  <div className="truncate text-lg font-black text-emerald-300">${formatUsdtDisplay(todayInvestmentUsdt)}</div>
                  <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Investment Today</div>
                </div>
                <div className="rixos-tile rounded-2xl px-3 py-3 text-center">
                  <div className="text-lg font-black text-white">{todayActiveCount}</div>
                  <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Active Today</div>
                </div>
              </div>
              {todayMembers.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-purple-400/30 px-4 py-8 text-center">
                  <p className="text-sm font-bold text-white">No new members today yet</p>
                  <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-slate-400">When someone joins through your referral link, they will appear here instantly with their joining time and investment.</p>
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  {todayMembers.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelected(m)}
                      className="rixos-tile flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-left transition hover:border-sky-400/50 active:scale-[0.995]"
                      aria-label={`View ${m.username} details`}
                    >
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-[11px] font-black text-white ${m.isActive ? 'border-emerald-400/60 bg-[#2a1b4d]' : 'border-slate-500/50 bg-slate-700/60'}`}>
                        <MemberHumanIcon gender={m.gender} photoUrl={m.profilePhotoUrl} className="h-full w-full" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-white">{m.username}</span>
                        <span className="block truncate text-[11px] text-slate-400">
                          ID {m.referralCode} · L{m.level} · {new Date(m.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                          {m.level === 1 ? ' · Direct' : ''}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-xs font-extrabold text-white">${formatUsdtDisplay(m.combinedInvestmentUsdt)}</span>
                        <span className={`text-[9px] font-bold uppercase ${m.isActive ? 'text-emerald-300' : 'text-slate-500'}`}>{m.isActive ? 'Active' : 'Inactive'}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

                      {(view === 'overview' || view === 'levels') && (<>
            {/* Generation unlock strip */}
            {data && (
              <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" style={{ animationDelay: '360ms' }} aria-label="Generation unlocks">
                <h2 className="text-sm font-bold text-white">Generation Level Unlocks</h2>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {Array.from({ length: 21 }, (_, i) => i + 1).map((lvl) => (
                    <span
                      key={lvl}
                      className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                        lvl <= data.unlockedGenerationLevels
                          ? 'bg-white text-[#17102c] shadow-[0_8px_20px_rgba(0,0,0,0.35)]'
                          : 'border border-purple-500/30 bg-purple-950/40 text-slate-500'
                      }`}
                    >
                      L{lvl}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  Levels up to {data.unlockedGenerationLevels} are unlocked by your {data.activeDirectCount} active direct(s) — 2
                  levels per active direct, all 21 at 10+.
                </p>
              </section>
            )}
            </>)}
          </>
        )}

        {/* Member detail sheet */}
        {selected && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#060312]/80 backdrop-blur-md sm:items-center" role="dialog" aria-modal="true" aria-label={`${selected.username} details`} onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}>
            <div className="rixos-popup-in max-h-[88vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-violet-400/40 bg-gradient-to-b from-[#1d1136] to-[#0b071a] p-5 shadow-2xl shadow-violet-500/25 sm:rounded-3xl">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full border border-violet-400/50 bg-[#2a1b4d] text-sm font-black text-white">
                    <MemberHumanIcon gender={selected.gender} photoUrl={selected.profilePhotoUrl} className="h-full w-full" />
                  </span>
                  <div>
                    <div className="text-base font-black text-white">{selected.username}</div>
                    <div className="text-[11px] text-slate-400">ID {selected.referralCode} · Level {selected.level}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Close member details"
                  className="rounded-full border border-purple-400/40 bg-purple-950/60 px-2.5 py-1 text-xs font-bold text-white transition hover:bg-purple-800/60"
                >
                  ✕
                </button>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                {[
                  ['Status', selected.isActive ? 'Active' : 'Inactive'],
                  ['Working', selected.isWorking ? 'Working' : 'Non-Working'],
                  ['Rank', selected.rankName ? `${selected.rankName} (#${selected.differentialRankId})` : `Rank #${selected.differentialRankId}`],
                  ['Sponsor', sponsorOf(selected)?.username ?? (selected.sponsorId === data?.rootUserId ? rootLabel : '—')],
                  ['Joined', new Date(selected.createdAt).toLocaleDateString()],
                  ['Active Directs', String(selected.activeDirectCount)],
                  ['Investment', `$${formatUsdtDisplay(selected.combinedInvestmentUsdt)} USDT`],
                  ['Team Business (subtree)', `$${formatUsdtDisplay((model?.subtreeBusiness(selected.id) ?? '0'))} USDT`],
                  ['Binary Leg', model?.legOf(selected.id) ?? 'Placement Pending / —'],
                  ['Placement Parent', (() => { const pid = model?.placementParentOf(selected); return pid ? (model?.byId.get(pid)?.username ?? (pid === data?.rootUserId ? rootLabel : pid.slice(0, 8))) : 'Not placed yet'; })()],
                  ['Placement Side', selected.placementSide ?? 'Not set — Placement Pending'],
                  ['Subtree Members', String((model?.descendantCount(selected.id) ?? 0) + 1)],
                ].map(([k, v]) => (
                  <div key={k} className="rixos-tile rounded-xl px-3 py-2.5">
                    <dt className="text-[10px] uppercase tracking-wide text-slate-400">{k}</dt>
                    <dd className="mt-0.5 break-all font-semibold text-white">{v}</dd>
                  </div>
                ))}
              </dl>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="mt-4 w-full rounded-2xl bg-gradient-to-r from-violet-600 to-violet-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-violet-600/30 transition hover:brightness-110"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </PortalShell>
  );
}

export default function MemberTeamPage() {
  return (
    <Suspense fallback={<div className="p-6 text-center text-sm text-slate-400">Loading team…</div>}>
      <MemberTeamPageContent />
    </Suspense>
  );
}
