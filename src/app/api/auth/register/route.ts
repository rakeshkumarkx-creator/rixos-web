import { NextRequest, NextResponse } from "next/server";
import { getDb, hashPassword } from "@/lib/db";
import { createSession, SESSION_COOKIE_NAME } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const username = String(body.username || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const sponsorCode = String(body.sponsorCode || "").trim().toUpperCase();
    const side = body.side === "right" ? "right" : "left";

    if (username.length < 3 || !email.includes("@") || password.length < 6) {
      return NextResponse.json(
        { error: "Valid username (3+ chars), email, and password (6+ chars) are required." },
        { status: 400 }
      );
    }

    const db = getDb();
    const existing = db
      .prepare("SELECT id FROM users WHERE username = ? OR email = ?")
      .get(username, email);
    if (existing) {
      return NextResponse.json(
        { error: "Username or email is already registered." },
        { status: 409 }
      );
    }

    let sponsorId: number | null = null;
    if (sponsorCode) {
      const sponsor = db
        .prepare("SELECT id FROM users WHERE referral_code = ?")
        .get(sponsorCode) as { id: number } | undefined;
      if (!sponsor) {
        return NextResponse.json(
          { error: "Invalid Sponsor / Referral Code." },
          { status: 400 }
        );
      }
      sponsorId = sponsor.id;
    }

    const randomNum = Math.floor(1000 + Math.random() * 9000);
    const referralCode = `RIXOS-${username.slice(0, 4).toUpperCase()}${randomNum}`;

    const res = db
      .prepare(
        `INSERT INTO users (username, email, password_hash, role, referral_code, sponsor_id, side)
         VALUES (?, ?, ?, 'member', ?, ?, ?)`
      )
      .run(username, email, hashPassword(password), referralCode, sponsorId, side);

    const userId = Number(res.lastInsertRowid);
    const token = createSession(userId);

    const response = NextResponse.json({
      ok: true,
      user: { id: userId, username, email, role: "member", referral_code: referralCode },
    });
    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });
    return response;
  } catch (err) {
    console.error("Register error:", err);
    return NextResponse.json({ error: "Registration failed." }, { status: 500 });
  }
}
