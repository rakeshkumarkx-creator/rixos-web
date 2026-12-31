'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import {
  apiFetch,
  AuthUser,
  clearAccessToken,
  clearCachedSessionUser,
  exitViewAsSession,
  getCachedSessionUser,
  logoutSession,
  setCachedSessionUser,
  isAdminRole,
} from '@/lib/api';

interface PortalShellProps {
  children: React.ReactNode;
  requireAdmin?: boolean;
}

interface NavItem {
  href: string;
  label: string;
  icon: string;
}

interface NavGroup {
  id: string;
  label: string;
  icon: string;
  items: NavItem[];
}

interface NotifActivity {
  id: string;
  title: string;
  subtitle: string;
  amountLabel: string | null;
  href: string;
  at: number;
}

// Speed: every page mounts its own PortalShell, so without this cache each
// navigation re-verified the session (/auth/me) and blocked rendering on it
// with a blank "Verifying session" screen. Now /auth/me is called ONCE per
// signed-in tab session: the result lives in sessionStorage (see lib/api)
// and is reused instantly on every later page — no re-check, no blank
// screen. Logout, a 401, and View-As switches clear it (see lib/api).
let cachedMeUser: AuthUser | null =
  typeof window !== 'undefined' ? getCachedSessionUser() : null;
let cachedMePromise: Promise<AuthUser> | null = null;
function loadMeOnce(): Promise<AuthUser> {
  if (cachedMeUser) return Promise.resolve(cachedMeUser);
  if (!cachedMePromise) {
    cachedMePromise = apiFetch<AuthUser>('/auth/me')
      .then((u) => {
        cachedMeUser = u;
        setCachedSessionUser(u);
        return u;
      })
      .catch((err: unknown) => {
        cachedMePromise = null;
        cachedMeUser = null;
        throw err;
      });
  }
  return cachedMePromise;
}
function clearMeCache() {
  cachedMeUser = null;
  cachedMePromise = null;
  notifCache = null;
  clearCachedSessionUser();
}

interface NotifCache {
  at: number;
  photoUrl: string | null;
  announcement: string | null;
  acts: NotifActivity[];
}
let notifCache: NotifCache | null = null;
const NOTIF_CACHE_MS = 60_000;

const NOTIF_INCOME_LABELS: Record<string, string> = {
  PERSONAL_ROI: 'Personal ROI',
  DIRECT_REFERRAL: 'Direct Referral',
  GENERATION_LEVEL: 'Generation Level',
  EXCELLENCE_AWARD: 'Excellence Award',
  TEAM_BUSINESS_REWARD: 'Team Business Reward',
  DIFFERENTIAL_INCOME: 'Differential Income',
  SAME_RANK_EXTRA_20: 'Same Rank Extra',
  CHAMPION_POOL_PAYOUT: 'Champion Pool Payout',
};

const NOTIF_INCOME_HREFS: Record<string, string> = {
  PERSONAL_ROI: '/dashboard/income/roi',
  DIRECT_REFERRAL: '/dashboard/income/direct',
  GENERATION_LEVEL: '/dashboard/income/level',
  EXCELLENCE_AWARD: '/dashboard/income/excellence',
  TEAM_BUSINESS_REWARD: '/dashboard/income/team-reward',
  DIFFERENTIAL_INCOME: '/dashboard/income/differential',
  SAME_RANK_EXTRA_20: '/dashboard/income/same-rank',
  CHAMPION_POOL_PAYOUT: '/dashboard/income/champion-pool',
};

