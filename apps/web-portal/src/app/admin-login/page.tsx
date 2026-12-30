'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch, clearAccessToken, isAdminRole, logoutSession, setAccessToken, UserRole } from '@/lib/api';

interface LoginResponse {
  accessToken?: string;
  user: {
    id?: string;
    userId?: string;
    username: string;
    role: UserRole;
  };
}

export default function AdminLoginPage() {
  const router = useRouter();
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ usernameOrEmail, password, rememberMe }),
      });
      if (!isAdminRole(data.user.role)) {
        // This entry is for administrators only; end the member session.
        clearAccessToken();
        await logoutSession().catch(() => undefined);
        setError('This login is for administrators only. Please use Member Login.');
        setLoading(false);
        return;
      }
      if (data.accessToken) setAccessToken(data.accessToken);
      router.push('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
      setLoading(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#05030d] px-4 py-10">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-violet-600/25 blur-[120px]" />
        <div className="absolute -right-24 top-1/4 h-96 w-96 rounded-full bg-indigo-500/20 blur-[130px]" />
        <div className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-purple-700/25 blur-[120px]" />
      </div>

      <div className="auth-dark-card relative z-10 w-full max-w-md rounded-3xl border border-white/20 bg-white/[0.07] p-7 shadow-[0_24px_80px_rgba(0,0,0,0.65)] backdrop-blur-2xl sm:p-9">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/portal/assets/rixos-logo-official.webp"
              alt="RIXOS GLOBAL"
              className="h-16 w-36 object-contain"
            />
            <div>
              <div className="text-[10px] font-semibold tracking-[0.18em] text-slate-300">ADMIN PORTAL</div>
            </div>
          </div>
          <span className="rounded-full border border-violet-300/40 bg-violet-400/10 px-2.5 py-0.5 text-[10px] font-bold text-violet-200">
            ADMIN
          </span>
        </div>

        <h1 className="text-3xl font-black tracking-tight text-white">Admin Login</h1>
        <p className="mt-1 text-xs text-slate-300">
          Authorized administrators only · Opens the admin control room.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <input
            type="text"
            required
            autoComplete="username"
            value={usernameOrEmail}
            onChange={(e) => setUsernameOrEmail(e.target.value)}
            placeholder="Admin Username or Email"
            aria-label="Admin Username or Email"
            className="w-full rounded-xl border border-white/25 bg-white/[0.06] py-3 pl-4 pr-4 text-sm text-white placeholder-slate-300/70 outline-none transition focus:border-violet-400 focus:bg-white/[0.1]"
          />
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              aria-label="Password"
              className="w-full rounded-xl border border-white/25 bg-white/[0.06] py-3 pl-4 pr-11 text-sm text-white placeholder-slate-300/70 outline-none transition focus:border-violet-400 focus:bg-white/[0.1]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-200/80 hover:text-white"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-white/30 bg-transparent accent-violet-500"
              />
              Remember me
            </label>
            <Link href="/forgot-password" className="text-xs font-bold text-violet-300 hover:text-violet-200">
              Forgot Password?
            </Link>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-400/50 bg-rose-500/20 px-3.5 py-2 text-xs text-rose-100">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-purple-700 py-3 text-sm font-bold text-white shadow-lg shadow-purple-900/40 transition hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
          >
            {loading ? 'Signing in…' : 'Login to Admin'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-200">
          Not an administrator?{' '}
          <Link href="/login" className="font-bold text-violet-300 hover:text-violet-200">
            Member Login
          </Link>
        </p>
      </div>
    </main>
  );
}
