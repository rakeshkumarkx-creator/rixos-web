'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch, setAccessToken } from '@/lib/api';

interface RegisterResponse {
  accessToken?: string;
  user?: {
    userId: string;
    username: string;
    role: string;
  };
}

export default function PortalRegisterPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [bep20WalletAddress, setBep20WalletAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<RegisterResponse>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username,
          email,
          password,
          referralCode,
          ...(bep20WalletAddress.trim() ? { bep20WalletAddress: bep20WalletAddress.trim() } : {}),
        }),
      });
      if (data.accessToken) {
        setAccessToken(data.accessToken);
        router.push('/dashboard');
      } else {
        router.push('/login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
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
            <p className="text-xs text-purple-300/80">Member Registration</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Username</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Choose a username"
              className="w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-fuchsia-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-fuchsia-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Password (min 8 chars)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-fuchsia-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Sponsor Referral Code
            </label>
            <input
              type="text"
              required
              value={referralCode}
              onChange={(e) => setReferralCode(e.target.value)}
              placeholder="Required sponsor code"
              className="w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-fuchsia-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              BEP-20 Wallet Address (Optional)
            </label>
            <input
              type="text"
              value={bep20WalletAddress}
              onChange={(e) => setBep20WalletAddress(e.target.value)}
              placeholder="0x..."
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
            {loading ? 'Creating Account…' : 'Register Member'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-400">
          Already registered?{' '}
          <Link href="/login" className="font-semibold text-fuchsia-300 hover:text-fuchsia-200">
            Sign In
          </Link>
        </p>
      </div>
    </main>
  );
}
