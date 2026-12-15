import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { RANK_TIERS, unlockedLevelsForDirects } from "@/lib/mlm";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();

  const packages = db
    .prepare("SELECT * FROM packages WHERE user_id = ? ORDER BY id DESC")
    .all(user.id);

  const transactions = db
    .prepare("SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 30")
    .all(user.id);

  const directs = db
    .prepare(
      `SELECT id, username, referral_code, side, subscription_active, total_deposited, created_at
       FROM users WHERE sponsor_id = ? ORDER BY id DESC`
    )
    .all(user.id);

  const settingRows = db.prepare("SELECT key, value FROM settings").all() as Array<{
    key: string;
    value: string;
  }>;
  const settings: Record<string, string> = {};
  for (const r of settingRows) settings[r.key] = r.value;

  const unlockedLevels = unlockedLevelsForDirects(directs.length);
  const currentRankObj = RANK_TIERS.find((r) => r.rank === user.current_rank) || null;
  const nextRankObj = RANK_TIERS.find((r) => r.rank === user.current_rank + 1) || null;

  return NextResponse.json({
    user,
    packages,
    transactions,
    directs,
    unlockedLevels,
    currentRankObj,
    nextRankObj,
    settings,
  });
}
