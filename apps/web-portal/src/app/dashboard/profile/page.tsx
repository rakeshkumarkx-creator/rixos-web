'use client';

import React, { useCallback, useEffect, useState } from 'react';
import PortalShell from '@/components/PortalShell';
import { apiFetch } from '@/lib/api';

interface OverviewResponse {
  user: {
    id: string;
    username: string;
    email: string;
    role: string;
    referralCode: string;
    sponsorId: string | null;
    bep20WalletAddress: string | null;
    phone?: string | null;
    profilePhotoUrl?: string | null;
    isWorking: boolean;
    activeDirectCount: number;
    differentialRankId: number;
    rankName: string | null;
    rankDifferentialPct: number;
    unlockedGenerationLevels: number;
    createdAt: string;
  };
  capSummary: {
    capMultiplier: number;
    isWorking: boolean;
  };
}

const inputClass =
  'w-full rounded-xl border border-purple-400/30 bg-[#120d26] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-fuchsia-400';

export default function MemberProfilePage() {
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [wallet, setWallet] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMsg, setPhotoMsg] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [pwSaving, setPwSaving] = useState(false);

  const loadProfile = useCallback(async () => {
    try {
      const data = await apiFetch<OverviewResponse>('/members/overview');
      setOverview(data);
      setUsername(data.user.username);
      setPhone(data.user.phone ?? '');
      setWallet(data.user.bep20WalletAddress ?? '');
      setPhotoUrl(data.user.profilePhotoUrl ?? null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    setSaveErr(null);
    try {
      await apiFetch('/members/me', {
        method: 'PATCH',
        body: JSON.stringify({
          username: username.trim(),
          phone: phone.trim() || null,
          bep20WalletAddress: wallet.trim() || null,
        }),
      });
      setSaveMsg('Profile updated successfully.');
      await loadProfile();
    } catch (err) {
      setSaveErr(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoMsg(null);
    setSaveErr(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setSaveErr('Photo must be PNG, JPG or WEBP.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result ?? '');
      if (dataUrl.length > 700_000) {
        setSaveErr('Photo is too large (max about 512 KB). Please choose a smaller image.');
        return;
      }
      setPhotoBusy(true);
      try {
        await apiFetch('/members/me/photo', {
          method: 'POST',
          body: JSON.stringify({ photoDataUrl: dataUrl }),
        });
        setPhotoUrl(dataUrl);
        setPhotoMsg('Profile photo updated.');
      } catch (err) {
        setSaveErr(err instanceof Error ? err.message : 'Unable to upload photo.');
      } finally {
        setPhotoBusy(false);
      }
    };
    reader.readAsDataURL(file);
  };

  if (loading) {
    return (
      <PortalShell>
        <p className="py-8 text-center text-xs text-slate-300">Loading profile…</p>
      </PortalShell>
    );
  }

  const user = overview?.user;
  const initials = user ? user.username.slice(0, 2).toUpperCase() : 'ME';

  return (
    <PortalShell>
      <div className="space-y-5">
        {/* Profile header */}
        <section className="rixos-glass portfolio-glow rixos-enter rounded-3xl p-4 sm:p-5" id="profile-top">
          <div className="flex flex-wrap items-center gap-4">
            {photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photoUrl}
                alt="Profile photo"
                className="h-16 w-16 rounded-2xl border border-fuchsia-400/50 object-cover shadow-[0_0_20px_rgba(168,85,247,0.45)]"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-fuchsia-400/50 bg-gradient-to-br from-violet-600/80 to-fuchsia-600/70 text-lg font-black text-white shadow-[0_0_20px_rgba(168,85,247,0.45)]">
                {initials}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-fuchsia-300">My Profile</div>
              <h1 className="truncate text-xl font-black text-white sm:text-2xl">{user?.username ?? 'Member'}</h1>
              <p className="truncate text-xs text-slate-300">
                {user?.email} · ID {user?.referralCode}
              </p>
            </div>
            <a
              href="#change-password"
              className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-fuchsia-600/30 transition hover:brightness-110"
            >
              Change Password
            </a>
          </div>
          {error && <p className="mt-3 text-xs text-rose-300">{error}</p>}
        </section>

        {/* Edit profile */}
        <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" style={{ animationDelay: '90ms' }} id="edit-profile" aria-label="Edit profile">
          <h2 className="text-sm font-bold uppercase tracking-widest text-fuchsia-300">Edit Profile</h2>

          <div className="rixos-tile mt-4 flex flex-wrap items-center gap-4 rounded-2xl p-4">
            {photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photoUrl} alt="Current profile" className="h-20 w-20 rounded-2xl border border-purple-400/40 object-cover" />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-purple-400/40 bg-gradient-to-br from-violet-600/70 to-blue-600/70 text-xl font-black text-white">
                {initials}
              </div>
            )}
            <div>
              <label
                htmlFor="profile-photo-input"
                className="inline-flex cursor-pointer items-center rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-fuchsia-600/30 transition hover:brightness-110"
              >
                {photoBusy ? 'Uploading…' : 'Upload Photo'}
              </label>
              <input
                id="profile-photo-input"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handlePhotoChange}
              />
              <p className="mt-2 text-[11px] text-slate-400">PNG, JPG or WEBP · max about 512 KB · saved securely on your account</p>
              {photoMsg && <p className="mt-1 text-xs text-emerald-300">{photoMsg}</p>}
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="mt-4 space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300" htmlFor="profile-username">Username</label>
              <input id="profile-username" type="text" required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Your username" autoComplete="username" className={inputClass} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Email (login ID)</label>
              <input type="email" readOnly value={user?.email ?? ''} className={`${inputClass} opacity-70`} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300" htmlFor="profile-phone">Phone Number</label>
              <input id="profile-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" autoComplete="tel" className={inputClass} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300" htmlFor="profile-wallet">Withdrawal Wallet (BEP-20 USDT)</label>
              <input id="profile-wallet" type="text" value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="0x..." className={`${inputClass} font-mono`} />
              <p className="mt-1 text-[11px] text-slate-400">Withdrawals are sent to this wallet. Double-check the address before saving.</p>
            </div>

            {saveMsg && <p className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">{saveMsg}</p>}
            {saveErr && <p className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{saveErr}</p>}

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-blue-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-purple-500/30 transition hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save Profile'}
            </button>
          </form>
        </section>

        {/* Account info (read-only) */}
        {user && (
          <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" style={{ animationDelay: '180ms' }} aria-label="Account information">
            <h2 className="text-sm font-bold uppercase tracking-widest text-fuchsia-300">Account Information</h2>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                ['Status', user.isWorking ? `Working (${overview?.capSummary.capMultiplier ?? 3}X cap)` : `Non-Working (${overview?.capSummary.capMultiplier ?? 3}X cap)`],
                ['Active Directs', String(user.activeDirectCount)],
                ['Generation Levels', `${user.unlockedGenerationLevels} / 21`],
                ['Sponsor ID', user.sponsorId ?? '—'],
              ].map(([k, v]) => (
                <div key={k} className="rixos-tile rounded-xl px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wide text-slate-400">{k}</div>
                  <div className="mt-0.5 break-all text-xs font-semibold text-white">{v}</div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-slate-500">
              Income, rank progress and rewards live on your Dashboard, Differential and Income Reports — this page is only for your account settings.
            </p>
          </section>
        )}

        {/* Security */}
        <section className="rixos-glass rixos-enter scroll-mt-24 rounded-3xl p-4 sm:p-5" style={{ animationDelay: '270ms' }} id="change-password">
          <h2 className="text-sm font-bold text-white">Security · Change Password</h2>
          <p className="mt-0.5 text-[11px] text-slate-400">Update your account password (minimum 8 characters).</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setPwSaving(true);
              setPwMsg(null);
              setPwErr(null);
              try {
                await apiFetch('/auth/change-password', {
                  method: 'POST',
                  body: JSON.stringify({ currentPassword, newPassword }),
                });
                setPwMsg('Password updated successfully.');
                setCurrentPassword('');
                setNewPassword('');
              } catch (err) {
                setPwErr(err instanceof Error ? err.message : 'Unable to change password.');
              } finally {
                setPwSaving(false);
              }
            }}
            className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3"
          >
            <input type="password" required autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Current password" className="rounded-xl border border-purple-400/30 bg-[#120d26] px-3 py-2.5 text-xs text-white placeholder:text-slate-500" />
            <input type="password" required minLength={8} autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password (8+ chars)" className="rounded-xl border border-purple-400/30 bg-[#120d26] px-3 py-2.5 text-xs text-white placeholder:text-slate-500" />
            <button type="submit" disabled={pwSaving} className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-fuchsia-600/30 transition hover:brightness-110 disabled:opacity-50">
              {pwSaving ? 'Updating…' : 'Update Password'}
            </button>
          </form>
          {pwMsg && <p className="mt-2 text-xs text-emerald-300">{pwMsg}</p>}
          {pwErr && <p className="mt-2 text-xs text-rose-300">{pwErr}</p>}
        </section>
      </div>
    </PortalShell>
  );
}
