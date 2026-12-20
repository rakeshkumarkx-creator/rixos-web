"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PACKAGE_TIERS } from "@/lib/mlm";

interface DashboardData {
  user: {
    id: number;
    username: string;
    email: string;
    role: string;
    referral_code: string;
    subscription_active: number;
    usdt_balance: number;
    total_deposited: number;
    total_withdrawn: number;
    total_roi_earned: number;
    total_direct_earned: number;
    total_level_earned: number;
    current_rank: number;
  };
  packages: Array<{
    id: number;
    package_name: string;
    amount: number;
    daily_roi_rate: number;
    cap_multiplier: number;
    earned_amount: number;
    status: string;
    created_at: string;
  }>;
  transactions: Array<{
    id: number;
    type: string;
    amount: number;
    fee: number;
    net_amount: number;
    status: string;
    note: string;
    created_at: string;
  }>;
  directs: Array<{
    id: number;
    username: string;
    referral_code: string;
    side: string;
    subscription_active: number;
    total_deposited: number;
  }>;
  unlockedLevels: number;
  settings: Record<string, string>;
}

export default function MemberPanelPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [authError, setAuthError] = useState(false);
  const [tab, setTab] = useState<"packages" | "wallet" | "casino" | "network">("packages");
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  const [depAmount, setDepAmount] = useState("100");
  const [depHash, setDepHash] = useState("");
  const [wdAmount, setWdAmount] = useState("20");
  const [wdAddr, setWdAddr] = useState("");
  const [betAmount, setBetAmount] = useState("10");
  const [casinoGame, setCasinoGame] = useState("RIXOS Roulette");

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/member/dashboard", { credentials: "include" });
      if (res.status === 401) {
        setAuthError(true);
        return;
      }
      if (res.ok) {
        const json = await res.json();
        setData(json);
      } else {
        const err = await res.text().catch(() => "");
        console.error("Dashboard fetch failed", res.status, err);
      }
    } catch (e) {
      console.error("Dashboard network error", e);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const showMsg = (text: string, isError = false) => {
    setNotice({ text, isError });
  };

  const activateSubscription = async () => {
    const res = await fetch("/api/member/packages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ action: "subscription" }),
    });
    const json = await res.json();
    showMsg(json.message || json.error, !res.ok);
    if (res.ok) loadDashboard();
  };

  const activatePackage = async (packageName: string) => {
    const res = await fetch("/api/member/packages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ packageName }),
    });
    const json = await res.json();
    showMsg(json.message || json.error, !res.ok);
    if (res.ok) loadDashboard();
  };

  const submitDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/member/deposit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ amount: Number(depAmount), txHash: depHash }),
    });
    const json = await res.json();
    showMsg(json.message || json.error, !res.ok);
    if (res.ok) {
      setDepHash("");
      loadDashboard();
    }
  };

  const submitWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/member/withdraw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ amount: Number(wdAmount), walletAddress: wdAddr }),
    });
    const json = await res.json();
    showMsg(json.message || json.error, !res.ok);
    if (res.ok) {
      setWdAddr("");
      loadDashboard();
    }
  };

  const playCasino = async () => {
    const res = await fetch("/api/member/casino", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ game: casinoGame, bet: Number(betAmount) }),
    });
    const json = await res.json();
    if (!res.ok) {
      showMsg(json.error, true);
      return;
    }
    showMsg(
      json.won
        ? `${casinoGame}: YOU WON $${json.payout} USDT! New balance: $${json.newBalance}`
        : `${casinoGame}: Bet $${json.bet} settled. New balance: $${json.newBalance}`,
      !json.won
    );
    loadDashboard();
  };

  if (authError) {
    return (
      <main className="section-block" style={{ minHeight: "75vh", display: "grid", placeItems: "center" }}>
        <div className="fin-card" style={{ maxWidth: "460px", textAlign: "center" }}>
          <h2>Member Login Required</h2>
          <p style={{ color: "var(--text-muted)", margin: "0.75rem 0 1.25rem" }}>
            Sign in to access your RIXOS USDT wallet, packages, referral tree, and Casino lobby.
          </p>
          <Link href="/login" className="btn btn-crimson">
            Go to Login &rarr;
          </Link>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="section-block" style={{ minHeight: "75vh", display: "grid", placeItems: "center" }}>
        <p>Loading RIXOS Member Panel...</p>
      </main>
    );
  }

  const { user, packages, transactions, directs, unlockedLevels, settings } = data;
  const inviteLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/register?ref=${user.referral_code}`
      : `/register?ref=${user.referral_code}`;

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "0.78rem 1rem",
    borderRadius: "10px",
    background: "rgba(255,255,255,0.06)",
    border: "1px solid rgba(255,255,255,0.2)",
    color: "var(--text-main)",
    fontFamily: "inherit",
  };

  return (
    <main className="section-block" style={{ minHeight: "90vh", borderBottom: "none" }}>
      <div className="container">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-wrap", gap: "1rem", flexWrap: "wrap", marginBottom: "2rem" }}>
          <div>
            <span className="section-kicker">RIXOS Member Workspace</span>
            <h1 className="section-title" style={{ marginBottom: "0.25rem" }}>
              Welcome, <span className="gradient-text">{user.username}</span>
            </h1>
            <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
              Referral Code: <strong>{user.referral_code}</strong> &bull;{" "}
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(inviteLink);
                  showMsg("Referral invite link copied!");
                }}
                style={{ background: "none", border: "none", color: "#38bdf8", cursor: "pointer", textDecoration: "underline" }}
              >
                Copy Invite Link
              </button>
            </p>
          </div>

          {!user.subscription_active ? (
            <button type="button" onClick={activateSubscription} className="btn btn-crimson">
              Activate $30 Subscription (50% L1 Bonus)
            </button>
          ) : (
            <span className="btn btn-outline" style={{ borderColor: "#22c55e", color: "#4ade80" }}>
              &#10003; $30 Subscription Active
            </span>
          )}
        </div>

        {notice && (
          <div
            className="fin-card"
            style={{
              marginBottom: "1.5rem",
              padding: "0.9rem 1.25rem",
              borderColor: notice.isError ? "rgba(248,113,113,0.6)" : "rgba(56,189,248,0.6)",
              color: notice.isError ? "#fca5a5" : "#7dd3fc",
            }}
          >
            {notice.text}
          </div>
        )}

        {/* STAT CARDS */}
        <div className="plan-grid" style={{ marginBottom: "2rem" }}>
          <div className="fin-card">
            <span className="section-kicker">BEP-20 Wallet</span>
            <h2 style={{ fontSize: "1.9rem", margin: "0.35rem 0" }}>
              ${user.usdt_balance.toFixed(2)}
            </h2>
            <p style={{ fontSize: "0.82rem", color: "#38bdf8" }}>Available USDT</p>
          </div>
          <div className="fin-card">
            <span className="section-kicker">Daily ROI Earned</span>
            <h2 style={{ fontSize: "1.9rem", margin: "0.35rem 0" }}>
              ${user.total_roi_earned.toFixed(2)}
            </h2>
            <p style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
              300% Non-Working / 500% Working Cap
            </p>
          </div>
          <div className="fin-card">
            <span className="section-kicker">Direct &amp; Level Income</span>
            <h2 style={{ fontSize: "1.9rem", margin: "0.35rem 0" }}>
              ${(user.total_direct_earned + user.total_level_earned).toFixed(2)}
            </h2>
            <p style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
              Direct: ${user.total_direct_earned.toFixed(2)} &bull; Level: ${user.total_level_earned.toFixed(2)}
            </p>
          </div>
          <div className="fin-card">
            <span className="section-kicker">Generation Unlock</span>
            <h2 style={{ fontSize: "1.9rem", margin: "0.35rem 0" }}>
              {unlockedLevels} / 21 Levels
            </h2>
            <p style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
              {directs.length} Direct Referrals (10 for all 21)
            </p>
          </div>
        </div>

        {/* NAVIGATION TABS */}
        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", marginBottom: "1.75rem" }}>
          {(["packages", "wallet", "casino", "network"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={tab === t ? "btn btn-crimson" : "btn btn-outline"}
            >
              {t === "packages" && "Packages & ROI"}
              {t === "wallet" && "BEP-20 Wallet"}
              {t === "casino" && "Casino API Lobby"}
              {t === "network" && "Network & Ledger"}
            </button>
          ))}
        </div>

        {tab === "packages" && (
          <div style={{ display: "grid", gap: "2rem" }}>
            <div className="plan-grid">
              {PACKAGE_TIERS.map((pkg) => (
                <div key={pkg.name} className="fin-card">
                  <span className="section-kicker">{pkg.name}</span>
                  <h3 style={{ fontSize: "1.75rem", margin: "0.3rem 0" }}>${pkg.amount}</h3>
                  <p style={{ color: "#38bdf8", fontWeight: 700, marginBottom: "0.75rem" }}>
                    {pkg.dailyRoiPct}% Daily ROI
                  </p>
                  <button
                    type="button"
                    onClick={() => activatePackage(pkg.name)}
                    className="btn btn-crimson"
                    style={{ width: "100%", justifyContent: "center" }}
                  >
                    Activate ${pkg.amount}
                  </button>
                </div>
              ))}
            </div>

            <div className="fin-card">
              <h3 style={{ marginBottom: "1rem" }}>Your Active Packages</h3>
              {packages.length === 0 ? (
                <p style={{ color: "var(--text-muted)" }}>No active packages yet.</p>
              ) : (
                <div className="table-wrap">
                  <table className="fin-table">
                    <thead>
                      <tr>
                        <th>Package</th>
                        <th>Amount</th>
                        <th>Daily Rate</th>
                        <th>Cap</th>
                        <th>Earned</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {packages.map((p) => (
                        <tr key={p.id}>
                          <td>{p.package_name}</td>
                          <td>${p.amount}</td>
                          <td>{p.daily_roi_rate}%</td>
                          <td>{p.cap_multiplier * 100}% (${p.amount * p.cap_multiplier})</td>
                          <td>${p.earned_amount.toFixed(2)}</td>
                          <td>{p.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "wallet" && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.5rem" }}>
            <form onSubmit={submitDeposit} className="fin-card" style={{ display: "grid", gap: "0.9rem" }}>
              <h3>Deposit USDT (BEP-20 Only)</h3>
              <p style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                Send BEP-20 USDT (min 100 USDT) to:<br />
                <code style={{ color: "#38bdf8", wordBreak: "break-all" }}>
                  {settings.deposit_bep20_address}
                </code>
              </p>
              <input
                type="number"
                min={100}
                step="0.01"
                value={depAmount}
                onChange={(e) => setDepAmount(e.target.value)}
                placeholder="Amount (min 100 USDT)"
                style={inputStyle}
                required
              />
              <input
                type="text"
                value={depHash}
                onChange={(e) => setDepHash(e.target.value)}
                placeholder="BEP-20 Transaction Hash (0x...)"
                style={inputStyle}
                required
              />
              <button type="submit" className="btn btn-crimson" style={{ justifyContent: "center" }}>
                Submit Deposit Request
              </button>
            </form>

            <form onSubmit={submitWithdraw} className="fin-card" style={{ display: "grid", gap: "0.9rem" }}>
              <h3>Withdraw USDT (BEP-20)</h3>
              <p style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                Min withdrawal: 10 USDT &bull; 10% service charge applied automatically.
              </p>
              <input
                type="number"
                min={10}
                step="0.01"
                value={wdAmount}
                onChange={(e) => setWdAmount(e.target.value)}
                placeholder="Amount (min 10 USDT)"
                style={inputStyle}
                required
              />
              <input
                type="text"
                value={wdAddr}
                onChange={(e) => setWdAddr(e.target.value)}
                placeholder="Your BEP-20 Wallet Address (0x...)"
                style={inputStyle}
                required
              />
              <button type="submit" className="btn btn-web3" style={{ justifyContent: "center" }}>
                Request Withdrawal
              </button>
            </form>
          </div>
        )}

        {tab === "casino" && (
          <div className="fin-card" style={{ maxWidth: "640px" }}>
            <span className="section-kicker">Third-Party Casino API (Sandbox)</span>
            <h3 style={{ margin: "0.35rem 0 0.75rem" }}>Play Using Main USDT Balance</h3>
            <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", marginBottom: "1rem" }}>
              Launch a game session connected directly to your RIXOS USDT ledger.
            </p>
            <div style={{ display: "grid", gap: "0.9rem" }}>
              <select
                value={casinoGame}
                onChange={(e) => setCasinoGame(e.target.value)}
                style={inputStyle}
              >
                <option value="RIXOS Roulette">RIXOS VIP Roulette</option>
                <option value="Cyber Crash">Cyber Crash Multiplier</option>
                <option value="Dubai Baccarat">Dubai Live Baccarat</option>
              </select>
              <input
                type="number"
                min={1}
                max={500}
                value={betAmount}
                onChange={(e) => setBetAmount(e.target.value)}
                style={inputStyle}
              />
              <button type="button" onClick={playCasino} className="btn btn-crimson" style={{ justifyContent: "center" }}>
                Place Bet (${betAmount} USDT)
              </button>
            </div>
          </div>
        )}

        {tab === "network" && (
          <div style={{ display: "grid", gap: "1.5rem" }}>
            <div className="fin-card">
              <h3 style={{ marginBottom: "0.75rem" }}>Direct Referrals ({directs.length})</h3>
              {directs.length === 0 ? (
                <p style={{ color: "var(--text-muted)" }}>No direct referrals yet. Share your invite link!</p>
              ) : (
                <div className="table-wrap">
                  <table className="fin-table">
                    <thead>
                      <tr>
                        <th>Username</th>
                        <th>Code</th>
                        <th>Side</th>
                        <th>Deposited</th>
                      </tr>
                    </thead>
                    <tbody>
                      {directs.map((d) => (
                        <tr key={d.id}>
                          <td>{d.username}</td>
                          <td>{d.referral_code}</td>
                          <td>{d.side}</td>
                          <td>${d.total_deposited}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="fin-card">
              <h3 style={{ marginBottom: "0.75rem" }}>Recent Transactions</h3>
              <div className="table-wrap">
                <table className="fin-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td>{tx.type}</td>
                        <td>${tx.amount.toFixed(2)}</td>
                        <td>{tx.status}</td>
                        <td>{tx.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
