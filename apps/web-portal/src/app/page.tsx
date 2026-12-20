'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import { apiFetch, AuthUser, getAccessToken, isAdminRole } from '@/lib/api';

const FEATURES = [
  {
    title: 'Daily ROI Spin',
    sub: '0.40% – 0.70% every day',
    path: 'M12 3a9 9 0 1 1-9 9h3a6 6 0 1 0 6-6v3l-4-4 4-4v2z',
  },
  {
    title: '8 Income Streams',
    sub: 'Referral · Level · Rank',
    path: 'M4 20V10m6 10V4m6 16v-7m4 7H2',
  },
  {
    title: 'Champion Pool',
    sub: '100-day leadership race',
    path: 'M7 4h10v5a5 5 0 0 1-10 0V4zm0 1H4c0 4 2 6 5 6m8-6h3c0 4-2 6-5 6M12 14v4m-4 3h8',
  },
  {
    title: 'Secure Wallets',
    sub: 'USDT · BEP-20 protected',
    path: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3zm-2 8l2 2 4-4',
  },
];

export default function PortalHomePage() {
  const router = useRouter();
  const realMoneyEnabled = isRealMoneyOperationsEnabled();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      setChecking(false);
      return;
    }

    apiFetch<AuthUser>('/auth/me')
      .then((me) => {
        router.replace(isAdminRole(me.role) ? '/admin' : '/dashboard');
      })
      .catch(() => {
        setChecking(false);
      });
  }, [router]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-4 py-10">
      <header className="rixos-glass rixos-enter mb-5 flex flex-wrap items-center justify-between gap-3 rounded-full px-4 py-2.5">
        <Link href="/" className="flex items-center gap-2.5" aria-label="RIXOS Global home">
          <img
            src="/portal/assets/rixos-logo-official.png"
            alt="RIXOS GLOBAL"
            className="h-9 w-9 object-contain drop-shadow-[0_0_14px_rgba(139,92,246,0.4)]"
          />
          <span className="leading-none">
            <span className="block text-sm font-black tracking-wider text-white">
              RIXOS <span className="text-fuchsia-400">GLOBAL</span>
            </span>
            <span className="mt-0.5 block text-[8px] font-bold tracking-[0.3em] text-purple-300">DIGITAL ECOSYSTEM</span>
          </span>
        </Link>
        <nav className="flex items-center gap-2" aria-label="Public site navigation">
          <Link
            href="/login"
            className="rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3.5 py-2 text-[11px] font-bold text-white shadow-md shadow-fuchsia-600/30 transition hover:brightness-110 active:scale-[0.98]"
          >
            Member Login
          </Link>
          <Link
            href="/register"
            className="rounded-full border border-purple-400/40 bg-purple-950/50 px-3.5 py-2 text-[11px] font-bold text-purple-100 transition hover:bg-purple-800/50 active:scale-[0.98]"
          >
            Register
          </Link>
        </nav>
      </header>
      <div className="rixos-glass rixos-enter overflow-hidden rounded-3xl">
        <div className="p-6 pb-0 text-center sm:p-8 sm:pb-0">
          <img
            src="/portal/assets/rixos-logo-official.png"
            alt="RIXOS GLOBAL"
            className="mx-auto h-auto w-52 rounded-2xl border border-fuchsia-400/40 object-contain shadow-[0_0_28px_rgba(168,85,247,0.45)]"
          />
          <h1 className="mt-4 text-3xl font-black tracking-wide text-white">
            RIXOS <span className="bg-gradient-to-r from-fuchsia-400 to-sky-400 bg-clip-text text-transparent">GLOBAL</span>
          </h1>
          <p className="mt-1.5 text-sm text-purple-200/90">
            Unified Member &amp; Admin Digital Ecosystem — daily ROI spins, 8 income streams, team growth and leadership rewards.
          </p>

          <div className="mt-5 grid grid-cols-2 gap-2.5 text-left">
            {FEATURES.map((f) => (
              <div key={f.title} className="rixos-tile flex items-center gap-2.5 rounded-2xl px-3 py-2.5">
                <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-fuchsia-300" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={f.path} />
                </svg>
                <span className="min-w-0">
                  <span className="block text-xs font-bold leading-tight text-white">{f.title}</span>
                  <span className="block text-[10px] leading-tight text-slate-400">{f.sub}</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-5 px-6 sm:px-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/portal/assets/casino/rixos-casino-banner.png"
            alt="RIXOS Casino — Play Casino, Win Big, Anytime"
            className="block h-auto w-full rounded-2xl border border-fuchsia-400/40 object-contain"
          />
        </div>

        <div className="p-6 sm:p-8">
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-center text-[11px] text-amber-200">
            Safety Gate: <code>REAL_MONEY_OPERATIONS_ENABLED={String(realMoneyEnabled)}</code>
          </div>

          {checking ? (
            <p className="mt-6 text-center text-sm text-slate-300">Checking active session…</p>
          ) : (
            <div className="mt-6 flex flex-col gap-3">
              <Link
                href="/login"
                className="w-full rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-blue-600 px-4 py-3.5 text-center text-sm font-bold text-white shadow-lg shadow-purple-500/30 transition hover:brightness-110 active:scale-[0.99]"
              >
                Sign In to Member Portal
              </Link>
              <Link
                href="/register"
                className="w-full rounded-2xl border border-purple-400/40 bg-purple-950/40 px-4 py-3.5 text-center text-sm font-semibold text-purple-100 transition hover:bg-purple-900/50 active:scale-[0.99]"
              >
                Create Member Account
              </Link>
              <p className="text-center text-[11px] text-slate-500">
                New members need a sponsor referral code from their invite link.
              </p>
            </div>
          )}
        </div>
      </div>

      <footer className="mt-5 text-center text-[11px] text-slate-400">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          <Link href="/login" className="font-semibold text-purple-200 hover:text-white">Member Login</Link>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <Link href="/register" className="font-semibold text-purple-200 hover:text-white">Register</Link>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <Link href="/login" className="font-semibold text-amber-200/90 hover:text-amber-100">Admin Login</Link>
        </div>
        <p className="mt-2 text-slate-500">
          One secure sign-in for members and administrators — your role opens the right dashboard automatically.
        </p>
      </footer>
    </main>
  );
}
