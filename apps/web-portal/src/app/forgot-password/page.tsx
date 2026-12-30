'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({
          usernameOrEmail: usernameOrEmail.trim(),
          ...(contactEmail.trim() ? { contactEmail: contactEmail.trim() } : {}),
          ...(message.trim() ? { message: message.trim() } : {}),
        }),
      });
      setSuccess(
        data.message ||
          'Request received. Our support team will contact you to reset your password.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#05030d] px-4 py-10">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-violet-600/30 blur-[120px]" />
        <div className="absolute -right-24 top-1/4 h-96 w-96 rounded-full bg-cyan-500/25 blur-[130px]" />
        <div className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-violet-600/30 blur-[120px]" />
      </div>

      <div className="auth-dark-card relative z-10 w-full max-w-md rounded-3xl border border-white/20 bg-white/[0.07] p-7 shadow-[0_24px_80px_rgba(0,0,0,0.65)] backdrop-blur-2xl sm:p-8">
        <div className="mb-5 text-center">
          <img
            src="/portal/assets/rixos-logo-official.webp"
            alt="RIXOS GLOBAL"
            className="mx-auto h-16 w-36 object-contain"
          />
          <div className="mt-3 text-[10px] font-semibold tracking-[0.18em] text-slate-300">PASSWORD RECOVERY</div>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-white">Forgot Password?</h1>
          <p className="mx-auto mt-2 max-w-xs text-xs leading-relaxed text-slate-300">
            No worries — tell us your username or registered email and our support team will reset your password and contact you.
          </p>
        </div>

        {success ? (
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-emerald-400/50 bg-emerald-500/15" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="h-7 w-7 text-emerald-300" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
            </div>
            <p className="mt-3 rounded-xl border border-emerald-400/50 bg-emerald-500/20 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-100">
              {success}
            </p>
            <p className="mt-2 text-[11px] text-slate-400">
              Please keep the email or phone you shared with us handy so support can reach you quickly.
            </p>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
              After your login password is reset, set a new Transaction Password anytime from{' '}
              <strong className="text-slate-200">Profile → Security</strong> using your new account password.
            </p>
            <Link
              href="/login"
              className="mt-4 block w-full rounded-xl border border-white/40 bg-white/10 py-3 text-center text-sm font-bold text-white shadow-lg transition hover:border-violet-400 hover:bg-gradient-to-r hover:from-violet-600/80 hover:to-violet-600/80"
            >
              Back to Login
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300" htmlFor="forgot-identifier">Username or Registered Email</label>
              <input
                id="forgot-identifier"
                type="text"
                required
                value={usernameOrEmail}
                onChange={(e) => setUsernameOrEmail(e.target.value)}
                placeholder="User Name or Email"
                autoComplete="username"
                className="w-full rounded-xl border border-white/25 bg-white/[0.06] px-4 py-2.5 text-sm text-white placeholder-slate-300/70 outline-none focus:border-violet-400"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300" htmlFor="forgot-contact">Contact Email (optional)</label>
              <input
                id="forgot-contact"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="Best email to reach you"
                autoComplete="email"
                className="w-full rounded-xl border border-white/25 bg-white/[0.06] px-4 py-2.5 text-sm text-white placeholder-slate-300/70 outline-none focus:border-violet-400"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300" htmlFor="forgot-message">Message for Support (optional)</label>
              <textarea
                id="forgot-message"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Anything support should know (e.g. your phone number)"
                rows={3}
                className="w-full resize-none rounded-xl border border-white/25 bg-white/[0.06] px-4 py-2.5 text-sm text-white placeholder-slate-300/70 outline-none focus:border-violet-400"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-rose-400/50 bg-rose-500/20 px-3.5 py-2 text-xs text-rose-100">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl border border-white/40 bg-white/10 py-3 text-sm font-bold text-white shadow-lg transition hover:border-violet-400 hover:bg-gradient-to-r hover:from-violet-600/80 hover:to-violet-600/80 disabled:opacity-50"
            >
              {loading ? 'Sending request…' : 'Request Password Reset'}
            </button>
          </form>
        )}

        <p className="mt-5 text-center text-xs text-slate-200">
          Remembered it?{' '}
          <Link href="/login" className="font-bold text-violet-300 hover:text-violet-200">
            Back to Login
          </Link>
        </p>
      </div>
    </main>
  );
}
