'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import {
  apiFetch,
  AuthUser,
  clearAccessToken,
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
  status: 'active' | 'planned';
}

const MEMBER_NAV_ITEMS: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard Home', status: 'active' },
  { href: '/differential', label: 'Differential Rank', status: 'active' },
  { href: '/champion-pool', label: 'Champion Pool (100D)', status: 'active' },
  { href: '/dashboard/wallets', label: 'My Wallets & Finance', status: 'active' },
  { href: '/dashboard/packages', label: 'Packages & Upgrade', status: 'active' },
  { href: '/dashboard/income', label: '8 Income Reports', status: 'active' },
  { href: '/dashboard/team', label: 'My Team & Genealogy', status: 'active' },
  { href: '/dashboard/team-rewards', label: 'Team Business Reward', status: 'active' },
  { href: '/dashboard/game-zone', label: 'Game Zone', status: 'active' },
  { href: '/dashboard/profile', label: 'Rank & Rewards', status: 'active' },
];

const ADMIN_NAV_ITEMS: NavItem[] = [
  { href: '/admin/champion-pool', label: 'Admin Champion Pool', status: 'active' },
  { href: '/admin', label: 'Admin Overview', status: 'active' },
  { href: '/admin/finance', label: 'Deposits & Withdrawals', status: 'active' },
  { href: '/admin/income', label: 'Income Monitoring', status: 'active' },
  { href: '/admin/settings', label: 'System Settings', status: 'active' },
  { href: '/admin/audit-logs', label: 'Audit Logs', status: 'active' },
];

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

  if (!authChecked || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4 text-sm text-slate-300">
        Verifying RIXOS session…
      </div>
    );
  }

  const admin = isAdminRole(user.role);
  const navItems = admin ? [...MEMBER_NAV_ITEMS, ...ADMIN_NAV_ITEMS] : MEMBER_NAV_ITEMS;

  return (
    <div className="min-h-screen pb-24 lg:flex lg:pb-0">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-purple-500/20 lg:bg-[#080614]/95 lg:p-4">
        <Link href="/dashboard" className="mb-6 flex items-center gap-3 px-2">
          <img
            src="/portal/assets/rixos-logo.jpg"
            alt="RIXOS GLOBAL"
            className="h-10 w-10 rounded-xl border border-purple-400/40 object-cover"
          />
          <div>
            <div className="text-base font-extrabold tracking-wider text-white">RIXOS</div>
            <div className="text-[10px] tracking-[0.2em] text-purple-300/80">GLOBAL</div>
          </div>
        </Link>

        <nav className="flex-1 space-y-1">
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition ${
                  active
                    ? 'bg-gradient-to-r from-violet-600/80 to-fuchsia-600/70 text-white shadow-md shadow-purple-500/25'
                    : 'text-slate-300 hover:bg-purple-950/50 hover:text-white'
                }`}
              >
                <span>{item.label}</span>
                {item.status === 'planned' && (
                  <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[9px] text-slate-400">
                    Step B/C
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="mt-4 space-y-3 border-t border-purple-500/20 pt-4">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[10px] text-amber-200">
            REAL_MONEY_OPERATIONS_ENABLED={String(realMoneyEnabled)}
          </div>
          <div className="flex items-center justify-between px-1 text-xs text-slate-300">
            <span className="truncate font-semibold">{user.username}</span>
            <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] text-purple-200">
              {user.role}
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
          >
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1">
        {/* Mobile & Tablet Top Header (matches RIXOS reference) */}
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

            <Link href="/dashboard" className="flex items-center gap-2.5 lg:hidden">
              <img
                src="/portal/assets/rixos-logo.jpg"
                alt="RIXOS GLOBAL"
                className="h-8 w-8 rounded-lg border border-fuchsia-400/50 object-cover shadow-md shadow-purple-500/30"
              />
              <div className="leading-none">
                <div className="text-sm font-black tracking-wider text-white">RIXOS</div>
                <div className="text-[9px] tracking-[0.28em] text-purple-300">GLOBAL</div>
              </div>
            </Link>

            <div className="hidden text-xs font-semibold text-purple-200 lg:block">
              RIXOS GLOBAL · Unified {admin ? 'Admin & Member' : 'Member'} Portal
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
                href="/dashboard/profile"
                aria-label="Member Profile"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-fuchsia-400/50 bg-gradient-to-br from-violet-600/60 to-blue-600/60 text-xs font-bold text-white"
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

        {/* Page Content */}
        <main className="mx-auto max-w-5xl px-3.5 py-4 sm:px-6 sm:py-6">{children}</main>
      </div>

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 flex w-72 flex-col border-r border-purple-500/30 bg-[#080614] p-4">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src="/portal/assets/rixos-logo.jpg"
                  alt="RIXOS GLOBAL"
                  className="h-9 w-9 rounded-xl border border-purple-400/40 object-cover"
                />
                <div>
                  <div className="text-sm font-black text-white">RIXOS GLOBAL</div>
                  <div className="text-[10px] text-purple-300">{user.username} · {user.role}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg border border-purple-500/30 px-2 py-1 text-xs text-slate-300"
              >
                ✕
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setDrawerOpen(false)}
                  className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium ${
                    pathname === item.href
                      ? 'bg-gradient-to-r from-violet-600/80 to-fuchsia-600/70 text-white'
                      : 'text-slate-300 hover:bg-purple-950/50'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.status === 'planned' && (
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-400">
                      Step B/C
                    </span>
                  )}
                </Link>
              ))}
            </nav>

            <button
              type="button"
              onClick={handleLogout}
              className="mt-4 w-full rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-200"
            >
              Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (matches uploaded RIXOS reference) */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-purple-500/30 bg-[#090616]/95 backdrop-blur-xl lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-7 items-center px-1.5 py-1.5 text-center text-[10px]">
          <Link
            href="/dashboard"
            className={`flex flex-col items-center gap-0.5 py-1 ${
              pathname === '/dashboard' ? 'font-bold text-fuchsia-300' : 'text-slate-400'
            }`}
          >
            <span>Home</span>
          </Link>
          <Link
            href="/dashboard/team"
            className={`flex flex-col items-center gap-0.5 py-1 ${
              pathname.startsWith('/dashboard/team') ? 'font-bold text-fuchsia-300' : 'text-slate-400'
            }`}
          >
            <span>Team</span>
          </Link>
          <Link
            href="/dashboard/game-zone"
            className={`flex flex-col items-center gap-0.5 py-1 ${
              pathname.startsWith('/dashboard/game-zone') ? 'font-bold text-fuchsia-300' : 'text-slate-400'
            }`}
          >
            <span>Game Zone</span>
          </Link>

          <Link
            href="/dashboard/packages"
            aria-label="RIXOS Packages"
            className="-mt-5 flex items-center justify-center"
          >
            <span className="rixos-spin-glow flex h-12 w-12 items-center justify-center rounded-full border-2 border-fuchsia-400 bg-gradient-to-br from-violet-600 via-fuchsia-600 to-blue-600 text-lg font-black text-white">
              R
            </span>
          </Link>

          <Link
            href="/dashboard/wallets"
            className={`flex flex-col items-center gap-0.5 py-1 ${
              pathname.startsWith('/dashboard/wallets') ? 'font-bold text-fuchsia-300' : 'text-slate-400'
            }`}
          >
            <span>Wallet</span>
          </Link>
          <Link
            href="/dashboard/income"
            className={`flex flex-col items-center gap-0.5 py-1 ${
              pathname.startsWith('/dashboard/income') ? 'font-bold text-fuchsia-300' : 'text-slate-400'
            }`}
          >
            <span>Reports</span>
          </Link>
          <Link
            href="/dashboard/profile"
            className={`flex flex-col items-center gap-0.5 py-1 ${
              pathname.startsWith('/dashboard/profile') ? 'font-bold text-fuchsia-300' : 'text-slate-400'
            }`}
          >
            <span>Profile</span>
          </Link>
        </div>
      </nav>
    </div>
  );
}
