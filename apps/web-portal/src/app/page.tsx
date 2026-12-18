'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import { apiFetch, AuthUser, getAccessToken, isAdminRole } from '@/lib/api';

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
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-5 py-10">
      <div className="rixos-glass rounded-3xl p-7 text-center">
        <img
          src="/portal/assets/rixos-logo.jpg"
          alt="RIXOS GLOBAL"
          className="mx-auto h-16 w-16 rounded-2xl border border-purple-400/40 object-cover shadow-lg shadow-purple-500/30"
        />
        <h1 className="mt-4 text-2xl font-extrabold tracking-wide text-white">RIXOS GLOBAL</h1>
        <p className="mt-1 text-xs text-purple-300/80">
          Unified Member &amp; Admin Digital Ecosystem Portal
        </p>

        <div className="mt-5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Safety Gate: <code>REAL_MONEY_OPERATIONS_ENABLED={String(realMoneyEnabled)}</code>
        </div>

        {checking ? (
          <p className="mt-6 text-sm text-slate-300">Checking active session…</p>
        ) : (
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/login"
              className="flex-1 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-blue-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-purple-500/30 transition hover:brightness-110"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="flex-1 rounded-xl border border-purple-400/40 bg-purple-950/40 px-4 py-3 text-sm font-semibold text-purple-100 transition hover:bg-purple-900/50"
            >
              Register
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