const MEMBER_GROUPS: NavGroup[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: 'grid',
    items: [{ href: '/dashboard', label: 'Home Dashboard', icon: 'home' }],
  },
  {
    id: 'account',
    label: 'Account',
    icon: 'user',
    items: [
      { href: '/dashboard/profile', label: 'My Profile', icon: 'user' },
      { href: '/dashboard/profile#edit-profile', label: 'Payout Wallet Address', icon: 'wallet' },
      { href: '/dashboard/profile', label: 'KYC Verification', icon: 'idcard' },
      { href: '/dashboard/profile#change-password', label: 'Security (Password & 2FA)', icon: 'lock' },
      { href: '/forgot-password', label: 'Forgot Password', icon: 'lock' },
      { href: '/dashboard/profile#transaction-password', label: 'Transaction Password', icon: 'shield' },
      { href: '/dashboard/profile#edit-profile', label: 'Account Settings', icon: 'sliders' },
    ],
  },
  {
    id: 'wallet',
    label: 'Wallet',
    icon: 'wallet',
    items: [
      { href: '/dashboard/wallets/deposit', label: 'Deposit', icon: 'up' },
      { href: '/dashboard/wallets/withdraw', label: 'Withdrawal', icon: 'down' },
      { href: '/dashboard/wallets', label: 'Wallet Balance', icon: 'wallet' },
      { href: '/dashboard/wallets#wallet-history', label: 'Transaction History', icon: 'clock' },
      { href: '/dashboard/wallets#wallet-deposit-history', label: 'Deposit History', icon: 'up' },
    ],
  },
  {
    id: 'investment',
    label: 'Investment',
    icon: 'target',
    items: [
      { href: '/dashboard/packages', label: 'Buy Package', icon: 'target' },
      { href: '/dashboard/packages', label: 'My Investments', icon: 'layers' },
      { href: '/dashboard/income/roi', label: 'ROI Earnings', icon: 'chart' },
      { href: '/dashboard#daily-roi-spin', label: 'Daily ROI Spin', icon: 'clock' },
      { href: '/dashboard/packages', label: 'Upgrade Package', icon: 'up' },
    ],
  },
  {
    id: 'network',
    label: 'My Network',
    icon: 'users',
    items: [
      { href: '/dashboard#referral', label: 'Invite & Refer', icon: 'share' },
      { href: '/dashboard/team?view=direct', label: 'Direct Referrals', icon: 'user' },
      { href: '/dashboard/team?view=downline', label: 'Team / Downline', icon: 'users' },
      { href: '/dashboard/team?view=levels', label: 'Level Team', icon: 'layers' },
      { href: '/dashboard/team?view=genealogy', label: 'Genealogy (Tree View)', icon: 'share' },
      { href: '/dashboard/team?view=business', label: 'Team Business', icon: 'briefcase' },
      { href: '/dashboard/team?view=today', label: "Today's Business", icon: 'chart' },
      { href: '/dashboard/team?view=total', label: 'Total Business', icon: 'chart' },
    ],
  },
  {
    id: 'income',
    label: 'Income',
    icon: 'chart',
    items: [
      { href: '/dashboard/income', label: 'Income Overview', icon: 'chart' },
      { href: '/differential', label: 'Differential Income', icon: 'target' },
      { href: '/dashboard/income/direct', label: 'Direct Income', icon: 'user' },
      { href: '/dashboard/income/level', label: 'Generation Income', icon: 'layers' },
      { href: '/dashboard/income/same-rank', label: 'Same Rank Extra', icon: 'award' },
      { href: '/dashboard/income/excellence', label: 'Excellence Income', icon: 'trophy' },
      { href: '/dashboard/team-rewards', label: 'Team Business Reward', icon: 'briefcase' },
      { href: '/dashboard/income/roi', label: 'Daily ROI Income', icon: 'clock' },
      { href: '/champion-pool', label: 'Leadership Champion Pool', icon: 'trophy' },
    ],
  },
  {
    id: 'rank',
    label: 'Rank & Rewards',
    icon: 'award',
    items: [
      { href: '/dashboard/profile', label: 'My Rank', icon: 'award' },
      { href: '/dashboard/team-rewards', label: 'Rewards', icon: 'trophy' },
    ],
  },
  {
    id: 'champion-pool',
    label: 'Champion Pool',
    icon: 'trophy',
    items: [{ href: '/champion-pool', label: 'Leadership Champion Pool', icon: 'trophy' }],
  },
  {
    id: 'leadership',
    label: 'Leadership',
    icon: 'award',
    items: [{ href: '/dashboard/leadership', label: 'Our Leadership', icon: 'award' }],
  },
  {
    id: 'game',
    label: 'Game Zone',
    icon: 'game',
    items: [
      { href: '/dashboard/game-zone', label: 'All Games', icon: 'game' },
      { href: '/dashboard/game-zone', label: 'Game History', icon: 'clock' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: 'reports',
    items: [
      { href: '/dashboard/income', label: 'Income Report', icon: 'reports' },
      { href: '/dashboard/packages', label: 'Investment Report', icon: 'target' },
      { href: '/dashboard/wallets#wallet-history', label: 'Withdrawal Report', icon: 'down' },
      { href: '/dashboard/team', label: 'Business Report', icon: 'briefcase' },
    ],
  },
  {
    id: 'support',
    label: 'Support',
    icon: 'shield',
    items: [
      { href: '/dashboard/profile', label: 'Help & Support', icon: 'headset' },
      { href: '/dashboard/profile', label: 'Contact Support', icon: 'share' },
    ],
  },
];

const ADMIN_GROUPS: NavGroup[] = [
  {
    id: 'admin-home',
    label: 'Control Room',
    icon: 'grid',
    items: [{ href: '/admin', label: 'Control Room', icon: 'grid' }],
  },
  {
    id: 'admin-members',
    label: 'Members',
    icon: 'users',
    items: [
      { href: '/admin/members', label: 'Members', icon: 'users' },
      { href: '/admin/account-control', label: 'Block Control', icon: 'lock' },
      { href: '/admin/wallet-address', label: 'Wallet Addresses', icon: 'wallet' },
    ],
  },
  {
    id: 'admin-money',
    label: 'Money & Income',
    icon: 'wallet',
    items: [
      { href: '/admin/finance', label: 'Deposits & Payouts', icon: 'wallet' },
      { href: '/admin/reports', label: 'Reports', icon: 'reports' },
      { href: '/admin/income', label: 'Income', icon: 'chart' },
      { href: '/admin/champion-pool', label: 'Champion Pool', icon: 'trophy' },
    ],
  },
  {
    id: 'admin-system',
    label: 'System',
    icon: 'sliders',
    items: [
      { href: '/admin/settings', label: 'Plan & Rates', icon: 'sliders' },
      { href: '/admin/support', label: 'Support Tickets', icon: 'headset' },
      { href: '/admin/audit-logs', label: 'Activity Record', icon: 'reports' },
    ],
  },
];

const ICONS: Record<string, string> = {
  grid: 'M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z',
  home: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7h-6v7H4a1 1 0 0 1-1-1V10Z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  game: 'M6 12h4m-2-2v4m7-3h.01M18 13h.01M17.3 5H6.7a4.7 4.7 0 0 0-4.6 5.6L3 17a2 2 0 0 0 3.4 1.3L8 16h8l1.6 2.3A2 2 0 0 0 21 17l.9-6.4A4.7 4.7 0 0 0 17.3 5Z',
  wallet: 'M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2Zm13 6h.01',
  chart: 'M3 17l6-6 4 4 8-8m0 0h-5m5 0v5',
  reports: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  user: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  target: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-6a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  layers: 'M12 2 2 7l10 5 10-5-10-5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  award: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12Zm-3 0-1 7 4-2 4 2-1-7',
  trophy: 'M6 9H4.5a2.5 2.5 0 0 1 0-5H6m12 5h1.5a2.5 2.5 0 0 0 0-5H18M6 4h12v6a6 6 0 0 1-12 0V4Zm6 12v4m-4 0h8',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z',
  sliders: 'M4 21v-7m0-4V3m8 18v-9m0-4V3m8 18v-5m0-4V3M1 14h6m2-6h6m2 8h6',
  idcard: 'M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm4 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm-2 5c.6-1.6 2-2.5 4-2.5s3.4.9 4 2.5m4-5.5h4m-4 3h4m-4 3h2.5',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3m-12 0h14v10H5V11Zm7 4v3',
  clock: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v4l3 2',
  up: 'M12 19V5m-6 6 6-6 6 6',
  down: 'M12 5v14m6-6-6 6-6-6',
  share: 'M12 3v7m0 0-3.5-3.5M12 10l3.5-3.5M5 12v8h14v-8',
  briefcase: 'M3 8h18v12H3zM9 8V5h6v3m-9 5h12',
  headset: 'M4 13a8 8 0 0 1 16 0m-12 0v3a2 2 0 0 0 2 2h1m6-5v3a2 2 0 0 1-2 2h-1m-9-6v6m6-6v6',
};

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name] ?? ICONS.grid} />
    </svg>
  );
}

