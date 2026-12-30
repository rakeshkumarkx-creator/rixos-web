'use client';

import React, { useCallback, useEffect, useState } from 'react';
import PortalShell from '@/components/PortalShell';
import { apiFetch } from '@/lib/api';

interface SettingRow {
  key: string;
  value: string;
  isSecret: boolean;
  version: number;
  updatedAt: string;
}

interface PresetField {
  key: string;
  label: string;
  placeholder: string;
  hint: string;
}

const PLAN_AND_RATE_PRESETS: Array<{ section: string; fields: PresetField[] }> = [
  {
    section: 'Banner & Announcements',
    fields: [
      {
        key: 'MEMBER_ANNOUNCEMENT_BANNER',
        label: 'Member Announcement Banner',
        placeholder: 'Welcome to RIXOS GLOBAL · Daily Spin ROI live!',
        hint: 'Shown as a popup when the member dashboard opens (with a close button), and in the notice strip.',
      },
      {
        key: 'PROMO_BANNER_IMAGE_URL',
        label: 'Promo Banner Image URL',
        placeholder: '/portal/assets/casino/rixos-casino-banner.webp',
        hint: 'Upload an image directly below or paste an image URL. Shown only in the announcement popup on member login — the casino banner at the top stays unchanged.',
      },
    ],
  },
  {
    section: 'Daily ROI & Base Rates',
    fields: [
      {
        key: 'DAILY_ROI_MIN_PCT',
        label: 'Daily Spin ROI Min (%)',
        placeholder: '0.40',
        hint: 'Minimum Daily Spin ROI percentage.',
      },
      {
        key: 'DAILY_ROI_MAX_PCT',
        label: 'Daily Spin ROI Max (%)',
        placeholder: '0.70',
        hint: 'Maximum Daily Spin ROI percentage.',
      },
      {
        key: 'AUTO_ROI_BASE_PCT',
        label: 'Auto ROI Base Rate (%)',
        placeholder: '0.50',
        hint: 'Auto ROI rate when a member misses the daily spin.',
      },
    ],
  },
  {
    section: 'Direct, Generation & Differential Income Rates',
    fields: [
      {
        key: 'DIRECT_REFERRAL_PCT',
        label: 'Direct Referral Rate (%)',
        placeholder: '5',
        hint: 'Direct sponsor bonus percentage.',
      },
      {
        key: 'GENERATION_LEVEL_RATES_JSON',
        label: 'Generation Level Rates (L1–L21 JSON)',
        placeholder: '[15,10,7,5,4,3,3,3,2,2,2,2,2,2,2,1,1,1,1,1,1]',
        hint: 'Percentage share per generation level (21 levels).',
      },
      {
        key: 'DIFFERENTIAL_RATES_JSON',
        label: 'Differential Rank Rates (JSON)',
        placeholder: '[10,15,20,25,30,35,40,45,50]',
        hint: 'Rank differential percentage ladder (Ranks 1–9).',
      },
      {
        key: 'SAME_RANK_EXTRA_PCT',
        label: 'Same Rank Extra (%)',
        placeholder: '20',
        hint: 'Extra bonus % when direct matches your rank.',
      },
    ],
  },
  {
    section: 'Plans, Caps, Fees & Wallet',
    fields: [
      {
        key: 'CAP_MULTIPLIER',
        label: 'Earning Cap Multiplier (X)',
        placeholder: '3',
        hint: 'Default 3X total investment cap.',
      },
      {
        key: 'MIN_DEPOSIT_USDT',
        label: 'Minimum Deposit (USDT)',
        placeholder: '100',
        hint: 'Enforced on deposit verification.',
      },
      {
        key: 'MIN_WITHDRAWAL_USDT',
        label: 'Minimum Withdrawal (USDT)',
        placeholder: '10',
        hint: 'Minimum withdrawal request amount.',
      },
      {
        key: 'WITHDRAWAL_FEE_PCT',
        label: 'Withdrawal Fee (%)',
        placeholder: '5',
        hint: 'Platform deduction % on withdrawal.',
      },
      {
        key: 'COMPANY_DEPOSIT_WALLET_ADDRESS',
        label: 'Company Deposit Wallet',
        placeholder: '0x...',
        hint: 'Members will send deposits to this wallet.',
      },
    ],
  },
];

