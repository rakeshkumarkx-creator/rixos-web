import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { MIN_WITHDRAWAL_USDT, WITHDRAWAL_FEE_PCT } from "@/lib/mlm";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const amount = Number(body.amount);
    const walletAddress = String(body.walletAddress || "").trim();

    if (!Number.isFinite(amount) || amount < MIN_WITHDRAWAL_USDT) {
      return NextResponse.json(
        { error: `Minimum withdrawal is ${MIN_WITHDRAWAL_USDT} USDT.` },
        { status: 400 }
      );
    }
    if (!/^0x[a-fA-F0-9]{40}$/.test(walletAddress)) {
      return NextResponse.json(
        { error: "Enter a valid BEP-20 (BSC) wallet address starting with 0x..." },
        { status: 400 }
      );
    }

    const db = getDb();
    const freshUser = db
      .prepare("SELECT usdt_balance FROM users WHERE id = ?")
      .get(user.id) as { usdt_balance: number };

    if (freshUser.usdt_balance < amount) {
      return NextResponse.json(
        { error: "Insufficient USDT balance." },
        { status: 400 }
      );
    }

    const fee = Number(((amount * WITHDRAWAL_FEE_PCT) / 100).toFixed(2));
    const netAmount = Number((amount - fee).toFixed(2));

    db.exec("BEGIN");
    try {
      db.prepare(
        "UPDATE users SET usdt_balance = usdt_balance - ? WHERE id = ?"
      ).run(amount, user.id);

      db.prepare(
        `INSERT INTO transactions (user_id, type, amount, fee, net_amount, wallet_address, status, note)
         VALUES (?, 'withdrawal', ?, ?, ?, ?, 'pending', ?)`
      ).run(
        user.id,
        amount,
        fee,
        netAmount,
        walletAddress,
        `BEP-20 Withdrawal ($${amount}, 10% fee $${fee}, net $${netAmount})`
      );
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }

    return NextResponse.json({
      ok: true,
      message: `Withdrawal request for ${amount} USDT submitted (Net payout: ${netAmount} USDT after 10% fee).`,
    });
  } catch (err) {
    console.error("Withdraw error:", err);
    return NextResponse.json({ error: "Withdrawal request failed." }, { status: 500 });
  }
}