function NavAccordion({
  groups,
  pathname,
  onNavigate,
  defaultOpen = false,
}: {
  groups: NavGroup[];
  pathname: string;
  onNavigate?: () => void;
  defaultOpen?: boolean;
}) {
  const baseOf = (href: string) => href.split('#')[0].split('?')[0];
  const flat = groups.flatMap((g) => g.items);
  const activeItem = flat.find((i) => i.href === pathname) ?? flat.find((i) => baseOf(i.href) === pathname);
  const [openIds, setOpenIds] = useState<Set<string>>(() =>
    defaultOpen ? new Set(groups.map((g) => g.id)) : new Set(),
  );

  useEffect(() => {
    if (!activeItem) return;
    const group = groups.find((g) => g.items.some((i) => i.href === activeItem.href));
    if (group) {
      setOpenIds((prev) => {
        if (prev.has(group.id)) return prev;
        const next = new Set(prev);
        next.add(group.id);
        return next;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const toggle = (id: string) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Admin menu (refined grouped layout, like before): small clean section
  // labels with every page as its own full-width row underneath — always
  // expanded, nothing hidden, no indentation nesting or collapse buttons.
  if (defaultOpen) {
    const renderItem = (item: NavItem) => {
      const active = item === activeItem;
      return (
        <Link
          key={`${item.href}-${item.label}`}
          href={item.href}
          onClick={onNavigate}
          aria-current={active ? 'page' : undefined}
          className={`group flex min-h-11 items-center gap-3 rounded-2xl border px-3 py-2.5 text-sm font-semibold transition active:scale-[0.99] ${
            active
              ? 'border-violet-400/60 bg-gradient-to-r from-violet-600 via-purple-600 to-violet-600 text-white shadow-lg shadow-purple-500/35'
              : 'border-white/10 bg-[#0d0d13] text-slate-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-purple-400/40 hover:text-white'
          }`}
        >
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${active ? 'bg-white/20 text-white' : 'bg-gradient-to-br from-violet-500 to-violet-600 text-white shadow-md shadow-purple-600/40'}`}>
            <Icon name={item.icon} size={15} />
          </span>
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          <span className={active ? 'text-white' : 'text-slate-500'}>&rsaquo;</span>
        </Link>
      );
    };
    return (
      <nav className="nav-scroll min-h-0 flex-1 overflow-y-auto pb-1 pr-1" aria-label="Portal navigation">
        {groups.map((group, gi) => (
          <div key={group.id} className={gi === 0 ? '' : 'mt-4'}>
            {group.items.length > 1 && (
              <div className="mb-1.5 flex items-center gap-2 px-1">
                <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-500">{group.label}</span>
                <span className="h-px flex-1 bg-white/[0.07]" />
              </div>
            )}
            <div className="space-y-1.5">{group.items.map(renderItem)}</div>
          </div>
        ))}
      </nav>
    );
  }

  return (
    <nav className="nav-scroll min-h-0 flex-1 space-y-1 overflow-y-auto pb-1 pr-1" aria-label="Portal navigation">
      {groups.map((group) => {
        const single = group.items.length === 1;
        // Admin menu: always fully expanded long list — nothing hidden, easy to find.
        const alwaysOpen = defaultOpen;
        const open = single || alwaysOpen || openIds.has(group.id);
        const groupActive = group.items.some((i) => i === activeItem);
        const headerCls = `flex w-full items-center justify-between gap-2 rounded-full border px-2.5 py-1 text-left transition ${
          groupActive && !open
            ? 'border-violet-400/60 bg-gradient-to-r from-violet-600/80 to-violet-600/70 text-white shadow-lg shadow-purple-500/30'
            : 'border-white/10 bg-[#0d0d13] text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-purple-400/40'
        }`;
        const headerInner = (
          <>
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-violet-600 text-white shadow-md shadow-purple-600/40">
                <Icon name={group.icon} size={14} />
              </span>
              <span className="truncate text-xs font-bold">{group.label}</span>
            </span>
            {!single && !alwaysOpen && (
              <svg
                viewBox="0 0 24 24"
                className={`h-4 w-4 shrink-0 text-violet-300 transition-transform duration-300 ${open ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            )}
          </>
        );

        return (
          <div key={group.id}>
            {single ? (
              <Link href={group.items[0].href} onClick={onNavigate} className={headerCls} aria-current={groupActive ? 'page' : undefined}>
                {headerInner}
              </Link>
            ) : alwaysOpen ? (
              <div className={headerCls} aria-hidden="true">{headerInner}</div>
            ) : (
              <button type="button" onClick={() => toggle(group.id)} aria-expanded={open} className={headerCls}>
                {headerInner}
              </button>
            )}
            {!single && (
              <div
                className={`grid transition-all duration-300 ease-out ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
              >
                <div className="overflow-hidden">
                  <div className="relative ml-5 space-y-1 border-l border-dashed border-purple-400/30 py-2 pl-4">
                    {group.items.map((item) => {
                      const active = item === activeItem;
                      return (
                        <Link
                          key={`${item.href}-${item.label}`}
                          href={item.href}
                          onClick={onNavigate}
                          aria-current={active ? 'page' : undefined}
                          className={`group flex min-h-10 items-center gap-2.5 rounded-full px-2.5 py-2 text-[13px] font-semibold transition active:scale-[0.99] ${
                            active
                              ? 'bg-gradient-to-r from-violet-600 via-purple-600 to-violet-600 text-white shadow-lg shadow-purple-500/35'
                              : 'text-slate-300 hover:bg-purple-500/15 hover:text-white'
                          }`}
                        >
                          <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${active ? 'bg-white/20 text-white' : 'bg-purple-500/20 text-violet-300'}`}>
                            <Icon name={item.icon} size={11} />
                          </span>
                          <span className="min-w-0 flex-1 truncate">{item.label}</span>
                          <span className={active ? 'text-white' : 'text-slate-500'}>&rsaquo;</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

export default function PortalShell({ children, requireAdmin = false }: PortalShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const realMoneyEnabled = isRealMoneyOperationsEnabled();

  const [user, setUser] = useState<AuthUser | null>(() => cachedMeUser);
  const [authChecked, setAuthChecked] = useState(() => Boolean(cachedMeUser));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuQuery, setMenuQuery] = useState('');
  const [menuSearchFocus, setMenuSearchFocus] = useState(false);
  const dockRef = useRef<HTMLDivElement>(null);
  const [headerHidden, setHeaderHidden] = useState(false);
  const lastScrollYRef = useRef(0);

  // Hide the top bar while scrolling down (more reading space); bring it
  // back as soon as the user scrolls up or returns near the top.
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const last = lastScrollYRef.current;
      if (y > 140 && y > last + 8) setHeaderHidden(true);
      else if (y < last - 4 || y <= 140) setHeaderHidden(false);
      lastScrollYRef.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!bellOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBellOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [bellOpen]);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [notifAnnouncement, setNotifAnnouncement] = useState<string | null>(null);
  const [notifActivities, setNotifActivities] = useState<NotifActivity[]>([]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('rixos-theme');
      if (saved === 'light' || saved === 'dark') setTheme(saved);
    } catch {
      // storage unavailable — dark default
    }
  }, []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.dataset.theme = next === 'light' ? 'light' : '';
    try {
      window.localStorage.setItem('rixos-theme', next);
    } catch {
      // ignore storage failures
    }
  };

  useEffect(() => {
    if (!authChecked || !user) return;
    // Speed: reuse a fresh cached result instead of refetching on every page.
    if (notifCache && Date.now() - notifCache.at < NOTIF_CACHE_MS) {
      setPhotoUrl(notifCache.photoUrl);
      setNotifAnnouncement(notifCache.announcement);
      setNotifActivities(notifCache.acts);
      return;
    }
    let cancelled = false;
    let timer: number | undefined;
    const run = async () => {
      let hasInvestment = false;
      let photoUrlNow: string | null = null;
      let announcementNow: string | null = null;
      try {
        const overview = await apiFetch<{
          user?: { profilePhotoUrl?: string | null; combinedInvestmentUsdt?: string | number | null };
          announcementBanner?: string | null;
        }>('/members/overview');
        if (cancelled) return;
        photoUrlNow = overview.user?.profilePhotoUrl ?? null;
        announcementNow = overview.announcementBanner ?? null;
        setPhotoUrl(photoUrlNow);
        setNotifAnnouncement(announcementNow);
        hasInvestment = Number.parseFloat(String(overview.user?.combinedInvestmentUsdt ?? '0')) > 0;
      } catch {
        // notifications are best-effort; silence keeps shell usable offline
      }
      try {
        const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
        const fmtUsdt = (v: string) =>
          `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`;
        const [incomeTxs, deposits, withdrawals, pkgData] = await Promise.all([
          hasInvestment
            ? apiFetch<Array<{
                id: string;
                incomeType: string;
                incomeAmount: string;
                entryStatus: string;
                transactionDate: string;
                downlineUsername: string | null;
                downlineReferralCode: string | null;
                levelNumber: number | null;
              }>>('/income-reports/transactions?take=100').catch(() => [])
            : Promise.resolve([]),
          apiFetch<Array<{ id: string; status: string; amountUsdt: string; createdAt: string }>>('/deposits').catch(() => []),
          apiFetch<Array<{ id: string; status: string; grossAmount: string; createdAt: string }>>('/withdrawals').catch(() => []),
          apiFetch<{ packages?: Array<{ id: string; status: string; amountUsdt: string; activatedAt: string; plan?: { name?: string | null } | null }> }>('/packages/me').catch(() => null),
        ]);
        if (cancelled) return;
        const acts: NotifActivity[] = [];
        for (const tx of incomeTxs ?? []) {
          const at = new Date(tx.transactionDate).getTime();
          if (!(at >= thirtyDaysAgo)) continue;
          const source = tx.incomeType === 'PERSONAL_ROI'
            ? 'Own package ROI'
            : tx.downlineUsername
              ? `From ${tx.downlineUsername}${tx.downlineReferralCode ? ` (${tx.downlineReferralCode})` : ''}${tx.levelNumber ? ` · Level ${tx.levelNumber}` : ''}`
              : '—';
          acts.push({
            id: `inc-${tx.id}`,
            title: `${NOTIF_INCOME_LABELS[tx.incomeType] ?? tx.incomeType} credited`,
            subtitle: `${source} · ${new Date(tx.transactionDate).toLocaleString()}`,
            amountLabel: `+${fmtUsdt(tx.incomeAmount)}`,
            href: NOTIF_INCOME_HREFS[tx.incomeType] ?? '/dashboard/income',
            at,
          });
        }
        for (const d of deposits ?? []) {
          const at = new Date(d.createdAt).getTime();
          if (!(at >= thirtyDaysAgo)) continue;
          const title = d.status === 'VERIFIED' || d.status === 'COMPLETED'
            ? 'Deposit credited'
            : d.status === 'REJECTED'
              ? 'Deposit rejected'
              : 'Deposit submitted — verifying';
          acts.push({
            id: `dep-${d.id}`,
            title,
            subtitle: new Date(d.createdAt).toLocaleString(),
            amountLabel: Number(d.amountUsdt) > 0 ? fmtUsdt(d.amountUsdt) : null,
            href: '/dashboard/wallets#wallet-deposit-history',
            at,
          });
        }
        for (const w of withdrawals ?? []) {
          const at = new Date(w.createdAt).getTime();
          if (!(at >= thirtyDaysAgo)) continue;
          const title = w.status === 'APPROVED' || w.status === 'COMPLETED'
            ? 'Withdrawal paid'
            : w.status === 'REJECTED'
              ? 'Withdrawal rejected'
              : 'Withdrawal submitted — in escrow';
          acts.push({
            id: `wd-${w.id}`,
            title,
            subtitle: new Date(w.createdAt).toLocaleString(),
            amountLabel: fmtUsdt(w.grossAmount),
            href: '/dashboard/wallets#wallet-history',
            at,
          });
        }
        for (const pkg of pkgData?.packages ?? []) {
          if (pkg.status !== 'ACTIVE' && pkg.status !== 'CAPPED') continue;
          const at = new Date(pkg.activatedAt).getTime();
          if (!(at >= thirtyDaysAgo)) continue;
          acts.push({
            id: `pkg-${pkg.id}`,
            title: `Package activated: ${pkg.plan?.name ?? 'Package'}`,
            subtitle: new Date(pkg.activatedAt).toLocaleString(),
            amountLabel: fmtUsdt(pkg.amountUsdt),
            href: '/dashboard/packages',
            at,
          });
        }
        acts.sort((a, b) => b.at - a.at);
        const topActs = acts.slice(0, 12);
        setNotifActivities(topActs);
        if (!cancelled) {
          notifCache = { at: Date.now(), photoUrl: photoUrlNow, announcement: announcementNow, acts: topActs };
        }
      } catch {
        // best-effort
      }
    };
    // Speed: let the page itself load first; notifications follow shortly after.
    timer = window.setTimeout(() => {
      void run();
    }, 1800);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [authChecked, user]);

  useEffect(() => {
    let cancelled = false;
    loadMeOnce()
      .then((me) => {
        if (cancelled) return;
        if (requireAdmin && !isAdminRole(me.role)) {
          router.replace('/dashboard');
          return;
        }
        setUser(me);
        setAuthChecked(true);
      })
      .catch(() => {
        if (cancelled) return;
        clearMeCache();
        clearAccessToken();
        router.replace('/login');
      });

    return () => {
      cancelled = true;
    };
  }, [requireAdmin, router]);

  const handleLogout = async () => {
    // Await the server-side logout (cookie revoke) before routing to /login,
    // otherwise the still-valid session could bounce the user straight back
    // to the dashboard from the portal root.
    await logoutSession();
    clearMeCache();
    clearAccessToken();
    router.replace('/login');
  };

  const handleExitViewAs = async () => {
    const ok = await exitViewAsSession();
    if (ok) {
      window.location.href = '/portal/admin/members';
    } else {
      await handleLogout();
    }
  };

  if (!authChecked || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4 text-sm text-slate-300">
        Verifying RIXOS session…
      </div>
    );
  }

  const adminUser = isAdminRole(user.role);
  const inAdminSpace = adminUser && (requireAdmin || pathname.startsWith('/admin'));
  const navGroups = inAdminSpace ? ADMIN_GROUPS : MEMBER_GROUPS;
  const spaceLabel = inAdminSpace ? 'CONTROL ROOM' : 'MEMBER SPACE';
  const homeHref = inAdminSpace ? '/admin' : '/dashboard';

  const handleDockMove = (e: React.MouseEvent) => {
    if (typeof window === 'undefined' || !window.matchMedia('(pointer: fine)').matches) return;
    const dock = dockRef.current;
    if (!dock) return;
    const r = dock.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    dock.style.transform = `rotateX(${((y - r.height / 2) / 8).toFixed(2)}deg) rotateY(${(-(x - r.width / 2) / 16).toFixed(2)}deg)`;
    dock.style.setProperty('--dock-x', `${x}px`);
    dock.style.setProperty('--dock-y', `${y}px`);
    dock.querySelectorAll<HTMLElement>('.rixos-dock-item').forEach((item) => {
      const b = item.getBoundingClientRect();
      const d = Math.abs(e.clientX - (b.left + b.width / 2));
      const scale = d < 110 ? 1 + 0.32 * Math.pow(1 - d / 110, 1.5) : 1;
      item.style.transform = `scale(${scale}) translateY(${-(scale - 1) * 14}px)`;
    });
  };
  const handleDockLeave = () => {
    const dock = dockRef.current;
    if (!dock) return;
    dock.style.transform = '';
    dock.querySelectorAll<HTMLElement>('.rixos-dock-item').forEach((item) => {
      item.style.transform = '';
    });
  };

  return (
    <div className="min-h-screen pb-24 md:flex md:pb-0">
      {/* Desktop Sidebar (Glowing Pill Navigation) */}
      <aside className="hidden md:flex md:sticky md:top-0 md:z-20 md:h-screen md:w-60 md:shrink-0 md:flex-col md:border-r md:border-purple-500/20 md:bg-[#050505] md:p-3 lg:w-72">
        <Link href={homeHref} className="mb-2.5 flex shrink-0 items-center gap-3 px-1">
          <img
            src="/portal/assets/rixos-logo-official.webp"
            alt="RIXOS GLOBAL"
            className="h-9 w-9 object-contain drop-shadow-[0_0_14px_rgba(139,92,246,0.4)]"
          />
          <div>
            <div className="text-base font-black tracking-wider text-white">
              RIXOS <span className="text-violet-400">GLOBAL</span>
            </div>
            <div className="text-[10px] font-bold tracking-[0.2em] text-slate-400">{spaceLabel}</div>
          </div>
        </Link>

        {/* User Profile Pill Card */}
        <div className="mb-2.5 flex shrink-0 items-center gap-2.5 rounded-2xl border border-purple-500/30 bg-[#100b22]/90 p-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-violet-500 to-violet-600 text-xs font-black text-white shadow-md shadow-purple-500/40">
            {user.profilePhotoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.profilePhotoUrl} alt="" className="h-full w-full rounded-full object-cover" />
              ) : (
                user.username.slice(0, 2).toUpperCase()
              )}
          </div>
          <div className="min-w-0">
            <div className="truncate text-xs font-extrabold uppercase text-white">{user.username}</div>
            <div className="mt-0.5 text-[10px] font-bold text-emerald-400">
              {user.role} · ACTIVE
            </div>
          </div>
        </div>

        <div className="mb-1.5 shrink-0 px-1 text-[10px] font-bold tracking-[0.22em] text-slate-400">
          {spaceLabel}
        </div>

        <NavAccordion groups={navGroups} pathname={pathname} defaultOpen={inAdminSpace} />

        <div className="mt-2.5 shrink-0 space-y-2 border-t border-purple-500/20 pt-3">
          {adminUser && !inAdminSpace && (
            <Link
              href="/admin"
              className="block w-full rounded-full border border-violet-400/45 bg-violet-500/15 px-3 py-2 text-center text-xs font-bold text-violet-200 hover:bg-violet-500/25"
            >
              Open Admin Control Room
            </Link>
          )}
          <div className="flex items-center gap-2 rounded-full border border-emerald-500/30 bg-[#0d141d] px-3 py-1.5 text-[11px] font-medium text-slate-200">
            <span className={`h-2 w-2 rounded-full ${realMoneyEnabled ? 'bg-emerald-400' : 'bg-violet-400'}`} />
            <span className="truncate">
              {realMoneyEnabled ? 'Live' : 'Coming Soon'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full rounded-full border border-rose-500/50 bg-gradient-to-r from-rose-600/25 to-rose-900/20 px-3 py-2 text-xs font-bold text-rose-100 shadow-md shadow-rose-950/40 transition hover:brightness-125 active:scale-[0.99]"
          >
            Logout
          </button>
        </div>
      </aside>

      {/* Main Column — min-w-0 lets desktop content shrink instead of
          overflowing/cutting off beside the sidebar on narrower viewports */}
      <div className="min-w-0 flex-1">
        {/* Top App Bar */}
        <header className={`portal-topbar sticky top-0 z-30 transition-transform duration-300 ease-out ${headerHidden ? '-translate-y-full' : 'translate-y-0'}`}>
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open Navigation Menu"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-500/30 bg-purple-950/40 text-slate-200 md:hidden"
            >
              <span className="space-y-1">
                <span className="block h-0.5 w-4 bg-current" />
                <span className="block h-0.5 w-4 bg-current" />
                <span className="block h-0.5 w-4 bg-current" />
              </span>
            </button>

            <Link href={homeHref} className="flex items-center gap-2.5 md:hidden">
              <img
                src="/portal/assets/rixos-logo-official.webp"
                alt="RIXOS GLOBAL"
                className="h-8 w-8 rounded-lg border border-violet-400/50 object-cover shadow-md shadow-purple-500/30"
              />
              <div className="leading-none">
                <div className="text-sm font-black tracking-wider text-white">RIXOS</div>
                <div className="text-[9px] tracking-[0.25em] text-violet-300">
                  {inAdminSpace ? 'ADMIN' : 'GLOBAL'}
                </div>
              </div>
            </Link>

            <div className="hidden text-xs font-semibold text-purple-200 md:block">
              {inAdminSpace ? 'Admin / Control Room' : 'Member / Dashboard'} · RIXOS GLOBAL
            </div>

            <div className="relative mx-2 min-w-0 flex-1 sm:mx-3 sm:w-56 sm:flex-none lg:w-72">
              <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
              <input
                type="search"
                value={menuQuery}
                onChange={(e) => setMenuQuery(e.target.value)}
                onFocus={() => setMenuSearchFocus(true)}
                onBlur={() => window.setTimeout(() => setMenuSearchFocus(false), 180)}
                onKeyDown={(e) => { if (e.key === 'Escape') setMenuQuery(''); }}
                placeholder="Search"
                aria-label="Search menu"
                className="w-full rounded-full border border-white/15 bg-white/[0.06] py-2 pl-9 pr-8 text-base text-white placeholder-slate-400 outline-none transition focus:border-violet-400 sm:text-xs"
              />
              {menuQuery && (
                <button
                  type="button"
                  onClick={() => setMenuQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-white"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              )}
              {menuSearchFocus && menuQuery.trim() && (
                <div className="absolute left-0 top-full z-40 mt-2 w-72 max-w-[80vw] rounded-2xl border border-white/15 bg-[#120d26] p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.6)] sm:left-auto sm:right-0">
                  {navGroups.flatMap((g) => g.items.filter((i) => i.label.toLowerCase().includes(menuQuery.trim().toLowerCase()) || g.label.toLowerCase().includes(menuQuery.trim().toLowerCase())).map((i) => ({ ...i, groupLabel: g.label }))).slice(0, 8).map((item) => (
                    <Link
                      key={`${item.href}-${item.label}`}
                      href={item.href}
                      onClick={() => { setMenuQuery(''); setMenuSearchFocus(false); }}
                      className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white"
                    >
                      <span className="truncate">{item.label}</span>
                      <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide text-violet-300">{item.groupLabel}</span>
                    </Link>
                  ))}
                  {navGroups.flatMap((g) => g.items.filter((i) => i.label.toLowerCase().includes(menuQuery.trim().toLowerCase()) || g.label.toLowerCase().includes(menuQuery.trim().toLowerCase()))).length === 0 && (
                    <div className="px-3 py-3 text-center text-xs text-slate-500">No matching menu found</div>
                  )}
                </div>
              )}
            </div>

            <div ref={bellRef} className="relative flex items-center gap-2.5">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to night mode'}
                title={theme === 'dark' ? 'Light mode' : 'Night mode'}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-purple-500/30 bg-purple-950/50 text-violet-200 transition hover:bg-purple-800/50"
              >
                {theme === 'dark' ? (
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                  </svg>
                ) : (
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
                  </svg>
                )}
              </button>
              <button
                type="button"
                onClick={() => setBellOpen((v) => !v)}
                aria-label="Notifications"
                className="relative flex h-9 w-9 items-center justify-center rounded-full border border-purple-500/30 bg-purple-950/50 text-slate-200 transition hover:bg-purple-800/50"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {(notifAnnouncement || notifActivities.length > 0) && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-violet-400 shadow-[0_0_6px_rgba(217,70,239,0.9)]" aria-hidden="true" />
                )}
              </button>

              <Link
                href={inAdminSpace ? '/admin/settings' : '/dashboard/profile'}
                aria-label={inAdminSpace ? 'Admin Settings' : 'Member Profile'}
                className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-violet-400/50 bg-gradient-to-br from-violet-600/70 to-violet-600/70 text-xs font-bold text-white"
              >
                {photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  user.username.slice(0, 2).toUpperCase()
                )}
              </Link>

              {bellOpen && (
                <div className="rixos-glass rixos-popup-in fixed right-4 top-16 z-50 max-h-[75vh] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl p-3 text-xs text-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-white">Notifications</div>
                    <button
                      type="button"
                      aria-label="Close notifications"
                      onClick={() => setBellOpen(false)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/5 text-sm font-black text-white transition hover:bg-white/15 active:scale-95"
                    >
                      ×
                    </button>
                  </div>
                  <div className="mt-2 space-y-2">
                    {notifAnnouncement && (
                      <Link
                        href="/dashboard"
                        onClick={() => setBellOpen(false)}
                        className="block rounded-xl border border-violet-400/40 bg-violet-500/10 px-3 py-2 transition hover:bg-violet-500/20"
                      >
                        <div className="text-[10px] font-bold uppercase tracking-widest text-violet-300">Announcement</div>
                        <p className="mt-0.5 text-[11px] text-violet-100">{notifAnnouncement}</p>
                      </Link>
                    )}
                    {notifActivities.map((a) => (
                      <Link
                        key={a.id}
                        href={a.href}
                        onClick={() => setBellOpen(false)}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 transition hover:bg-white/10"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-bold text-white">{a.title}</span>
                          <span className="mt-0.5 block truncate text-[10px] text-slate-400">{a.subtitle}</span>
                        </span>
                        {a.amountLabel && (
                          <span className="shrink-0 text-[11px] font-black text-emerald-300">{a.amountLabel}</span>
                        )}
                      </Link>
                    ))}
                    {!notifAnnouncement && notifActivities.length === 0 && (
                      <p className="text-[11px] text-slate-400">No new notifications.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
          {/* View-As banner inside sticky header so Exit stays reachable on every page/scroll position */}
        {user.impersonatedByAdminId && (
          <div className="border-b border-violet-400/40 bg-violet-500/15 px-4 py-2 text-xs text-violet-200">
            <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
              <span>
                <strong>View-As Mode (Full Access · Audited):</strong> Operating as member{' '}
                <strong>{user.username}</strong>. Your actions are audit-logged under your admin account.
              </span>
              <button
                type="button"
                onClick={handleExitViewAs}
                className="rounded-lg border border-violet-300/60 bg-violet-500/20 px-3 py-1 text-[11px] font-bold text-violet-100 hover:bg-violet-500/35"
              >
                Exit View-As &rarr;
              </button>
            </div>
          </div>
        )}


        </header>

        {/* Page Content */}
        <main className="wo-grid-backdrop mx-auto max-w-5xl px-3.5 py-4 sm:px-6 sm:py-6">{children}</main>
      </div>

      {/* Mobile Slide-Over Drawer (Image 1 Glowing Icon Pills) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="member-drawer relative z-10 flex h-full w-64 max-w-[85vw] flex-col border-r border-purple-500/30">
            <div className="flex items-center justify-between px-4 pt-4">
              <div className="flex items-center gap-2.5">
                <img
                  src="/portal/assets/rixos-logo-official.webp"
                  alt="RIXOS GLOBAL"
                  className="h-9 w-9 rounded-xl border border-violet-400/50 object-cover"
                />
                <div className="text-sm font-black tracking-wider text-white">
                  RIXOS <span className="text-violet-400">GLOBAL</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close Menu"
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-purple-500/30 bg-[#120d26] text-xs text-slate-300"
              >
                ✕
              </button>
            </div>

            <div className="drawer-scroll mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
            <div className="mb-4 flex items-center gap-3 rounded-2xl border border-purple-500/30 bg-[#100b22] p-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-violet-500 to-violet-600 text-xs font-black text-white">
                {user.profilePhotoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.profilePhotoUrl} alt="" className="h-full w-full rounded-full object-cover" />
              ) : (
                user.username.slice(0, 2).toUpperCase()
              )}
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-extrabold uppercase text-white">{user.username}</div>
                <div className="mt-0.5 text-[10px] font-bold text-emerald-400">
                  {user.role} · ACTIVE
                </div>
              </div>
            </div>

            <div className="mb-2 px-1 text-[10px] font-bold tracking-[0.22em] text-slate-400">
              {spaceLabel}
            </div>

            <NavAccordion groups={navGroups} pathname={pathname} defaultOpen={inAdminSpace} onNavigate={() => setDrawerOpen(false)} />

            <div className="mt-4 border-t border-purple-500/20 pt-3">
              <button
                type="button"
                onClick={handleLogout}
                className="mt-1 w-full rounded-full border border-rose-500/50 bg-gradient-to-r from-rose-600/25 to-rose-900/20 px-3 py-2.5 text-xs font-bold text-rose-100 shadow-md shadow-rose-950/40 transition hover:brightness-125 active:scale-[0.99]"
              >
                Logout
              </button>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation — floating glass dock (Navigation-Bar-6 style) */}
      {inAdminSpace ? (
        <nav
          aria-label="Admin Bottom Navigation"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center pb-[max(10px,env(safe-area-inset-bottom))] md:hidden"
          style={{ perspective: '900px' }}
        >
          <div
            ref={dockRef}
            onMouseMove={handleDockMove}
            onMouseLeave={handleDockLeave}
            className="rixos-dock pointer-events-auto"
          >
            <div className="rixos-dock-sheen" aria-hidden="true" />
            {[
              { href: '/admin', label: 'Control', icon: 'shield', match: pathname === '/admin' },
              { href: '/admin/members', label: 'Members', icon: 'users', match: pathname.startsWith('/admin/members') },
              { href: '/admin/finance', label: 'Finance', icon: 'wallet', match: pathname.startsWith('/admin/finance') },
              { href: '/admin/settings', label: 'Settings', icon: 'sliders', match: pathname.startsWith('/admin/settings') },
              { href: '/admin/account-control', label: 'Block', icon: 'lock', match: pathname.startsWith('/admin/account-control') },
            ].map((tab) => (
              <Link
                key={tab.href}
                href={tab.href}
                aria-label={tab.label}
                className={`rixos-dock-item ${tab.match ? 'is-active' : ''}`}
              >
                <span className="rixos-dock-tile"><Icon name={tab.icon} size={20} /></span>
                <span className="mt-1 text-[9px] font-bold leading-none">{tab.label}</span>
                <span className="rixos-dock-dot" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </nav>
      ) : (
        <nav
          aria-label="Member Bottom Navigation"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center pb-[max(10px,env(safe-area-inset-bottom))] md:hidden"
          style={{ perspective: '900px' }}
        >
          <div
            ref={dockRef}
            onMouseMove={handleDockMove}
            onMouseLeave={handleDockLeave}
            className="rixos-dock pointer-events-auto"
          >
            <div className="rixos-dock-sheen" aria-hidden="true" />
            <Link
              href="/dashboard"
              aria-label="Home"
              className={`rixos-dock-item ${pathname === '/dashboard' ? 'is-active' : ''}`}
            >
              <span className="rixos-dock-tile"><Icon name="home" size={20} /></span>
              <span className="mt-1 text-[9px] font-bold leading-none">Home</span>
              <span className="rixos-dock-dot" aria-hidden="true" />
            </Link>
            <Link
              href="/dashboard/team"
              aria-label="Team"
              className={`rixos-dock-item ${pathname.startsWith('/dashboard/team') ? 'is-active' : ''}`}
            >
              <span className="rixos-dock-tile"><Icon name="users" size={20} /></span>
              <span className="mt-1 text-[9px] font-bold leading-none">Team</span>
              <span className="rixos-dock-dot" aria-hidden="true" />
            </Link>
            <Link
              href="/dashboard/game-zone"
              aria-label="Game Zone"
              className={`rixos-dock-item ${pathname.startsWith('/dashboard/game-zone') ? 'is-active' : ''}`}
            >
              <span className="rixos-dock-tile"><Icon name="game" size={20} /></span>
              <span className="mt-1 text-[9px] font-bold leading-none">Game Zone</span>
              <span className="rixos-dock-dot" aria-hidden="true" />
            </Link>
            <Link
              href="/dashboard/wallets"
              aria-label="Wallet"
              className={`rixos-dock-item ${pathname.startsWith('/dashboard/wallets') ? 'is-active' : ''}`}
            >
              <span className="rixos-dock-tile"><Icon name="wallet" size={20} /></span>
              <span className="mt-1 text-[9px] font-bold leading-none">Wallet</span>
              <span className="rixos-dock-dot" aria-hidden="true" />
            </Link>
            <Link
              href="/dashboard/income"
              aria-label="Reports"
              className={`rixos-dock-item ${pathname.startsWith('/dashboard/income') ? 'is-active' : ''}`}
            >
              <span className="rixos-dock-tile"><Icon name="reports" size={20} /></span>
              <span className="mt-1 text-[9px] font-bold leading-none">Reports</span>
              <span className="rixos-dock-dot" aria-hidden="true" />
            </Link>
            <Link
              href="/dashboard/profile"
              aria-label="Profile"
              className={`rixos-dock-item ${pathname.startsWith('/dashboard/profile') ? 'is-active' : ''}`}
            >
              <span className="rixos-dock-tile"><Icon name="user" size={20} /></span>
              <span className="mt-1 text-[9px] font-bold leading-none">Profile</span>
              <span className="rixos-dock-dot" aria-hidden="true" />
            </Link>
          </div>
        </nav>
      )}
    </div>
  );
}
