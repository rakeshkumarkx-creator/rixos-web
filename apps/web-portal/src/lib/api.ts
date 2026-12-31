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

// Cookie-session auth: the httpOnly `rixos_session` cookie carries the
// session; the browser stores no tokens. Legacy keys are cleaned up on sight.
function clearLegacyTokenStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem('accessToken');
    window.sessionStorage.removeItem('adminRestoreToken');
    window.sessionStorage.removeItem('rixosRefreshToken');
    window.localStorage.removeItem('accessToken');
    window.localStorage.removeItem('rixosAccessToken');
    window.localStorage.removeItem('rixosRefreshToken');
  } catch {
    // storage unavailable
  }
}

let inMemoryToken: string | null = null;

/**
 * Dual-auth compatibility: the local cookie-session backend needs no token,
 * while the deployed Railway backend still issues Bearer JWTs. When a token
 * was returned at login it is stored here and sent as Authorization; cookie
 * sessions keep working because requests always send credentials too.
 */
export function getAccessToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  if (typeof window === 'undefined') return null;
  try {
    const stored =
      window.sessionStorage.getItem('accessToken') ?? window.localStorage.getItem('accessToken');
    if (stored) inMemoryToken = stored;
    return stored;
  } catch {
    return null;
  }
}

export function setAccessToken(token: string): void {
  inMemoryToken = token;
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem('accessToken', token);
    window.localStorage.setItem('accessToken', token);
  } catch {
    // storage unavailable; in-memory token still applies for this page session
  }
}

export function clearAccessToken(): void {
  inMemoryToken = null;
  clearLegacyTokenStorage();
  clearCachedSessionUser();
}

/**
 * Cached signed-in user for this tab session. The portal checks /auth/me
 * ONCE after sign-in; every later page load/navigation in the same tab
 * reuses this copy instead of re-verifying (which caused a blank
 * "Verifying session" screen on every page). Cleared on logout, on any
 * 401 (via clearAccessToken), and when switching into/out of View-As.
 */
const SESSION_USER_KEY = 'rixos-session-user';

export function getCachedSessionUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_USER_KEY);
    if (!raw) return null;
    const u = JSON.parse(raw) as Partial<AuthUser>;
    return typeof u.userId === 'string' && typeof u.username === 'string' && typeof u.role === 'string'
      ? (u as AuthUser)
      : null;
  } catch {
    return null;
  }
}

export function setCachedSessionUser(user: AuthUser): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(user));
  } catch {
    // storage unavailable — in-memory cache in PortalShell still applies
  }
}

export function clearCachedSessionUser(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(SESSION_USER_KEY);
  } catch {
    // storage unavailable
  }
}

/** Best-effort server-side revoke, then local cleanup. */
export async function logoutSession(): Promise<void> {
  const bearer = getAccessToken();
  inMemoryToken = null;
  clearLegacyTokenStorage();
  try {
    window.sessionStorage.removeItem('rixos-welcome-seen');
  } catch {
    // storage unavailable; welcome flag is only a per-session nicety
  }
  try {
    await fetch(`${getApiBaseUrl()}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: bearer ? { Authorization: `Bearer ${bearer}` } : undefined,
    });
  } catch {
    // network unavailable — local session already cleared
  }
}

/** Cookie is set by the backend View-As response; nothing to store client-side. */
export function enterViewAsSession(viewAsToken?: string): void {
  // Cookie-session backends set the impersonated session cookie directly;
  // JWT backends return a view-as token that must be sent as Bearer.
  // The signed-in identity is about to change — drop the cached user so the
  // next page checks /auth/me once for the member identity.
  clearCachedSessionUser();
  if (viewAsToken) setAccessToken(viewAsToken);
}

export async function exitViewAsSession(): Promise<boolean> {
  try {
    const res = await fetch(`${getApiBaseUrl()}/auth/view-as/exit`, {
      method: 'POST',
      credentials: 'include',
    });
    if (res.ok) clearCachedSessionUser();
    return res.ok;
  } catch {
    return false;
  }
}

export function isAdminRole(role?: string | null): boolean {
  return role === 'SUPER_ADMIN';
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const baseUrl = getApiBaseUrl();

  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type') && init?.body) {
    headers.set('Content-Type', 'application/json');
  }

  const bearer = getAccessToken();
  if (bearer && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${bearer}`);
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });

  if (res.status === 401) {
    const isAuthPath =
      path.startsWith('/auth/login') || path.startsWith('/auth/register') ||
      path.startsWith('/auth/logout') || path.startsWith('/auth/view-as/exit');
    if (!isAuthPath) {
      clearAccessToken();
      throw new ApiError(401, 'Session expired or unauthorized. Please sign in again.');
    }
    // Auth endpoints: fall through so the real error message (e.g. invalid credentials) surfaces.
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
