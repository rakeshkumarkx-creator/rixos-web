'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { apiFetch } from '@/lib/api';

interface SupportTicketRow {
  id: string;
  userId: string;
  subject: string;
  category: string;
  priority: string;
  message: string;
  status: string;
  adminReply: string | null;
  createdAt: string;
  user?: { username: string; email: string } | null;
}

const STATUSES = ['OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED'] as const;
type StatusFilter = 'ALL' | (typeof STATUSES)[number];

const STATUS_TONE: Record<string, string> = {
  OPEN: 'border-violet-400/50 bg-violet-500/15 text-violet-200',
  IN_REVIEW: 'border-sky-400/50 bg-sky-500/15 text-sky-200',
  RESOLVED: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
  CLOSED: 'border-white/15 bg-white/5 text-slate-400',
};

const PRIORITY_TONE: Record<string, string> = {
  High: 'border-rose-400/50 bg-rose-500/15 text-rose-200',
  Normal: 'border-purple-400/40 bg-purple-500/15 text-[#e9d5ff]',
  Low: 'border-white/15 bg-white/5 text-slate-300',
};

export default function AdminSupportPage() {
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [filter, setFilter] = useState<StatusFilter>('ALL');
  const [draftStatus, setDraftStatus] = useState<Record<string, string>>({});
  const [draftReply, setDraftReply] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await apiFetch<SupportTicketRow[]>('/admin/support/tickets');
      setTickets(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load support tickets.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: tickets.length };
    for (const s of STATUSES) c[s] = tickets.filter((t) => t.status === s).length;
    return c;
  }, [tickets]);

  const visible = useMemo(
    () => (filter === 'ALL' ? tickets : tickets.filter((t) => t.status === filter)),
    [tickets, filter],
  );

  const saveTicket = async (ticket: SupportTicketRow) => {
    const status = draftStatus[ticket.id] ?? ticket.status;
    const adminReply = draftReply[ticket.id] ?? ticket.adminReply ?? '';
    setSavingId(ticket.id);
    setNotice(null);
    try {
      await apiFetch(`/admin/support/tickets/${ticket.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, adminReply: adminReply.trim() || null }),
      });
      setNotice({ text: `Ticket updated: ${ticket.subject}` });
      await load();
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : 'Failed to update ticket.',
        isError: true,
      });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <PortalShell requireAdmin>
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#C084FC]">Admin · Support</div>
            <h1 className="mt-0.5 text-xl font-black tracking-tight text-white sm:text-2xl">Support Tickets</h1>
            <p className="mt-0.5 text-xs text-slate-400">
              Member help requests — set status and reply. Members see your reply on their support page.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            aria-label="Refresh tickets"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-purple-400/35 bg-purple-950/50 text-violet-200 transition hover:bg-purple-800/50 active:scale-95 disabled:opacity-40"
          >
            <svg viewBox="0 0 24 24" className={`h-4.5 w-4.5 ${loading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5" /></svg>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {(['ALL', ...STATUSES] as StatusFilter[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`rounded-2xl border px-3 py-2.5 text-center transition active:scale-[0.98] ${
                filter === s
                  ? 'border-[#A855F7]/70 bg-gradient-to-b from-purple-600/35 to-purple-950/60 shadow-[0_0_18px_rgba(147,51,234,0.3)]'
                  : 'border-white/10 bg-black/40 hover:border-purple-400/40'
              }`}
            >
              <span className="block text-base font-black text-white">{counts[s] ?? 0}</span>
              <span className="block text-[9px] font-bold uppercase tracking-widest text-slate-400">{s === 'ALL' ? 'All' : s.replace('_', ' ')}</span>
            </button>
          ))}
        </div>

        {error && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200" role="alert">
            <span><b>Could not load tickets.</b> {error}</span>
            <button type="button" onClick={() => void load()} className="shrink-0 rounded-lg bg-rose-500/25 px-2.5 py-1 text-[11px] font-bold text-rose-100 hover:bg-rose-500/40 active:scale-[0.98]">Retry</button>
          </div>
        )}
        {notice && (
          <div className={`rounded-2xl border px-4 py-3 text-xs ${notice.isError ? 'border-rose-500/40 bg-rose-500/10 text-rose-200' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'}`}>
            {notice.text}
          </div>
        )}

        {loading ? (
          <div className="space-y-3" aria-label="Loading tickets">
            {[0, 1, 2].map((i) => <div key={i} className="h-36 animate-pulse rounded-3xl border border-purple-500/20 bg-purple-950/25" />)}
          </div>
        ) : visible.length === 0 ? (
          <div className="wo-admin-card rounded-3xl p-8 text-center">
            <p className="text-sm font-bold text-white">No tickets in this view</p>
            <p className="mt-1 text-xs text-slate-400">New member tickets will appear here.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {visible.map((ticket) => (
              <article key={ticket.id} className="wo-admin-card rixos-enter rounded-3xl p-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${STATUS_TONE[ticket.status] ?? STATUS_TONE.CLOSED}`}>
                    {ticket.status.replace('_', ' ')}
                  </span>
                  <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${PRIORITY_TONE[ticket.priority] ?? PRIORITY_TONE.Normal}`}>
                    {ticket.priority}
                  </span>
                  <span className="rounded-full border border-white/10 bg-black/40 px-2 py-0.5 text-[9px] font-semibold text-slate-300">{ticket.category}</span>
                </div>
                <h2 className="mt-2 text-sm font-black text-white">{ticket.subject}</h2>
                <p className="mt-1 text-[11px] text-slate-400">
                  <Link href={`/admin/members/${ticket.userId}`} className="font-semibold text-white underline decoration-violet-400/40 underline-offset-2 hover:text-violet-200">{ticket.user?.username ?? ticket.userId}</Link> · {ticket.user?.email ?? ''} · {new Date(ticket.createdAt).toLocaleString()}
                </p>
                <p className="mt-2 whitespace-pre-wrap rounded-2xl bg-black/40 px-3 py-2.5 text-xs leading-relaxed text-slate-200">
                  {ticket.message}
                </p>
                {ticket.adminReply && (
                  <div className="mt-2 rounded-2xl border border-purple-400/25 bg-purple-500/10 px-3 py-2.5">
                    <div className="text-[9px] font-bold uppercase tracking-widest text-[#C084FC]">Admin reply</div>
                    <p className="mt-0.5 whitespace-pre-wrap text-xs leading-relaxed text-purple-50/90">{ticket.adminReply}</p>
                  </div>
                )}
                <div className="mt-3 space-y-2">
                  <select
                    value={draftStatus[ticket.id] ?? ticket.status}
                    onChange={(e) => setDraftStatus((prev) => ({ ...prev, [ticket.id]: e.target.value }))}
                    aria-label={`Status for ${ticket.subject}`}
                    className="min-h-11 w-full rounded-xl border border-purple-400/30 bg-[#120d26] px-3 py-2 text-xs text-white outline-none focus:border-violet-400"
                  >
                    {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
                  </select>
                  <textarea
                    value={draftReply[ticket.id] ?? ticket.adminReply ?? ''}
                    onChange={(e) => setDraftReply((prev) => ({ ...prev, [ticket.id]: e.target.value }))}
                    placeholder="Write a reply for the member (optional)…"
                    aria-label={`Reply for ${ticket.subject}`}
                    rows={3}
                    maxLength={2000}
                    className="w-full rounded-xl border border-purple-400/30 bg-[#061733] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-violet-400"
                  />
                  <button
                    type="button"
                    disabled={savingId === ticket.id}
                    onClick={() => void saveTicket(ticket)}
                    className="min-h-11 w-full rounded-xl bg-gradient-to-r from-[#9333EA] to-[#A855F7] px-4 text-xs font-black uppercase tracking-wider text-white shadow-[0_8px_22px_rgba(147,51,234,0.35)] transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
                  >
                    {savingId === ticket.id ? 'Saving…' : 'Save Status & Reply'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </PortalShell>
  );
}
