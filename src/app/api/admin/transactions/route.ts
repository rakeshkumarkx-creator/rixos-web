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
    const txId = Number(body.transactionId);
    const decision = body.decision === "approve" ? "approved" : "rejected";

    const db = getDb();
    const tx = db
      .prepare("SELECT * FROM transactions WHERE id = ?")
      .get(txId) as
      | {
          id: number;
          user_id: number;
          type: string;
          amount: number;
          net_amount: number;
          status: string;
        }
      | undefined;

    if (!tx || tx.status !== "pending") {
      return NextResponse.json(
        { error: "Pending transaction not found." },
        { status: 404 }
      );
    }

    db.exec("BEGIN");
    try {
      db.prepare("UPDATE transactions SET status = ? WHERE id = ?").run(decision, tx.id);

      if (tx.type === "deposit" && decision === "approved") {
        db.prepare(
          "UPDATE users SET usdt_balance = usdt_balance + ?, total_deposited = total_deposited + ? WHERE id = ?"
        ).run(tx.amount, tx.amount, tx.user_id);
      } else if (tx.type === "withdrawal") {
        if (decision === "approved") {
          db.prepare(
            "UPDATE users SET total_withdrawn = total_withdrawn + ? WHERE id = ?"
          ).run(tx.net_amount, tx.user_id);
        } else {
          // Refund balance on rejection
          db.prepare(
            "UPDATE users SET usdt_balance = usdt_balance + ? WHERE id = ?"
          ).run(tx.amount, tx.user_id);
        }
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }

    return NextResponse.json({
      ok: true,
      message: `Transaction #${tx.id} (${tx.type}) ${decision}.`,
    });
  } catch (err) {
    console.error("Admin tx action error:", err);
    return NextResponse.json({ error: "Action failed." }, { status: 500 });
  }
}
