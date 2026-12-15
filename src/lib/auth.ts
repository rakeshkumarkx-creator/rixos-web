import { cookies } from "next/headers";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { getDb } from "./db";

export const SESSION_COOKIE_NAME = "rixos_session";

export interface UserRecord {
  id: number;
  username: string;
  email: string;
  role: "member" | "admin";
  referral_code: string;
  sponsor_id: number | null;
  side: string;
  subscription_active: number;
  usdt_balance: number;
  total_deposited: number;
  total_withdrawn: number;
  total_roi_earned: number;
  total_direct_earned: number;
  total_level_earned: number;
  total_rank_earned: number;
  total_excellence_earned: number;
  current_rank: number;
  is_active: number;
  created_at: string;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return timingSafeEqual(derived, storedBuf);
}

export function createSession(userId: number): string {
  const db = getDb();
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)"
  ).run(token, userId, expiresAt);
  return token;
}

export function deleteSession(token: string) {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
}

export async function getCurrentUser(): Promise<UserRecord | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.role, u.referral_code, u.sponsor_id, u.side,
              u.subscription_active, u.usdt_balance, u.total_deposited, u.total_withdrawn,
              u.total_roi_earned, u.total_direct_earned, u.total_level_earned,
              u.total_rank_earned, u.total_excellence_earned, u.current_rank, u.is_active, u.created_at,
              s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token) as (UserRecord & { expires_at: string }) | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    deleteSession(token);
    return null;
  }
  const { expires_at: _, ...user } = row;
  return user;
}
