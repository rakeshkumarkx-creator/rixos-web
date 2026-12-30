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
    email?: string;
    referralCode?: string;
    role: string;
  };
}

interface SuccessDetails {
  username: string;
  email: string;
  password: string;
  phone: string;
  transactionPassword: string;
  referralCode: string;
  sponsorReferralCode: string;
  registeredAt: Date;
}

const PACKAGE_OPTIONS = [
  { id: '', label: 'Select Package Later (Optional)' },
  { id: '100', label: '$100 USDT — Starter' },
  { id: '500', label: '$500 USDT — Builder' },
  { id: '1000', label: '$1,000 USDT — Pro' },
  { id: '2500', label: '$2,500 USDT — Executive' },
  { id: '5000', label: '$5,000 USDT — Crown' },
];

export default function PortalRegisterPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('');
  const [txnPin, setTxnPin] = useState('');
  const [sponsorReferralCode, setSponsorReferralCode] = useState('');
  const [preferredPackage, setPreferredPackage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [successDetails, setSuccessDetails] = useState<SuccessDetails | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [refApplied, setRefApplied] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    if (ref) {
      setSponsorReferralCode(ref);
      setRefApplied(true);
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
          ...(phone.trim() ? { phone: phone.trim() } : {}),
          ...(gender ? { gender } : {}),
          ...(txnPin.trim() ? { transactionPassword: txnPin.trim() } : {}),
          ...(sponsorReferralCode.trim() ? { sponsorReferralCode: sponsorReferralCode.trim() } : {}),
          ...(preferredPackage ? { preferredPackage } : {}),
        }),
      });
      if (data.accessToken) setAccessToken(data.accessToken);
      if (data.user) {
        // Show the login details right away (ID + password), like a
        // post-registration confirmation screen, instead of silently
        // redirecting. Session is already set by the API response.
        setSuccessDetails({
          username: data.user.username || username.trim(),
          email: data.user.email || email.trim(),
          password,
          phone: phone.trim(),
          transactionPassword: txnPin.trim(),
          referralCode: data.user.referralCode ?? '',
          sponsorReferralCode: sponsorReferralCode.trim(),
          registeredAt: new Date(),
        });
        setLoading(false);
      } else {
        setSuccess('Account created successfully. Redirecting to login…');
        setTimeout(() => router.push('/login'), 1200);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
      setLoading(false);
    }
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1500);
    } catch {
      setCopiedField(null);
    }
  };

  return (
    <main className="relative flex min-h-screen justify-center overflow-hidden bg-[#05030d] px-4 py-5 sm:py-10">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-violet-600/30 blur-[120px]" />
        <div className="absolute -right-24 top-1/4 h-96 w-96 rounded-full bg-cyan-500/25 blur-[130px]" />
        <div className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-violet-600/30 blur-[120px]" />
      </div>

      <div className="relative z-10 m-auto w-full max-w-md rounded-3xl border border-white/20 auth-dark-card bg-white/[0.07] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.65)] backdrop-blur-2xl sm:p-8">
        <div className="mb-3.5 flex items-center gap-3 sm:mb-5">
          <img
            src="/portal/assets/rixos-logo-official.webp"
            alt="RIXOS GLOBAL"
            className="h-11 w-28 object-contain sm:h-16 sm:w-36"
          />
          <div>
            <div className="text-[10px] font-semibold tracking-[0.18em] text-slate-300">MEMBER REGISTRATION</div>
          </div>
        </div>

{successDetails ? (
          <div>
            <div className="text-center">
              <div className="text-lg font-black tracking-wide text-emerald-400 sm:text-xl">🎉 CONGRATULATIONS</div>
              <p className="mt-2 text-sm leading-relaxed text-slate-200">
                Your registration is successful! Please find your login details below:
              </p>
            </div>
            <div className="mt-3">
              {[
                { label: 'Name', value: successDetails.username, color: 'text-rose-300', copyKey: null as string | null },
                { label: 'Login ID', value: successDetails.username, color: 'text-emerald-300', copyKey: 'login-id' },
                { label: 'Password', value: successDetails.password, color: 'text-sky-300', copyKey: 'password' },
                ...(successDetails.transactionPassword
                  ? [{ label: 'Txn Password', value: successDetails.transactionPassword, color: 'text-sky-300', copyKey: 'txn-password' as string | null }]
                  : []),
                ...(successDetails.referralCode
                  ? [{ label: 'Referral ID', value: successDetails.referralCode, color: 'text-violet-300', copyKey: 'referral-id' as string | null }]
                  : []),
                ...(successDetails.sponsorReferralCode
                  ? [{ label: 'Sponsor Code', value: successDetails.sponsorReferralCode, color: 'text-violet-300', copyKey: null as string | null }]
                  : []),
                {
                  label: 'Register Date',
                  value: successDetails.registeredAt.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }),
                  color: 'text-sky-300',
                  copyKey: null as string | null,
                },
                { label: 'Email ID', value: successDetails.email, color: 'text-sky-300', copyKey: null as string | null },
                ...(successDetails.phone
                  ? [{ label: 'Mobile No.', value: successDetails.phone, color: 'text-sky-300', copyKey: null as string | null }]
                  : []),
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-3 border-b border-white/10 py-2 sm:py-3">
                  <span className="shrink-0 text-sm font-semibold text-slate-200">{row.label}</span>
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={`truncate text-sm font-bold ${row.color}`}>{row.value}</span>
                    {row.copyKey && (
                      <button
                        type="button"
                        onClick={() => void copyText(row.copyKey as string, row.value)}
                        className="shrink-0 rounded-md border border-white/25 px-2 py-0.5 text-[10px] font-bold text-slate-200 transition hover:bg-white/10 active:scale-[0.97]"
                      >
                        {copiedField === row.copyKey ? 'Copied' : 'Copy'}
                      </button>
                    )}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-center text-[11px] leading-relaxed text-slate-400">
              Please save your Login ID and Password safely — you will need them every time you login.
            </p>
            <button
              type="button"
              onClick={() => router.push(preferredPackage ? '/dashboard/packages' : '/dashboard')}
              className="mt-4 w-full rounded-xl bg-gradient-to-r from-violet-600 to-violet-600 py-3 text-sm font-black text-white shadow-[0_10px_30px_rgba(192,38,211,0.4)] transition hover:brightness-110 active:scale-[0.99]"
            >
              Login Now
            </button>
            <button
              type="button"
              onClick={() =>
                void copyText(
                  'all',
                  [
                    `Name: ${successDetails.username}`,
                    `Login ID: ${successDetails.username}`,
                    `Password: ${successDetails.password}`,
                    ...(successDetails.transactionPassword ? [`Txn Password: ${successDetails.transactionPassword}`] : []),
                    ...(successDetails.referralCode ? [`Referral ID: ${successDetails.referralCode}`] : []),
                    `Email ID: ${successDetails.email}`,
                    ...(successDetails.phone ? [`Mobile No.: ${successDetails.phone}`] : []),
                  ].join('\n'),
                )
              }
              className="mt-2 w-full rounded-xl border border-white/25 bg-white/[0.06] py-2.5 text-xs font-bold text-slate-200 transition hover:bg-white/10 active:scale-[0.99]"
            >
              {copiedField === 'all' ? 'Copied!' : 'Copy All Details'}
            </button>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="space-y-2.5 sm:space-y-3.5">
          <input
            type="text"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="User Name"
            autoComplete="username"
            aria-label="Username"
            className="w-full rounded-xl border border-white/25 bg-white/[0.06] px-4 py-2.5 text-base text-white placeholder-slate-300/70 sm:text-sm outline-none focus:border-violet-400"
          />

          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email Address"
            aria-label="Email"
            className="w-full rounded-xl border border-white/25 bg-white/[0.06] px-4 py-2.5 text-base text-white placeholder-slate-300/70 sm:text-sm outline-none focus:border-violet-400"
          />

          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Mobile Number (Optional)"
            autoComplete="tel"
            aria-label="Mobile Number (Optional)"
            className="w-full rounded-xl border border-white/25 bg-white/[0.06] px-4 py-2.5 text-base text-white placeholder-slate-300/70 sm:text-sm outline-none focus:border-violet-400"
          />

          <select
            value={gender}
            onChange={(e) => setGender(e.target.value)}
            aria-label="Gender (Optional)"
            className="w-full rounded-xl border border-white/25 bg-[#120d26] px-4 py-2.5 text-base text-white sm:text-sm outline-none focus:border-violet-400"
          >
            <option value="">Gender (Optional)</option>
            <option value="MALE">Male</option>
            <option value="FEMALE">Female</option>
          </select>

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
              className="w-full rounded-xl border border-white/25 bg-white/[0.06] py-2.5 pl-4 pr-11 text-base text-white placeholder-slate-300/70 sm:text-sm outline-none focus:border-violet-400"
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

          <div>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={txnPin}
              onChange={(e) => setTxnPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Transaction Password (6-digit PIN, optional)"
              autoComplete="new-password"
              aria-label="Transaction Password (6-digit PIN, optional)"
              className="w-full rounded-xl border border-white/25 bg-white/[0.06] px-4 py-2.5 text-base text-white placeholder-slate-300/70 sm:text-sm outline-none focus:border-violet-400"
            />
            <p className="mt-1 text-[11px] text-slate-400">Used to confirm every withdrawal. You can also set it later from Profile → Security.</p>
          </div>

          <select
            value={preferredPackage}
            onChange={(e) => setPreferredPackage(e.target.value)}
            aria-label="Select Package (Optional)"
            className="w-full rounded-xl border border-white/25 bg-[#120d26] px-4 py-2.5 text-base text-white sm:text-sm outline-none focus:border-violet-400"
          >
            {PACKAGE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={sponsorReferralCode}
            onChange={(e) => setSponsorReferralCode(e.target.value)}
            placeholder="Referral Code (Optional)"
            aria-label="Referral Code (Optional)"
            className="w-full rounded-xl border border-white/25 bg-white/[0.06] px-3.5 py-2.5 text-xs text-white placeholder-slate-300/70 outline-none focus:border-violet-400"
          />
          {refApplied && (
            <p className="text-[11px] text-emerald-300">Sponsor code applied from your invite link.</p>
          )}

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
            className="w-full rounded-xl border border-white/40 bg-white/10 py-3 text-sm font-bold text-white shadow-lg transition hover:border-violet-400 hover:bg-gradient-to-r hover:from-violet-600/80 hover:to-violet-600/80 disabled:opacity-50"
          >
            {loading ? 'Creating account…' : 'Create Member Account'}
          </button>
        </form>
        )}

        <p className="mt-5 text-center text-xs text-slate-200">
          Already have an account?{' '}
          <Link href="/login" className="font-bold text-violet-300 hover:text-violet-200">
            Login
          </Link>
        </p>
      </div>
    </main>
  );
}
