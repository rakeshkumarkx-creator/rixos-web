'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import {
  apiFetch,
  AuthUser,
  clearAccessToken,
  exitViewAsSession,
  getAccessToken,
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

const MEMBER_NAV_ITEMS: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: 'grid' },
  { href: '/dashboard/profile', label: 'Profile & Security', icon: 'user' },
  { href: '/dashboard/wallets', label: 'Wallet & Finance', icon: 'wallet' },
  { href: '/dashboard/team', label: 'Team & Genealogy', icon: 'users' },
  { href: '/dashboard/income', label: 'Income Reports', icon: 'chart' },
  { href: '/dashboard/packages', label: 'Packages & Upgrade', icon: 'target' },
  { href: '/differential', label: 'Differential Rank', icon: 'layers' },
  { href: '/dashboard/team-rewards', label: 'Team Business Reward', icon: 'award' },
  { href: '/champion-pool', label: 'Champion Pool (100D)', icon: 'trophy' },
  { href: '/dashboard/game-zone', label: 'Game Zone', icon: 'game' },
];

const ADMIN_NAV_ITEMS: NavItem[] = [
  { href: '/admin', label: 'Control Room', icon: 'grid' },
  { href: '/admin/members', label: 'Members & View-As', icon: 'users' },
  { href: '/admin/finance', label: 'Deposits & Payouts', icon: 'wallet' },
  { href: '/admin/income', label: 'Income Monitoring', icon: 'chart' },
  { href: '/admin/champion-pool', label: 'Champion Pool (100D)', icon: 'trophy' },
  { href: '/admin/settings', label: 'Plan, Rates & Banner', icon: 'sliders' },
  { href: '/admin/audit-logs', label: 'Audit Logs', icon: 'shield' },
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

function SidebarNavList({
  items,
  pathname,
  onNavigate,
}: {
  items: NavItem[];
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <nav className="flex-1 space-y-2 overflow-y-auto pr-1">
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`group flex items-center justify-between rounded-full border px-2.5 py-2 text-xs font-semibold transition ${
              active
                ? 'border-fuchsia-400/60 bg-gradient-to-r from-violet-600/90 via-purple-600/80 to-fuchsia-600/75 text-white shadow-lg shadow-purple-500/30'
                : 'border-purple-500/20 bg-[#100b22]/85 text-slate-200 hover:border-purple-400/45 hover:bg-[#171030]'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full shadow-md transition ${
                  active
                    ? 'bg-white/20 text-white shadow-fuchsia-400/30'
                    : 'bg-gradient-to-br from-violet-500/80 to-purple-700/90 text-white shadow-purple-600/30 group-hover:brightness-110'
                }`}
              >
                <Icon name={item.icon} size={15} />
              </span>
              <span className="truncate">{item.label}</span>
            </span>
            <span className={`pr-1.5 text-sm ${active ? 'text-white' : 'text-slate-400'}`}>
              &rsaquo;
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

export default function PortalShell({ children, requireAdmin = false }: PortalShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const realMoneyEnabled = isRealMoneyOperationsEnabled();

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    let cancelled = false;
    apiFetch<AuthUser>('/auth/me')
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
        clearAccessToken();
        router.replace('/login');
      });

    return () => {
      cancelled = true;
    };
  }, [requireAdmin, router]);

  const handleLogout = () => {
    clearAccessToken();
    router.replace('/login');
  };

  const handleExitViewAs = () => {
    if (exitViewAsSession()) {
      window.location.href = '/portal/admin/members';
    } else {
      handleLogout();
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
  const navItems = inAdminSpace ? ADMIN_NAV_ITEMS : MEMBER_NAV_ITEMS;
  const spaceLabel = inAdminSpace ? 'CONTROL ROOM' : 'MEMBER SPACE';
  const homeHref = inAdminSpace ? '/admin' : '/dashboard';

  return (
    <div className="min-h-screen pb-24 lg:flex lg:pb-0">
      {/* Desktop Sidebar (Glowing Pill Navigation) */}
      <aside className="hidden lg:flex lg:w-72 lg:flex-col lg:border-r lg:border-purple-500/20 lg:bg-[#070511]/95 lg:p-4">
        <Link href={homeHref} className="mb-4 flex items-center gap-3 px-1">
          <img
            src="/portal/assets/rixos-logo-official.png"
            alt="RIXOS GLOBAL"
            className="h-10 w-10 rounded-xl border border-fuchsia-400/50 object-cover shadow-md shadow-purple-500/30"
          />
          <div>
            <div className="text-base font-black tracking-wider text-white">
              RIXOS <span className="text-fuchsia-400">GLOBAL</span>
            </div>
            <div className="text-[10px] font-bold tracking-[0.2em] text-slate-400">{spaceLabel}</div>
          </div>
        </Link>

        {/* User Profile Pill Card */}
        <div className="mb-4 flex items-center gap-3 rounded-2xl border border-purple-500/30 bg-[#100b22]/90 p-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-600 text-xs font-black text-white shadow-md shadow-purple-500/40">
            {user.username.slice(0, 2).toUpperCase()}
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

        <SidebarNavList items={navItems} pathname={pathname} />

        <div className="mt-4 space-y-2.5 border-t border-purple-500/20 pt-4">
          {adminUser && !inAdminSpace && (
            <Link
              href="/admin"
              className="block w-full rounded-full border border-fuchsia-400/45 bg-fuchsia-500/15 px-3 py-2 text-center text-xs font-bold text-fuchsia-200 hover:bg-fuchsia-500/25"
            >
              Open Admin Control Room
            </Link>
          )}
          <div className="flex items-center gap-2 rounded-full border border-emerald-500/30 bg-[#0d141d] px-3 py-2 text-[11px] font-medium text-slate-200">
            <span className={`h-2 w-2 rounded-full ${realMoneyEnabled ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            <span className="truncate">
              {realMoneyEnabled ? 'Live Operations Enabled' : 'Sandbox Safety Gate Active'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full rounded-full border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/20"
          >
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1">
        {/* Top App Bar */}
        <header className="sticky top-0 z-30 border-b border-purple-500/20 bg-[#070511]/90 backdrop-blur-xl">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open Navigation Menu"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-500/30 bg-purple-950/40 text-slate-200 lg:hidden"
            >
              <span className="space-y-1">
                <span className="block h-0.5 w-4 bg-current" />
                <span className="block h-0.5 w-4 bg-current" />
                <span className="block h-0.5 w-4 bg-current" />
              </span>
            </button>

            <Link href={homeHref} className="flex items-center gap-2.5 lg:hidden">
              <img
                src="/portal/assets/rixos-logo-official.png"
                alt="RIXOS GLOBAL"
                className="h-8 w-8 rounded-lg border border-fuchsia-400/50 object-cover shadow-md shadow-purple-500/30"
              />
              <div className="leading-none">
                <div className="text-sm font-black tracking-wider text-white">RIXOS</div>
                <div className="text-[9px] tracking-[0.25em] text-fuchsia-300">
                  {inAdminSpace ? 'ADMIN' : 'GLOBAL'}
                </div>
              </div>
            </Link>

            <div className="hidden text-xs font-semibold text-purple-200 lg:block">
              {inAdminSpace ? 'Admin / Control Room' : 'Member / Dashboard'} · RIXOS GLOBAL
            </div>

            <div className="relative flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setBellOpen((v) => !v)}
                aria-label="System Status"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-purple-500/30 bg-purple-950/50 text-slate-200"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
              </button>

              <Link
                href={inAdminSpace ? '/admin/settings' : '/dashboard/profile'}
                aria-label={inAdminSpace ? 'Admin Settings' : 'Member Profile'}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-fuchsia-400/50 bg-gradient-to-br from-violet-600/70 to-fuchsia-600/70 text-xs font-bold text-white"
              >
                {user.username.slice(0, 2).toUpperCase()}
              </Link>

              {bellOpen && (
                <div className="rixos-glass absolute right-0 top-11 z-40 w-64 rounded-2xl p-3 text-xs text-slate-200">
                  <div className="font-semibold text-purple-200">System Status</div>
                  <p className="mt-1 text-[11px] text-slate-300">
                    Safety Gate: <code>REAL_MONEY_OPERATIONS_ENABLED={String(realMoneyEnabled)}</code>
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Signed in as <strong>{user.username}</strong> ({user.role}).
                  </p>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Read-Only View-As Banner */}
        {user.impersonatedByAdminId && (
          <div className="border-b border-amber-400/40 bg-amber-500/15 px-4 py-2 text-xs text-amber-200">
            <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
              <span>
                <strong>View-As Mode (Read-Only):</strong> Inspecting member{' '}
                <strong>{user.username}</strong>. All write actions are disabled.
              </span>
              <button
                type="button"
                onClick={handleExitViewAs}
                className="rounded-lg border border-amber-300/60 bg-amber-500/20 px-3 py-1 text-[11px] font-bold text-amber-100 hover:bg-amber-500/35"
              >
                Exit View-As &rarr;
              </button>
            </div>
          </div>
        )}

        {/* Page Content */}
        <main className="mx-auto max-w-5xl px-3.5 py-4 sm:px-6 sm:py-6">{children}</main>
      </div>

      {/* Mobile Slide-Over Drawer (Image 1 Glowing Icon Pills) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 flex w-72 flex-col border-r border-purple-500/30 bg-[#070511] p-4">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src="/portal/assets/rixos-logo-official.png"
                  alt="RIXOS GLOBAL"
                  className="h-9 w-9 rounded-xl border border-fuchsia-400/50 object-cover"
                />
                <div className="text-sm font-black tracking-wider text-white">
                  RIXOS <span className="text-fuchsia-400">GLOBAL</span>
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

            <div className="mb-4 flex items-center gap-3 rounded-2xl border border-purple-500/30 bg-[#100b22] p-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-600 text-xs font-black text-white">
                {user.username.slice(0, 2).toUpperCase()}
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

            <SidebarNavList items={navItems} pathname={pathname} onNavigate={() => setDrawerOpen(false)} />

            <div className="mt-4 space-y-2 border-t border-purple-500/20 pt-3">
              <div className="flex items-center gap-2 rounded-full border border-emerald-500/30 bg-[#0d141d] px-3 py-2 text-[11px] text-slate-200">
                <span className={`h-2 w-2 rounded-full ${realMoneyEnabled ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                <span>{realMoneyEnabled ? 'Live Operations' : 'Verified Credits Only'}</span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full rounded-full border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      {inAdminSpace ? (
        <nav
          aria-label="Admin Bottom Navigation"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-purple-500/30 bg-[#090616]/95 backdrop-blur-xl lg:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-5 items-center px-2 pb-2 pt-1.5 text-center text-[10px]">
            {[
              { href: '/admin', label: 'Control', icon: 'shield', match: pathname === '/admin' },
              { href: '/admin/members', label: 'Members', icon: 'users', match: pathname.startsWith('/admin/members') },
              { href: '/admin/finance', label: 'Finance', icon: 'wallet', match: pathname.startsWith('/admin/finance') },
              { href: '/admin/settings', label: 'Settings', icon: 'sliders', match: pathname.startsWith('/admin/settings') },
              { href: '/admin/audit-logs', label: 'Audit', icon: 'reports', match: pathname.startsWith('/admin/audit-logs') },
            ].map((tab) => (
              <Link
                key={tab.href}
                href={tab.href}
                className={`flex flex-col items-center gap-1 py-1.5 ${
                  tab.match ? 'font-bold text-fuchsia-300' : 'text-slate-400'
                }`}
              >
                <Icon name={tab.icon} size={18} />
                <span>{tab.label}</span>
              </Link>
            ))}
          </div>
        </nav>
      ) : (
        /* Image 4: 7-Slot RIXOS Member Bottom Nav with Glowing Center R Packages Button */
        <nav
          aria-label="Member Bottom Navigation"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-purple-500/30 bg-[#090616]/95 backdrop-blur-xl lg:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-7 items-center px-1.5 pb-2 pt-1.5 text-center text-[10px]">
            <Link
              href="/dashboard"
              className={`flex flex-col items-center gap-1 py-1.5 ${
                pathname === '/dashboard' ? 'font-bold text-fuchsia-300' : 'text-slate-400'
              }`}
            >
              <Icon name="home" size={18} />
              <span>Home</span>
            </Link>
            <Link
              href="/dashboard/team"
              className={`flex flex-col items-center gap-1 py-1.5 ${
                pathname.startsWith('/dashboard/team') ? 'font-bold text-fuchsia-300' : 'text-slate-400'
              }`}
            >
              <Icon name="users" size={18} />
              <span>Team</span>
            </Link>
            <Link
              href="/dashboard/game-zone"
              className={`flex flex-col items-center gap-1 py-1.5 ${
                pathname.startsWith('/dashboard/game-zone') ? 'font-bold text-fuchsia-300' : 'text-slate-400'
              }`}
            >
              <Icon name="game" size={18} />
              <span>Game Zone</span>
            </Link>

            <Link
              href="/dashboard/packages"
              aria-label="RIXOS Packages"
              className="-mt-4 flex items-center justify-center"
            >
              <span className="rixos-spin-glow flex h-12 w-12 items-center justify-center rounded-full border-2 border-fuchsia-400 bg-gradient-to-br from-violet-600 via-fuchsia-600 to-blue-600 text-lg font-black text-white shadow-lg shadow-fuchsia-500/40">
                R
              </span>
            </Link>

            <Link
              href="/dashboard/wallets"
              className={`flex flex-col items-center gap-1 py-1.5 ${
                pathname.startsWith('/dashboard/wallets') ? 'font-bold text-fuchsia-300' : 'text-slate-400'
              }`}
            >
              <Icon name="wallet" size={18} />
              <span>Wallet</span>
            </Link>
            <Link
              href="/dashboard/income"
              className={`flex flex-col items-center gap-1 py-1.5 ${
                pathname.startsWith('/dashboard/income') ? 'font-bold text-fuchsia-300' : 'text-slate-400'
              }`}
            >
              <Icon name="reports" size={18} />
              <span>Reports</span>
            </Link>
            <Link
              href="/dashboard/profile"
              className={`flex flex-col items-center gap-1 py-1.5 ${
                pathname.startsWith('/dashboard/profile') ? 'font-bold text-fuchsia-300' : 'text-slate-400'
              }`}
            >
              <Icon name="user" size={18} />
              <span>Profile</span>
            </Link>
          </div>
        </nav>
      )}
    </div>
  );
}
