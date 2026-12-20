'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { apiFetch } from '@/lib/api';

interface SupportTicket {
  id: string;
  subject: string;
  category: string;
  priority: string;
  message: string;
  status: string;
  adminReply?: string | null;
  createdAt: string;
}
const CATEGORIES = ['Account', 'Wallet & Payments', 'Investment', 'Team & Referral', 'Technical'] as const;
const PRIORITIES = ['Low', 'Normal', 'High'] as const;

const inputClass =
  'w-full rounded-xl border border-purple-400/30 bg-[#120d26] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-fuchsia-400';

export default function MemberSupportPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<string>('Account');
  const [priority, setPriority] = useState<string>('Normal');
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<SupportTicket[]>('/support/tickets')
      .then((list) => {
        if (!cancelled && Array.isArray(list)) setTickets(list);
      })
      .catch(() => {
        if (!cancelled) setLoadErr('Unable to load your tickets right now.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      const ticket = await apiFetch<SupportTicket>('/support/tickets', {
        method: 'POST',
        body: JSON.stringify({ subject: subject.trim(), category, priority, message: message.trim() }),
      });
      setTickets((prev) => [ticket, ...prev]);
      setSubject('');
      setMessage('');
      setNotice(`Ticket ${ticket.id} created. Our team will respond on your registered email.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to create ticket.');
    }
  };

  return (
    <PortalShell>
      <div className="space-y-5">
        <section className="rixos-glass portfolio-glow rixos-enter rounded-3xl p-4 sm:p-5">
          <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-fuchsia-300">Support Center</div>
          <h1 className="mt-1 text-xl font-black tracking-tight text-white sm:text-2xl">Help &amp; Support Tickets</h1>
          <p className="mt-1 text-xs text-slate-400">
            Raise a ticket for account, wallet, investment or technical issues — we usually respond within 24 hours on
            working days.
          </p>
          <p className="mt-2 text-[11px] text-purple-200/80">
            Tickets are saved securely to your account — track replies in My Tickets below.
          </p>
        </section>

        <section className="rixos-glass rixos-enter scroll-mt-24 rounded-3xl p-4 sm:p-5" style={{ animationDelay: '90ms' }} id="new-ticket" aria-label="New support ticket">
          <h2 className="text-sm font-bold uppercase tracking-widest text-fuchsia-300">New Ticket</h2>
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300" htmlFor="ticket-subject">Subject</label>
              <input
                id="ticket-subject"
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Briefly describe your issue"
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300" htmlFor="ticket-category">Category</label>
                <select id="ticket-category" value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300" htmlFor="ticket-priority">Priority</label>
                <select id="ticket-priority" value={priority} onChange={(e) => setPriority(e.target.value)} className={inputClass}>
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300" htmlFor="ticket-message">Message</label>
              <textarea
                id="ticket-message"
                required
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Describe the issue in detail (order/tx hash if relevant)…"
                className={`${inputClass} resize-none`}
              />
            </div>
            {notice && (
              <p className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">{notice}</p>
            )}
            <button
              type="submit"
              className="w-full rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-blue-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-purple-500/30 transition hover:brightness-110 active:scale-[0.99]"
            >
              Submit Ticket
            </button>
          </form>
        </section>

        <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" style={{ animationDelay: '180ms' }} aria-label="My tickets">
          <h2 className="text-sm font-bold uppercase tracking-widest text-fuchsia-300">My Tickets</h2>
          {loadErr && <p className="mt-3 text-xs text-rose-300">{loadErr}</p>}
          {tickets.length === 0 ? (
            <div className="rixos-tile mt-3 rounded-2xl px-4 py-6 text-center">
              <p className="text-sm font-bold text-white">No support tickets yet</p>
              <p className="mt-1 text-xs text-slate-400">Use the form above to create your first ticket.</p>
            </div>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {tickets.map((tk) => (
                <li key={tk.id} className="rixos-tile rounded-2xl px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{tk.subject}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        tk.status === 'RESOLVED' || tk.status === 'CLOSED'
                          ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                          : tk.status === 'IN_REVIEW'
                            ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                            : 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                      }`}
                    >
                      {tk.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    {tk.id} · {tk.category} · {tk.priority} priority · {new Date(tk.createdAt).toLocaleString()}
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-300">{tk.message}</p>
                  {tk.adminReply && (
                    <p className="mt-2 rounded-xl border border-fuchsia-400/30 bg-fuchsia-500/10 px-3 py-2 text-xs leading-relaxed text-fuchsia-100">
                      <strong>Support:</strong> {tk.adminReply}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-[11px] text-slate-500">
            For wallet or login issues, also check{' '}
            <Link href="/dashboard/wallets" className="font-semibold text-fuchsia-300 hover:text-fuchsia-200">My Wallets</Link>{' '}
            and your{' '}
            <Link href="/dashboard/profile" className="font-semibold text-fuchsia-300 hover:text-fuchsia-200">Profile settings</Link>.
          </p>
        </section>
      </div>
    </PortalShell>
  );
}
