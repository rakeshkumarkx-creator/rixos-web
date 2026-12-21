import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { randomBytes, scryptSync } from "node:crypto";

const globalForDb = globalThis as unknown as {
  __rixosDb?: DatabaseSync;
};

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      referral_code TEXT UNIQUE NOT NULL,
      sponsor_id INTEGER REFERENCES users(id),
      side TEXT NOT NULL DEFAULT 'left',
      subscription_active INTEGER NOT NULL DEFAULT 0,
      usdt_balance REAL NOT NULL DEFAULT 0,
      total_deposited REAL NOT NULL DEFAULT 0,
      total_withdrawn REAL NOT NULL DEFAULT 0,
      total_roi_earned REAL NOT NULL DEFAULT 0,
      total_direct_earned REAL NOT NULL DEFAULT 0,
      total_level_earned REAL NOT NULL DEFAULT 0,
      total_rank_earned REAL NOT NULL DEFAULT 0,
      total_excellence_earned REAL NOT NULL DEFAULT 0,
      current_rank INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS packages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      package_name TEXT NOT NULL,
      amount REAL NOT NULL,
      daily_roi_rate REAL NOT NULL,
      cap_multiplier REAL NOT NULL DEFAULT 3.0,
      earned_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      type TEXT NOT NULL,
      amount REAL NOT NULL,
      fee REAL NOT NULL DEFAULT 0,
      net_amount REAL NOT NULL,
      tx_hash TEXT DEFAULT '',
      wallet_address TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'completed',
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Seed default settings
  const defaultSettings: Record<string, string> = {
    min_deposit: "100",
    min_withdrawal: "10",
    withdrawal_fee_pct: "10",
    // No hardcoded deposit address: set DEPOSIT_BEP20_ADDRESS in env (or via admin settings UI).
    deposit_bep20_address: process.env.DEPOSIT_BEP20_ADDRESS?.trim() || "",
    casino_api_mode: "sandbox",
    maintenance_mode: "off",
  };
  const insertSetting = db.prepare(
    "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)"
  );
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, v);
  }

  // Seed default admin & demo member if users table is empty
  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM users").get() as {
    cnt: number;
  };
  if (countRow.cnt === 0) {
    const insertUser = db.prepare(`
      INSERT INTO users (
        username, email, password_hash, role, referral_code, sponsor_id,
        subscription_active, usdt_balance, total_deposited, total_roi_earned, total_direct_earned
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const adminRes = insertUser.run(
      "admin",
      "admin@rixos.live",
      hashPassword("admin123"),
      "admin",
      "RIXOS-ADMIN",
      null,
      1,
      50000,
      50000,
      0,
      0
    );
    const adminId = Number(adminRes.lastInsertRowid);

    const memberRes = insertUser.run(
      "rixos_member",
      "member@rixos.live",
      hashPassword("member123"),
      "member",
      "RIXOS-1001",
      adminId,
      1,
      2500,
      3000,
      142.5,
      75
    );
    const memberId = Number(memberRes.lastInsertRowid);

    db.prepare(`
      INSERT INTO packages (user_id, package_name, amount, daily_roi_rate, cap_multiplier, earned_amount, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(memberId, "Bronze", 500, 0.45, 5.0, 142.5, "active");

    const insertTx = db.prepare(`
      INSERT INTO transactions (user_id, type, amount, fee, net_amount, tx_hash, wallet_address, status, note)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertTx.run(
      memberId,
      "deposit",
      3000,
      0,
      3000,
      "0x9a8f12c4e7b8a31d002f94c6e1d3b5a7c9e2f4a8",
      "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
      "completed",
      "BEP-20 USDT Deposit"
    );
    insertTx.run(
      memberId,
      "package_purchase",
      500,
      0,
      500,
      "",
      "",
      "completed",
      "Activated Bronze Package ($500)"
    );
    insertTx.run(
      memberId,
      "roi",
      2.25,
      0,
      2.25,
      "",
      "",
      "completed",
      "Daily ROI (0.45%) on Bronze"
    );
  }
}

export function getDb(): DatabaseSync {
  if (!globalForDb.__rixosDb) {
    const dbPath = process.env.VERCEL
      ? "/tmp/rixos.db"
      : (() => {
          const dataDir = path.join(process.cwd(), "data");
          if (!fs.existsSync(dataDir)) {
            fs.mkdirSync(dataDir, { recursive: true });
          }
          return path.join(dataDir, "rixos.db");
        })();
    const db = new DatabaseSync(dbPath);
    initSchema(db);
    globalForDb.__rixosDb = db;
  }
  return globalForDb.__rixosDb;
}
