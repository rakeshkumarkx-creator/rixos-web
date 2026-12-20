'use client';

export type UserRole = 'MEMBER' | 'SUPER_ADMIN';

export interface AuthUser {
  userId: string;
  username: string;
  role: UserRole;
  profilePhotoUrl?: string | null;
  impersonatedByAdminId?: string;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let inMemoryToken: string | null = null;

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (process.env.NODE_ENV !== 'production') {
    return 'http://localhost:4000';
  }
  throw new Error('NEXT_PUBLIC_API_URL is not configured for production.');
}

export function getAccessToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  if (typeof window === 'undefined') return null;

  const fromSession = window.sessionStorage.getItem('accessToken');
  if (fromSession) {
    inMemoryToken = fromSession;
    return fromSession;
  }

  const fromLocal =
    window.localStorage.getItem('accessToken') ??
    window.localStorage.getItem('rixosAccessToken');
  if (fromLocal) {
    inMemoryToken = fromLocal;
    return fromLocal;
  }
  return null;
}

export function setAccessToken(token: string): void {
  inMemoryToken = token;
  if (typeof window === 'undefined') return;
  window.sessionStorage.setItem('accessToken', token);
  // Keep compatibility with existing /differential and /champion-pool pages
  window.localStorage.setItem('accessToken', token);
}

export function clearAccessToken(): void {
  inMemoryToken = null;
  if (typeof window === 'undefined') return;
  window.sessionStorage.removeItem('accessToken');
  window.sessionStorage.removeItem('adminRestoreToken');
  window.localStorage.removeItem('accessToken');
  window.localStorage.removeItem('rixosAccessToken');
}

export function enterViewAsSession(viewAsToken: string): void {
  const current = getAccessToken();
  if (typeof window !== 'undefined' && current && !window.sessionStorage.getItem('adminRestoreToken')) {
    window.sessionStorage.setItem('adminRestoreToken', current);
  }
  setAccessToken(viewAsToken);
}

export function exitViewAsSession(): boolean {
  if (typeof window === 'undefined') return false;
  const restore = window.sessionStorage.getItem('adminRestoreToken');
  if (!restore) return false;
  window.sessionStorage.removeItem('adminRestoreToken');
  setAccessToken(restore);
  return true;
}

export function isAdminRole(role?: string | null): boolean {
  return role === 'SUPER_ADMIN';
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const baseUrl = getApiBaseUrl();
  const token = getAccessToken();

  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type') && init?.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers,
    cache: 'no-store',
  });

  if (res.status === 401) {
    clearAccessToken();
    throw new ApiError(401, 'Session expired or unauthorized. Please sign in again.');
  }

  const text = await res.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = { message: text };
    }
  }

  if (!res.ok) {
    const msg =
      typeof json === 'object' && json !== null && 'message' in json
        ? String((json as { message: unknown }).message)
        : `Request failed (${res.status})`;
    throw new ApiError(res.status, msg);
  }

  return json as T;
}

/**
 * Sums decimal USDT strings at 4-decimal BigInt precision without floating-point drift.
 */
export function sumUsdt4(values: Array<string | number | null | undefined>): string {
  let total = 0n;
  for (const val of values) {
    if (val === null || val === undefined) continue;
    const str = String(val).trim();
    const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(str);
    if (!match) continue;
    const neg = match[1] === '-';
    const whole = BigInt(match[2]) * 10_000n;
    const frac = BigInt((match[3] ?? '').padEnd(4, '0').slice(0, 4));
    const scaled = whole + frac;
    total += neg ? -scaled : scaled;
  }
  const neg = total < 0n;
  const abs = neg ? -total : total;
  const whole = abs / 10_000n;
  const frac = (abs % 10_000n).toString().padStart(4, '0');
  return `${neg ? '-' : ''}${whole}.${frac}`;
}

export function formatUsdtDisplay(value: string | number | null | undefined, decimals = 2): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0.00';
  return num.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
