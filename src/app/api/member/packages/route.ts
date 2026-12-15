import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  GENERATION_LEVEL_RATES,
  PACKAGE_TIERS,
  SUBSCRIPTION_PRICE,
  unlockedLevelsForDirects,
} from "@/lib/mlm";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || "");

    const db = getDb();
    const freshUser = db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(user.id) as {
      id: number;
      usdt_balance: number;
      sponsor_id: number | null;
      subscription_active: number;
    };

    if (action === "subscription") {
      if (freshUser.subscription_active) {
        return NextResponse.json(
          { error: "$30 Membership Subscription is already active." },
          { status: 400 }
        );
      }
      if (freshUser.usdt_balance < SUBSCRIPTION_PRICE) {
        return NextResponse.json(
          { error: `Insufficient balance. Need $${SUBSCRIPTION_PRICE} USDT.` },
          { status: 400 }
        );
      }

      db.exec("BEGIN");
      try {
        db.prepare(
          "UPDATE users SET usdt_balance = usdt_balance - ?, subscription_active = 1 WHERE id = ?"
        ).run(SUBSCRIPTION_PRICE, user.id);

        db.prepare(
          `INSERT INTO transactions (user_id, type, amount, fee, net_amount, status, note)
           VALUES (?, 'subscription', ?, 0, ?, 'completed', 'Activated $30 Optional Membership Subscription')`
        ).run(user.id, SUBSCRIPTION_PRICE, SUBSCRIPTION_PRICE);

        // 50% Direct Income Benefit (Level 1) on $30 Subscription
        if (freshUser.sponsor_id) {
          const directSubBonus = Number((SUBSCRIPTION_PRICE * 0.5).toFixed(2));
          db.prepare(
            "UPDATE users SET usdt_balance = usdt_balance + ?, total_direct_earned = total_direct_earned + ? WHERE id = ?"
          ).run(directSubBonus, directSubBonus, freshUser.sponsor_id);

          db.prepare(
            `INSERT INTO transactions (user_id, type, amount, fee, net_amount, status, note)
             VALUES (?, 'direct_bonus', ?, 0, ?, 'completed', ?)`
          ).run(
            freshUser.sponsor_id,
            directSubBonus,
            directSubBonus,
            `50% Subscription Referral Bonus from ${user.username}`
          );
        }
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }

      return NextResponse.json({
        ok: true,
        message: "$30 Membership Subscription activated!",
      });
    }

    // Package activation
    const tier = PACKAGE_TIERS.find((t) => t.name === body.packageName);
    if (!tier) {
      return NextResponse.json({ error: "Invalid package selected." }, { status: 400 });
    }
    if (freshUser.usdt_balance < tier.amount) {
      return NextResponse.json(
        { error: `Insufficient USDT balance. Need $${tier.amount} USDT.` },
        { status: 400 }
      );
    }

    db.exec("BEGIN");
    try {
      db.prepare(
        "UPDATE users SET usdt_balance = usdt_balance - ? WHERE id = ?"
      ).run(tier.amount, user.id);

      const hasDirectsRow = db
        .prepare("SELECT COUNT(*) as cnt FROM users WHERE sponsor_id = ?")
        .get(user.id) as { cnt: number };
      const capMultiplier = hasDirectsRow.cnt > 0 ? 5.0 : 3.0;

      db.prepare(
        `INSERT INTO packages (user_id, package_name, amount, daily_roi_rate, cap_multiplier, earned_amount, status)
         VALUES (?, ?, ?, ?, ?, 0, 'active')`
      ).run(user.id, tier.name, tier.amount, tier.dailyRoiPct, capMultiplier);

      db.prepare(
        `INSERT INTO transactions (user_id, type, amount, fee, net_amount, status, note)
         VALUES (?, 'package_purchase', ?, 0, ?, 'completed', ?)`
      ).run(
        user.id,
        tier.amount,
        tier.amount,
        `Activated ${tier.name} Package ($${tier.amount} • ${tier.dailyRoiPct}% Daily ROI)`
      );

      // 5% Direct Referral Bonus
      if (freshUser.sponsor_id) {
        const directBonus = Number((tier.amount * 0.05).toFixed(2));
        db.prepare(
          `UPDATE users SET usdt_balance = usdt_balance + ?, total_direct_earned = total_direct_earned + ? WHERE id = ?`
        ).run(directBonus, directBonus, freshUser.sponsor_id);

        db.prepare(
          `INSERT INTO transactions (user_id, type, amount, fee, net_amount, status, note)
           VALUES (?, 'direct_bonus', ?, 0, ?, 'completed', ?)`
        ).run(
          freshUser.sponsor_id,
          directBonus,
          directBonus,
          `5% Direct Referral Bonus from ${user.username} (${tier.name})`
        );

        // Upgrade sponsor active packages to 500% Working Cap
        db.prepare(
          "UPDATE packages SET cap_multiplier = 5.0 WHERE user_id = ? AND status = 'active'"
        ).run(freshUser.sponsor_id);
      }

      // 21-Level Generation Bonus (gated by 10-direct unlock rule)
      let currentAncestorId = freshUser.sponsor_id;
      for (let level = 1; level <= 21 && currentAncestorId; level++) {
        const ancestor = db
          .prepare("SELECT id, sponsor_id FROM users WHERE id = ?")
          .get(currentAncestorId) as { id: number; sponsor_id: number | null } | undefined;
        if (!ancestor) break;

        const directCntRow = db
          .prepare("SELECT COUNT(*) as cnt FROM users WHERE sponsor_id = ?")
          .get(ancestor.id) as { cnt: number };
        const unlocked = unlockedLevelsForDirects(directCntRow.cnt);

        if (level <= unlocked) {
          const ratePct = GENERATION_LEVEL_RATES[level - 1] || 0;
          const levelBonus = Number(((tier.amount * ratePct) / 1000).toFixed(2)); // scaled 10% of package volume as gen pool
          if (levelBonus > 0) {
            db.prepare(
              `UPDATE users SET usdt_balance = usdt_balance + ?, total_level_earned = total_level_earned + ? WHERE id = ?`
            ).run(levelBonus, levelBonus, ancestor.id);

            db.prepare(
              `INSERT INTO transactions (user_id, type, amount, fee, net_amount, status, note)
               VALUES (?, 'level_bonus', ?, 0, ?, 'completed', ?)`
            ).run(
              ancestor.id,
              levelBonus,
              levelBonus,
              `Level ${level} Generation Bonus (${ratePct}%) from ${user.username}`
            );
          }
        }
        currentAncestorId = ancestor.sponsor_id;
      }

      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }

    return NextResponse.json({
      ok: true,
      message: `${tier.name} Package ($${tier.amount}) activated successfully!`,
    });
  } catch (err) {
    console.error("Package activation error:", err);
    return NextResponse.json({ error: "Package activation failed." }, { status: 500 });
  }
}
