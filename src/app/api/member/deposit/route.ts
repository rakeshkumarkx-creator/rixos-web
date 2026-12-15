import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { MIN_DEPOSIT_USDT } from "@/lib/mlm";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const amount = Number(body.amount);
    const txHash = String(body.txHash || "").trim();

    if (!Number.isFinite(amount) || amount < MIN_DEPOSIT_USDT) {
      return NextResponse.json(
        { error: `Minimum BEP-20 USDT deposit is ${MIN_DEPOSIT_USDT} USDT.` },
        { status: 400 }
      );
    }
    if (txHash.length < 10) {
      return NextResponse.json(
        { error: "Valid BEP-20 Transaction Hash (TxID) is required." },
        { status: 400 }
      );
    }

    const db = getDb();
    const addrRow = db
      .prepare("SELECT value FROM settings WHERE key = 'deposit_bep20_address'")
      .get() as { value: string } | undefined;
    const depositAddress = addrRow?.value || "";

    db.prepare(
      `INSERT INTO transactions (user_id, type, amount, fee, net_amount, tx_hash, wallet_address, status, note)
       VALUES (?, 'deposit', ?, 0, ?, ?, ?, 'pending', ?)`
    ).run(
      user.id,
      amount,
      amount,
      txHash,
      depositAddress,
      `BEP-20 USDT Deposit Request ($${amount})`
    );

    return NextResponse.json({
      ok: true,
      message: `Deposit of ${amount} USDT submitted for Admin/Chain verification.`,
    });
  } catch (err) {
    console.error("Deposit error:", err);
    return NextResponse.json({ error: "Deposit request failed." }, { status: 500 });
  }
}
