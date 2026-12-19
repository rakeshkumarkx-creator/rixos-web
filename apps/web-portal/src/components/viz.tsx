'use client';

import React, { useEffect, useRef, useState } from 'react';

/** Animated counter (rAF, ease-out). Respects prefers-reduced-motion. */
export function useCountUp(target: number, durationMs = 1000): number {
  const [value, setValue] = useState(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!Number.isFinite(target) || target <= 0) {
      setValue(Number.isFinite(target) ? target : 0);
      return;
    }
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setValue(target);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(target * eased);
      if (p < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [target, durationMs]);

  return value;
}

export function AnimatedMoney({
  value,
  prefix = '$',
  suffix = ' USDT',
  decimals = 2,
  durationMs = 1000,
}: {
  value: string | number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  durationMs?: number;
}) {
  const target = Number.parseFloat(String(value));
  const current = useCountUp(Number.isFinite(target) ? target : 0, durationMs);
  const formatted = current.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return (
    <span>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

export function AnimatedNumber({
  value,
  decimals = 0,
  suffix = '',
  durationMs = 1000,
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  durationMs?: number;
}) {
  const current = useCountUp(value, durationMs);
  return (
    <span>
      {current.toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
      {suffix}
    </span>
  );
}

/** Animated SVG progress ring. `pct` is 0..100. */
export function ProgressRing({
  pct,
  size = 168,
  stroke = 12,
  gradientId,
  from = '#a855f7',
  to = '#d946ef',
  children,
}: {
  pct: number;
  size?: number;
  stroke?: number;
  gradientId: string;
  from?: string;
  to?: string;
  children?: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const clamped = Math.min(100, Math.max(0, pct));
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (mounted ? (clamped / 100) * circumference : 0);
  const center = size / 2;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${clamped.toFixed(0)}%`}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={from} />
            <stop offset="100%" stopColor={to} />
          </linearGradient>
        </defs>
        <circle cx={center} cy={center} r={r} fill="none" stroke="rgba(168,85,247,0.18)" strokeWidth={stroke} />
        <circle
          cx={center}
          cy={center}
          r={r}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${center} ${center})`}
          className="viz-ring-fg"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center">{children}</div>
    </div>
  );
}

/** Horizontal bar that animates its width on mount. `pct` is 0..100. */
export function AnimatedBar({
  pct,
  className = '',
  delayMs = 0,
}: {
  pct: number;
  className?: string;
  delayMs?: number;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const clamped = Math.min(100, Math.max(0, pct));
  return (
    <div className={`h-full rounded-full transition-[width] duration-1000 ease-out ${className}`} style={{ width: mounted ? `${clamped}%` : '0%', transitionDelay: `${delayMs}ms` }} />
  );
}

/** Custom gold trophy illustration (SVG). */
export function TrophySvg({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" className={className} role="img" aria-label="Champion trophy">
      <defs>
        <linearGradient id="trophyGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="45%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
        <radialGradient id="trophyGlow" cx="0.5" cy="0.42" r="0.65">
          <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="92" r="82" fill="url(#trophyGlow)" />
      <path d="M62 28h76v34c0 24-17 38-38 38S62 86 62 62V28z" fill="url(#trophyGold)" stroke="#fde68a" strokeWidth="2" />
      <path d="M62 36H38c0 22 12 34 30 36" fill="none" stroke="#f59e0b" strokeWidth="7" strokeLinecap="round" />
      <path d="M138 36h24c0 22-12 34-30 36" fill="none" stroke="#f59e0b" strokeWidth="7" strokeLinecap="round" />
      <path d="M100 44l5.5 11.2L118 57l-9.1 8.9 2.2 12.6L100 72.6l-11.1 5.9 2.2-12.6L82 57l12.5-1.8L100 44z" fill="#fff7ed" opacity="0.9" />
      <rect x="92" y="98" width="16" height="18" fill="url(#trophyGold)" />
      <rect x="72" y="114" width="56" height="8" rx="3" fill="url(#trophyGold)" />
      <rect x="60" y="122" width="80" height="14" rx="4" fill="#92400e" stroke="#f59e0b" strokeWidth="1.5" />
      <text x="100" y="133" textAnchor="middle" fontSize="10" fontWeight="800" fill="#fde68a">
        CHAMPION
      </text>
      <path d="M52 150c10 6 22 9 34 9" stroke="#a855f7" strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.8" />
      <path d="M148 150c-10 6-22 9-34 9" stroke="#d946ef" strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.8" />
    </svg>
  );
}

/** Rank medal illustration (SVG). */
export function MedalSvg({ rank, className }: { rank: number; className?: string }) {
  return (
    <svg viewBox="0 0 120 140" className={className} role="img" aria-label={`Rank ${rank} medal`}>
      <defs>
        <linearGradient id="medalGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="55%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
      </defs>
      <path d="M42 6h14l8 42H32L42 6z" fill="#7c3aed" />
      <path d="M64 6h14l10 42H56L64 6z" fill="#d946ef" />
      <circle cx="60" cy="88" r="42" fill="url(#medalGold)" stroke="#fde68a" strokeWidth="3" />
      <circle cx="60" cy="88" r="32" fill="none" stroke="#92400e" strokeWidth="1.5" strokeDasharray="3 4" />
      <text x="60" y="84" textAnchor="middle" fontSize="11" fontWeight="800" fill="#92400e">
        RANK
      </text>
      <text x="60" y="106" textAnchor="middle" fontSize="24" fontWeight="900" fill="#451a03">
        {rank}
      </text>
    </svg>
  );
}

/** Top-right kebab (⋯) actions menu used on standalone pages. */
export function ActionMenu({
  items,
  label = 'More actions',
}: {
  items: Array<{ label: string; href?: string; onClick?: () => void }>;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-9 w-9 items-center justify-center rounded-full border border-purple-400/40 bg-purple-950/60 text-lg font-black leading-none text-white shadow-lg shadow-purple-950/50 transition hover:bg-purple-800/60"
      >
        ⋯
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} aria-hidden="true" />
          <div
            role="menu"
            className="rixos-glass rixos-popup-in absolute right-0 top-11 z-40 w-52 rounded-2xl p-1.5"
          >
            {items.map((item) =>
              item.href ? (
                <a
                  key={item.label}
                  href={item.href}
                  role="menuitem"
                  className="block rounded-xl px-3 py-2 text-xs font-semibold text-slate-100 transition hover:bg-purple-500/25"
                  onClick={() => setOpen(false)}
                >
                  {item.label}
                </a>
              ) : (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  className="block w-full rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-100 transition hover:bg-purple-500/25"
                  onClick={() => {
                    setOpen(false);
                    item.onClick?.();
                  }}
                >
                  {item.label}
                </button>
              ),
            )}
          </div>
        </>
      )}
    </div>
  );
}