export default function AdminSettingsPage() {
  const [rows, setRows] = useState<SettingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [isSecret, setIsSecret] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<SettingRow[]>('/admin/settings');
      const list = Array.isArray(res) ? res : [];
      setRows(list);
      const nextDrafts: Record<string, string> = {};
      for (const r of list) {
        if (!r.isSecret) nextDrafts[r.key] = r.value;
      }
      setDrafts(nextDrafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const upsertSetting = async (settingKey: string, settingValue: string, secret = false, note?: string) => {
    setSaving(true);
    setNotice(null);
    try {
      await apiFetch('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          key: settingKey.trim(),
          value: settingValue,
          isSecret: secret,
          reason: note?.trim() || 'Updated via Admin Plan & Rates Control',
        }),
      });
      setNotice({ text: `Setting ${settingKey.trim()} saved and audited.` });
      await load();
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : 'Save failed.', isError: true });
    } finally {
      setSaving(false);
    }
  };

  const handlePromoImageFile = (file: File | null) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setNotice({ text: 'Please upload only a PNG, JPG or WEBP image.', isError: true });
      return;
    }
    if (file.size > 20_000_000) {
      setNotice({ text: 'Image is too large (max 20 MB). Please upload a smaller / compressed image.', isError: true });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      setDrafts((prev) => ({ ...prev, PROMO_BANNER_IMAGE_URL: dataUrl }));
      setNotice({ text: 'Image selected — check the preview and press Save.' });
    };
    reader.onerror = () => setNotice({ text: 'Could not read the image. Please try again.', isError: true });
    reader.readAsDataURL(file);
  };

  const saveCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    await upsertSetting(key, value, isSecret, reason);
    setValue('');
  };

  return (
    <PortalShell requireAdmin>
      <div className="space-y-4">
        <section className="rixos-glass rounded-2xl p-4">
          <h1 className="text-lg font-extrabold text-white sm:text-xl">
            Plan, Rates, Banner &amp; System Settings
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Configure banners, ROI rates, generation/differential percentages, caps, minimums, and company wallet.
            Every change is saved and recorded in the admin activity history.
          </p>
        </section>

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}
        {notice && (
          <div
            className={`rounded-2xl border px-4 py-3 text-xs ${
              notice.isError
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Member-to-Member (P2P) Transfer Toggle */}
        <section className="rixos-glass rounded-2xl p-4" aria-label="P2P transfer setting">
          <h2 className="text-sm font-bold text-white">Member-to-Member (P2P) Transfer</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Members send USDT to another member by Referral ID or username (instant, no fee). The sender chooses the wallet to send from (Main or Earning) and the wallet it should go to (Main or Earning).
            Turn this off to stop all P2P transfers immediately.
          </p>
          {(() => {
            const p2pEnabled = rows.find((r) => r.key === 'P2P_TRANSFER_ENABLED')?.value !== 'false';
            return (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <span className={`rounded-full px-3 py-1 text-[11px] font-black ${p2pEnabled ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>
                  {p2pEnabled ? 'Currently ON' : 'Currently OFF'}
                </span>
                <button
                  type="button"
                  disabled={saving || loading}
                  onClick={() => void upsertSetting('P2P_TRANSFER_ENABLED', p2pEnabled ? 'false' : 'true', false, p2pEnabled ? 'Disabled P2P transfer via Admin Settings' : 'Enabled P2P transfer via Admin Settings')}
                  className={`rounded-xl px-4 py-2 text-xs font-black text-white transition hover:brightness-110 disabled:opacity-50 ${p2pEnabled ? 'bg-gradient-to-r from-rose-600 to-rose-500' : 'bg-gradient-to-r from-emerald-600 to-emerald-500'}`}
                >
                  {p2pEnabled ? 'Disable P2P Transfer' : 'Enable P2P Transfer'}
                </button>
              </div>
            );
          })()}
        </section>

        {/* Structured Plan, Income Rates & Banner Controls */}
        {PLAN_AND_RATE_PRESETS.map((group) => (
          <section key={group.section} className="rixos-glass rounded-2xl p-4">
            <h2 className="text-sm font-bold text-white">{group.section}</h2>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {group.fields.map((field) => (
                <div
                  key={field.key}
                  className="rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3"
                >
                  <div className="text-xs font-bold text-white">{field.label}</div>
                  <div className="mt-0.5 text-[10px] text-slate-400">{field.hint}</div>
                  <div className="mt-2 flex gap-2">
                    <input
                      value={drafts[field.key] ?? ''}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      placeholder={field.placeholder}
                      className="flex-1 rounded-lg border border-purple-500/30 bg-slate-950/70 px-2.5 py-1.5 text-xs text-white placeholder-slate-500"
                    />
                    <button
                      type="button"
                      disabled={saving || !(drafts[field.key] ?? '').trim()}
                      onClick={() => void upsertSetting(field.key, drafts[field.key] ?? '')}
                      className="rounded-lg bg-gradient-to-r from-violet-600 to-violet-600 px-3 py-1.5 text-[11px] font-bold text-white hover:brightness-110 disabled:opacity-40"
                    >
                      Save
                    </button>
                  </div>
                  {field.key === 'PROMO_BANNER_IMAGE_URL' && (
                    <>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <label
                          htmlFor="promo-banner-file"
                          className="cursor-pointer rounded-lg border border-purple-400/50 bg-purple-500/15 px-3 py-1.5 text-[11px] font-bold text-purple-100 transition hover:bg-purple-500/25"
                        >
                          Upload Image Directly
                        </label>
                        <input
                          id="promo-banner-file"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            handlePromoImageFile(e.target.files?.[0] ?? null);
                            e.target.value = '';
                          }}
                        />
                        <span className="text-[10px] text-slate-400">PNG/JPG/WEBP, max ~20 MB — or paste a URL above</span>
                      </div>
                      {(drafts[field.key] ?? '').startsWith('data:image') && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={drafts[field.key]}
                          alt="Promo banner preview"
                          className="mt-2 h-24 w-full rounded-lg bg-black/40 object-contain"
                        />
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}

        {/* Current Stored Settings */}
        <section className="rixos-glass rounded-2xl p-4">
          <h2 className="text-sm font-bold text-white">All Stored Settings</h2>
          {loading ? (
            <p className="py-6 text-center text-xs text-slate-300">Loading settings…</p>
          ) : rows.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">
              No stored settings yet. Save any control above or add a custom key below.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {rows.map((r) => (
                <div
                  key={r.key}
                  className="flex flex-col justify-between gap-1 rounded-xl border border-purple-500/25 bg-[#110c23]/90 p-3 sm:flex-row sm:items-center"
                >
                  <div className="text-[11px] text-slate-300">
                    <span className="font-bold text-white">{r.key}</span>{' '}
                    <span className="text-slate-500">v{r.version}</span>
                    <div className="break-all text-slate-400">{r.value}</div>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {r.isSecret ? 'SECRET' : 'plain'} · {new Date(r.updatedAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Custom Setting Form */}
        <section className="rixos-glass rounded-2xl p-4">
          <h2 className="text-sm font-bold text-white">Upsert Custom Setting</h2>
          <form onSubmit={saveCustom} className="mt-3 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-[11px] text-slate-400">
                Key
                <input
                  required
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder="Pick a name from the list above"
                  className="mt-1 w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500"
                />
              </label>
              <label className="text-[11px] text-slate-400">
                Value
                <input
                  required
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="New value"
                  className="mt-1 w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500"
                />
              </label>
            </div>
            <label className="text-[11px] text-slate-400">
              Reason (recorded in audit history)
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why is this changing?"
                className="mt-1 w-full rounded-xl border border-purple-500/30 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500"
              />
            </label>
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={isSecret}
                  onChange={(e) => setIsSecret(e.target.checked)}
                />
                Encrypt as secret
              </label>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-gradient-to-r from-violet-600 to-violet-600 px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Setting'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </PortalShell>
  );
}
