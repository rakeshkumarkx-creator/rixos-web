'use client';

import React from 'react';
import PortalShell from '@/components/PortalShell';

interface Leader {
  initials: string;
  name: string;
  role: string;
  tagline?: string;
  bio: string[];
  points: string[];
}

const LEADERS: Leader[] = [
  {
    initials: 'SM',
    name: 'Sheikh Maktoum bin Hasher Al Maktoum',
    role: 'Founder and CEO',
    tagline: 'Driving Innovation, Building a Prosperous Future for the UAE and Beyond.',
    bio: [
      'Sheikh Maktoum bin Hasher Al Maktoum has served on the board of directors of one of the most renowned companies in the UAE. After working 16 years for Emirates Bank, where he helped introduce many "FIRST" banking sector technologies in the UAE and in the region related to digital and internet banking.',
      'He now focuses on diversifying and growing the private family business in the fields of Fintech, Healthcare, Real Estate & FMCC.',
      'He is committed to creating long-term value through innovation, security and transparency, always putting investors\' trust first.',
    ],
    points: [
      '16 years on the board of Emirates Bank',
      'First digital & internet banking technologies in the UAE',
      'Building in Fintech, Healthcare, Real Estate & FMCC',
    ],
  },
  {
    initials: 'IH',
    name: 'Mrs. Ibti Hell',
    role: 'Co-Founder',
    tagline: 'Strategic vision, brand development and global business promotion.',
    bio: [
      'Mrs. Ibti Hell brings strategic vision, brand development and global business promotion to Rixos Ecosystem, playing a vital role in strengthening the Rixos brand and expanding its international presence.',
    ],
    points: [
      'Strategic Marketing & Brand Development',
      'Global Business Promotion',
      'Marketing Team Leadership & Development',
      'Strategic Partnerships & Networking',
      'Market Expansion & Brand Positioning',
    ],
  },
  {
    initials: 'RH',
    name: 'Mrs. Rii Hab',
    role: 'Marketing Manager',
    tagline: 'Marketing Excellence. Strategic Growth. Global Success.',
    bio: [
      'Mrs. Rii Hab serves as the Marketing Manager of Rixos Ecosystem, contributing to marketing development, brand positioning, business promotion and market expansion initiatives. With a strong focus on strategic planning, creative marketing and team coordination, she works towards strengthening the Rixos brand, developing business opportunities, and building meaningful professional relationships.',
      'Vision: To contribute to making Rixos Ecosystem a recognized global brand through innovative marketing, effective leadership, strong partnerships, and sustainable business development.',
    ],
    points: [
      'Strategic Marketing & Brand Promotion',
      'Marketing Team Coordination & Development',
      'Business Growth & Global Networking',
      'Innovative Campaigns & Digital Marketing',
      'Partnership Development & Relationship Building',
      'Brand Awareness & Market Expansion',
    ],
  },
];

const SERVICES: Array<{ label: string; img: string }> = [
  { label: 'RIXOS Token', img: '/portal/assets/icon-coins.png' },
  { label: 'Blockchain (EVM)', img: '/portal/assets/icon-blockchain.png' },
  { label: 'Gaming Network', img: '/portal/assets/icon-game-controller.png' },
  { label: 'Esports', img: '/portal/assets/icon-trophy.png' },
  { label: 'Metaverse', img: '/portal/assets/icon-virtual-reality.png' },
  { label: 'AI Studio', img: '/portal/assets/icon-artificial-intelligence.png' },
  { label: 'NFT Marketplace', img: '/portal/assets/icon-nft.png' },
  { label: 'Academy', img: '/portal/assets/icon-graduation-cap.png' },
  { label: 'Marketplace', img: '/portal/assets/icon-shopping-cart.png' },
  { label: 'Hotel Management', img: '/portal/assets/icon-city.png' },
];

export default function LeadershipPage() {
  return (
    <PortalShell>
      <div className="space-y-5">
        {/* Dubai hero */}
        <section className="relative overflow-hidden rounded-3xl shadow-[0_18px_44px_rgba(0,0,0,0.55)] ring-1 ring-amber-200/20" aria-label="RIXOS leadership">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/portal/assets/dubai-skyline.webp" alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/25" aria-hidden="true" />
          <div className="relative p-5 sm:p-7">
            <div className="text-[10px] font-black uppercase tracking-[0.28em] text-amber-300">Leadership</div>
            <h1 className="mt-1 max-w-lg text-2xl font-black tracking-tight text-white sm:text-3xl">
              Driven by Visionaries, Built on Blockchain
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-200">
              RIXOS Global is a blockchain-powered ecosystem on BNB Smart Chain (BEP-20) — fast, low-fee on-chain deposits,
              rewards and withdrawals, with gaming, metaverse, NFT marketplace, AI studio, academy, marketplace and hotel
              management built on one network.
            </p>
          </div>
        </section>

        {/* Leader profiles */}
        {LEADERS.map((leader) => (
          <section
            key={leader.name}
            className="rixos-glass rixos-enter overflow-hidden rounded-3xl p-4 sm:p-5"
            aria-label={`${leader.name} profile`}
          >
            <div className="grid gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
              <div className="relative flex aspect-[4/3] items-center justify-center rounded-2xl bg-gradient-to-b from-violet-500/25 to-black/40 ring-1 ring-white/10 sm:aspect-auto sm:min-h-[220px]" aria-hidden="true">
                <span className="flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-amber-200 via-amber-500 to-amber-700 text-3xl font-black text-amber-950 shadow-[0_14px_36px_rgba(245,158,11,0.45)] ring-4 ring-amber-100/25">
                  {leader.initials}
                </span>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-300">{leader.role}</div>
                <h2 className="mt-1 text-xl font-black tracking-tight text-white sm:text-2xl">{leader.name}</h2>
                {leader.tagline && (
                  <p className="mt-1 text-sm font-semibold text-slate-300">{leader.tagline}</p>
                )}
                <div className="mt-3 space-y-2">
                  {leader.bio.map((para) => (
                    <p key={para.slice(0, 24)} className="text-[13px] leading-relaxed text-slate-300">
                      {para}
                    </p>
                  ))}
                </div>
                <ul className="mt-3 grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
                  {leader.points.map((point) => (
                    <li key={point} className="flex items-start gap-2 text-xs font-semibold text-slate-200">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        ))}

        {/* Ecosystem services */}
        <section className="rixos-glass rixos-enter rounded-3xl p-4 sm:p-5" aria-label="RIXOS ecosystem services">
          <h2 className="text-base font-black text-white sm:text-lg">RIXOS Ecosystem Services</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            One wallet for tokens, blockchain gaming, metaverse, NFTs and real-world services — settled on BNB Smart Chain (BEP-20).
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {SERVICES.map((s) => (
              <div key={s.label} className="rounded-2xl border border-white/10 bg-black/40 px-3 py-3.5 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.img} alt="" className="mx-auto h-10 w-10 object-contain" />
                <div className="mt-1.5 text-[10px] font-black uppercase tracking-wide text-slate-200">{s.label}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </PortalShell>
  );
}
