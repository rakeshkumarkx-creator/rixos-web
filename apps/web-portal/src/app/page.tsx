'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, AuthUser, getAccessToken, getCachedSessionUser, isAdminRole, setCachedSessionUser } from '@/lib/api';

/**
 * Portal root no longer renders a landing page. It only routes:
 * signed-in users go to their dashboard, everyone else to member login.
 */
export default function PortalHomePage() {
  const router = useRouter();

  useEffect(() => {
    // Already checked this tab session? Route instantly from the cached
    // user — no repeated /auth/me call. Cookie sessions authenticate
    // without a stored token, so only a first visit asks the API.
    void getAccessToken();
    const cached = getCachedSessionUser();
    if (cached) {
      router.replace(isAdminRole(cached.role) ? '/admin' : '/dashboard');
      return;
    }
    apiFetch<AuthUser>('/auth/me')
      .then((me) => {
        setCachedSessionUser(me);
        router.replace(isAdminRole(me.role) ? '/admin' : '/dashboard');
      })
      .catch(() => {
        router.replace('/login');
      });
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#05030d] px-4">
      <p className="text-sm font-semibold tracking-wide text-slate-400">
        RIXOS <span className="text-violet-300">GLOBAL</span>
        <span className="mt-1 block text-center text-[11px] font-medium text-slate-500">Opening your portal…</span>
      </p>
    </main>
  );
}
