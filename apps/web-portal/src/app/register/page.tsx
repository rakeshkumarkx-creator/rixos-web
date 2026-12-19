'use client';

import React, { useEffect, useState } from 'react';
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

const PACKAGE_OPTIONS = [
  { id: '', label: 'Select Package Later (Optional)' },
  { id: '100', label: '$100 USDT — Starter' },
  { id: '500', label: '$500 USDT — Builder' },
  { id: '1000', label: '$1,000 USDT — Pro' },
  { id: '2500', label: '$2,500 USDT — Executive' },
  { id: '6000', label: '$6,000 USDT — Crown' },
];

export default function PortalRegisterPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [sponsorReferralCode, setSponsorReferralCode] = useState('');
  const [placementSide, setPlacementSide] = useState<'' | 'LEFT' | 'RIGHT'>('');
  const [preferredPackage, setPreferredPackage] = useState('');
  const [bep20WalletAddress, setBep20WalletAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [refApplied, setRefApplied] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    const side = params.get('side')?.toUpperCase();
    if (ref) {
      setSponsorReferralCode(ref);
      setRefApplied(true);
    }
    if (side === 'LEFT' || side === 'RIGHT') {
      setPlacementSide(side);
    }
  }, []);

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
          ...(sponsorReferralCode.trim() ? { sponsorReferralCode: sponsorReferralCode.trim() } : {}),
          ...(placementSide ? { placementSide } : {}),
          ...(preferredPackage ? { preferredPackage } : {}),
          ...(bep20WalletAddress.trim() ? { bep20WalletAddress: bep20WalletAddress.trim() } : {}),
        }),
      });
      if (data.accessToken) {
        setAccessToken(data.accessToken);
        router.push(preferredPackage ? '/dashboard/packages' : '/dashboard');
      } else {
        setSuccess('Account created successfully. Redirecting to login…');
        setTimeout(() => router.push('/login'), 1200);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
      setLoading(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#05030d] px-4 py-10">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-fuchsia-600/30 blur-[120px]" />
        <div className="absolute -right-24 top-1/4 h-96 w-96 rounded-full bg-cyan-500/25 blur-[130px]" />
        <div className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-violet-600/30 blur-[120px]" />
      </div>

      <div className="relative z-10 w-full max-w-md rounded-3xl border border-white/20 bg-white/[0.07] p-7 shadow-[0_24px_80px_rgba(0,0,0,0.65)] backdrop-blur-2xl sm:p-8">
        <div className="mb-5 flex items-center gap-3">
          <img
            src="/portal/assets/rixos-logo.jpg"
            alt="RIXOS GLOBAL"
            className="h-10 w-10 rounded-xl border border-white/25 object-cover"
          />
          <div>
            <h1 className="text-2xl font-black tracking-tight text-white">Create Account</h1>
            <p className="text-xs text-slate-300">RIXOS GLOBAL · Member Registration</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <input
            type="text"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="User Name"
            autoComplete="username"
            aria-label="Username"
            className="w-full rounded-xl border border-white/25 bg-white/[0.06] px-4 py-2.5 text-sm text-white placeholder-slate-300/70 outline-none focus:border-fuchsia-400"
          />

          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email Address"
            aria-label="Email"
            className="w-full rounded-xl border border-white/25 bg-white/[0.06] px-4 py-2.5 text-sm text-white placeholder-slate-300/70 outline-none focus:border-fuchsia-400"
          />

          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 8 chars)"
              autoComplete="new-password"
              aria-label="Password"
              className="w-full rounded-xl border border-white/25 bg-white/[0.06] py-2.5 pl-4 pr-11 text-sm text-white placeholder-slate-300/70 outline-none focus:border-fuchsia-400"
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

          <select
            value={preferredPackage}
            onChange={(e) => setPreferredPackage(e.target.value)}
            aria-label="Select Package (Optional)"
            className="w-full rounded-xl border border-white/25 bg-[#120d26] px-4 py-2.5 text-sm text-white outline-none focus:border-fuchsia-400"
          >
            {PACKAGE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={sponsorReferralCode}
              onChange={(e) => setSponsorReferralCode(e.target.value)}
              placeholder="Referral Code (Optional)"
              aria-label="Referral Code (Optional)"
              className="w-full rounded-xl border border-white/25 bg-white/[0.06] px-3.5 py-2.5 text-xs text-white placeholder-slate-300/70 outline-none focus:border-fuchsia-400"
            />
            <select
              value={placementSide}
              onChange={(e) => setPlacementSide(e.target.value as '' | 'LEFT' | 'RIGHT')}
              aria-label="Placement Side (Optional)"
              className="w-full rounded-xl border border-white/25 bg-[#120d26] px-3 py-2.5 text-xs text-white outline-none focus:border-fuchsia-400"
            >
              <option value="">Side: Optional</option>
              <option value="LEFT">Left Leg</option>
              <option value="RIGHT">Right Leg</option>
            </select>
          </div>
          {refApplied && (
            <p className="text-[11px] text-emerald-300">Sponsor code applied from your invite link.</p>
          )}

          <input
            type="text"
            value={bep20WalletAddress}
            onChange={(e) => setBep20WalletAddress(e.target.value)}
            placeholder="BEP-20 Wallet 0x... (Optional)"
            aria-label="BEP-20 Wallet Address (Optional)"
            className="w-full rounded-xl border border-white/25 bg-white/[0.06] px-4 py-2.5 text-xs text-white placeholder-slate-300/70 outline-none focus:border-fuchsia-400"
          />

          {success && (
            <div className="rounded-xl border border-emerald-400/50 bg-emerald-500/20 px-3 py-2 text-xs text-emerald-100">
              {success}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-400/50 bg-rose-500/20 px-3 py-2 text-xs text-rose-100">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl border border-white/40 bg-white/10 py-3 text-sm font-bold text-white shadow-lg transition hover:border-fuchsia-400 hover:bg-gradient-to-r hover:from-violet-600/80 hover:to-fuchsia-600/80 disabled:opacity-50"
          >
            {loading ? 'Creating account…' : 'Create Member Account'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-200">
          Already have an account?{' '}
          <Link href="/login" className="font-bold text-fuchsia-300 hover:text-fuchsia-200">
            Login
          </Link>
        </p>
      </div>
    </main>
  );
}
