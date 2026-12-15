import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const game = String(body.game || "RIXOS Roulette");
    const bet = Number(body.bet);

    if (!Number.isFinite(bet) || bet < 1 || bet > 500) {
      return NextResponse.json(
        { error: "Bet amount must be between $1 and $500 USDT." },
        { status: 400 }
      );
    }

    const db = getDb();
    const fresh = db
      .prepare("SELECT usdt_balance FROM users WHERE id = ?")
      .get(user.id) as { usdt_balance: number };

    if (fresh.usdt_balance < bet) {
      return NextResponse.json({ error: "Insufficient USDT balance." }, { status: 400 });
    }

    const won = Math.random() < 0.48;
    const payout = won ? Number((bet * 2).toFixed(2)) : 0;
    const delta = Number((payout - bet).toFixed(2));

    db.exec("BEGIN");
    try {
      db.prepare("UPDATE users SET usdt_balance = usdt_balance + ? WHERE id = ?").run(
        delta,
        user.id
      );
      db.prepare(
        `INSERT INTO transactions (user_id, type, amount, fee, net_amount, status, note)
         VALUES (?, ?, ?, 0, ?, 'completed', ?)`
      ).run(
        user.id,
        won ? "casino_win" : "casino_bet",
        won ? payout : bet,
        won ? payout : bet,
        `${game} (Sandbox API): Bet $${bet} → ${won ? `Won $${payout}` : "No win"}`
      );
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }

    return NextResponse.json({
      ok: true,
      won,
      bet,
      payout,
      newBalance: Number((fresh.usdt_balance + delta).toFixed(2)),
    });
  } catch (err) {
    console.error("Casino error:", err);
    return NextResponse.json({ error: "Casino API error." }, { status: 500 });
  }
}
