import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const db = getDb();

  const stats = db
    .prepare(
      `SELECT
         COUNT(*) as totalUsers,
         COALESCE(SUM(total_deposited), 0) as totalDeposited,
         COALESCE(SUM(total_withdrawn), 0) as totalWithdrawn,
         COALESCE(SUM(usdt_balance), 0) as totalUserBalances
       FROM users WHERE role = 'member'`
    )
    .get();

  const activePkgStats = db
    .prepare(
      `SELECT COUNT(*) as activePackagesCount, COALESCE(SUM(amount), 0) as activePackagesVolume
       FROM packages WHERE status = 'active'`
    )
    .get();

  const pendingTransactions = db
    .prepare(
      `SELECT t.*, u.username, u.email
       FROM transactions t
       JOIN users u ON u.id = t.user_id
       WHERE t.status = 'pending'
       ORDER BY t.id DESC`
    )
    .all();

  const recentTransactions = db
    .prepare(
      `SELECT t.*, u.username
       FROM transactions t
       JOIN users u ON u.id = t.user_id
       ORDER BY t.id DESC LIMIT 40`
    )
    .all();

  const users = db
    .prepare(
      `SELECT id, username, email, role, referral_code, subscription_active,
              usdt_balance, total_deposited, total_withdrawn, total_roi_earned,
              current_rank, is_active, created_at
       FROM users ORDER BY id DESC`
    )
    .all();

  const settingRows = db.prepare("SELECT key, value FROM settings").all() as Array<{
    key: string;
    value: string;
  }>;
  const settings: Record<string, string> = {};
  for (const r of settingRows) settings[r.key] = r.value;

  return NextResponse.json({
    stats: { ...stats, ...activePkgStats },
    pendingTransactions,
    recentTransactions,
    users,
    settings,
  });
}
