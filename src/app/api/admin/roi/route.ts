import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function POST() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const db = getDb();
  const activePackages = db
    .prepare("SELECT * FROM packages WHERE status = 'active'")
    .all() as Array<{
    id: number;
    user_id: number;
    package_name: string;
    amount: number;
    daily_roi_rate: number;
    cap_multiplier: number;
    earned_amount: number;
  }>;

  let distributedTotal = 0;
  let creditedCount = 0;

  db.exec("BEGIN");
  try {
    for (const pkg of activePackages) {
      const maxCap = Number((pkg.amount * pkg.cap_multiplier).toFixed(2));
      const remainingCap = Number((maxCap - pkg.earned_amount).toFixed(2));
      if (remainingCap <= 0) {
        db.prepare("UPDATE packages SET status = 'capped' WHERE id = ?").run(pkg.id);
        continue;
      }

      const rawRoi = Number(((pkg.amount * pkg.daily_roi_rate) / 100).toFixed(2));
      const payout = Math.min(rawRoi, remainingCap);
      if (payout <= 0) continue;

      const newEarned = Number((pkg.earned_amount + payout).toFixed(2));
      const newStatus = newEarned >= maxCap ? "capped" : "active";

      db.prepare("UPDATE packages SET earned_amount = ?, status = ? WHERE id = ?").run(
        newEarned,
        newStatus,
        pkg.id
      );

      db.prepare(
        "UPDATE users SET usdt_balance = usdt_balance + ?, total_roi_earned = total_roi_earned + ? WHERE id = ?"
      ).run(payout, payout, pkg.user_id);

      db.prepare(
        `INSERT INTO transactions (user_id, type, amount, fee, net_amount, status, note)
         VALUES (?, 'roi', ?, 0, ?, 'completed', ?)`
      ).run(
        pkg.user_id,
        payout,
        payout,
        `Daily ROI (${pkg.daily_roi_rate}%) on ${pkg.package_name}`
      );

      distributedTotal = Number((distributedTotal + payout).toFixed(2));
      creditedCount++;
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }

  return NextResponse.json({
    ok: true,
    creditedCount,
    distributedTotal,
    message: `Distributed $${distributedTotal} USDT across ${creditedCount} active packages.`,
  });
}
