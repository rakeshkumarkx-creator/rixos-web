'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import { apiFetch, isAdminRole, setAccessToken, UserRole } from '@/lib/api';

interface LoginResponse {
  accessToken: string;
  user: {
    userId: string;
    username: string;
    role: UserRole;
  };
}

export default function PortalLoginPage() {
  const router = useRouter();
  const realMoneyEnabled = isRealMoneyOperationsEnabled();
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ usernameOrEmail, password }),
      });
      setAccessToken(data.accessToken);
      router.push(isAdminRole(data.user.role) ? '/admin' : '/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-10">
      <div className="rixos-glass rounded-3xl p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <img
            src="/portal/assets/rixos-logo.jpg"
            alt="RIXOS GLOBAL"
            className="h-11 w-11 rounded-xl border border-purple-400/40 object-cover shadow-lg shadow-purple-500/25"
          />
          <div>
            <h1 className="text-xl font-extrabold tracking-wide text-white">RIXOS GLOBAL</h1>
            <p className="text-xs text-purple-300/80">Unified Member &amp; Admin Portal</p>
          </div>
        </div>

        <div className="mb-5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
          Safety Gate: <code>REAL_MONEY_OPERATIONS_ENABLED={String(realMoneyEnabled)}</code>
        </div>

        <h2 className="text-lg font-bold text-white">Sign In</h2>
        <p className="mt-1 text-xs text-slate-400">
          One unified login for Members &amp; Administrators (15-minute JWT session).
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Username or Email
            </label>
            <input
              type="text"
              required
              autoComplete="username"
              value={usernameOrEmail}
              onChange={(e) => setUsernameOrEmail(e.target.value)}
              placeholder="Enter username or email"
              className="w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-fuchsia-400"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Password</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-fuchsia-400"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-purple-500/30 transition hover:brightness-110 disabled:opacity-50"
          >
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-400">
          New to RIXOS?{' '}
          <Link href="/register" className="font-semibold text-fuchsia-300 hover:text-fuchsia-200">
            Create Member Account
          </Link>
        </p>
      </div>
    </main>
  );
}
