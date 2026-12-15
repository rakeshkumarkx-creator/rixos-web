import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const db = getDb();
    const upsert = db.prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    );

    const allowedKeys = [
      "deposit_bep20_address",
      "min_deposit",
      "min_withdrawal",
      "withdrawal_fee_pct",
      "casino_api_mode",
      "maintenance_mode",
    ];
    for (const k of allowedKeys) {
      if (body[k] !== undefined) {
        upsert.run(k, String(body[k]).trim());
      }
    }

    return NextResponse.json({ ok: true, message: "Platform settings updated." });
  } catch (err) {
    console.error("Settings error:", err);
    return NextResponse.json({ error: "Failed to save settings." }, { status: 500 });
  }
}
