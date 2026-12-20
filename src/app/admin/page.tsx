"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";

interface AdminOverview {
  stats: {
    totalUsers: number;
    totalDeposited: number;
    totalWithdrawn: number;
    totalUserBalances: number;
    activePackagesCount: number;
    activePackagesVolume: number;
  };
  pendingTransactions: Array<{
    id: number;
    username: string;
    type: string;
    amount: number;
    net_amount: number;
    tx_hash: string;
    wallet_address: string;
    note: string;
  }>;
  users: Array<{
    id: number;
    username: string;
    email: string;
    role: string;
    referral_code: string;
    usdt_balance: number;
    total_deposited: number;
    total_roi_earned: number;
    is_active: number;
  }>;
  settings: Record<string, string>;
}

export default function AdminPanelPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [bep20Addr, setBep20Addr] = useState("");

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/admin/overview", { credentials: "include" });
    if (res.status === 401 || res.status === 403) {
      setForbidden(true);
      return;
    }
    if (res.ok) {
      const json: AdminOverview = await res.json();
      setData(json);
      setBep20Addr(json.settings.deposit_bep20_address || "");
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const runDailyRoi = async () => {
    const res = await fetch("/api/admin/roi", { method: "POST", credentials: "include" });
    const json = await res.json();
    setNotice({ text: json.message || json.error, isError: !res.ok });
    if (res.ok) loadOverview();
  };

  const handleTxDecision = async (transactionId: number, decision: "approve" | "reject") => {
    const res = await fetch("/api/admin/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ transactionId, decision }),
    });
    const json = await res.json();
    setNotice({ text: json.message || json.error, isError: !res.ok });
    if (res.ok) loadOverview();
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ deposit_bep20_address: bep20Addr }),
    });
    const json = await res.json();
    setNotice({ text: json.message || json.error, isError: !res.ok });
  };

  if (forbidden) {
    return (
      <main className="section-block" style={{ minHeight: "75vh", display: "grid", placeItems: "center" }}>
        <div className="fin-card" style={{ maxWidth: "460px", textAlign: "center" }}>
          <h2>Admin Access Required</h2>
          <p style={{ color: "var(--text-muted)", margin: "0.75rem 0 1.25rem" }}>
            Please sign in with an Administrator account (<code>admin</code> / <code>admin123</code>) to manage RIXOS.
          </p>
          <Link href="/login" className="btn btn-crimson">
            Go to Admin Login &rarr;
          </Link>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="section-block" style={{ minHeight: "75vh", display: "grid", placeItems: "center" }}>
        <p>Loading RIXOS Admin Control Center...</p>
      </main>
    );
  }

  const { stats, pendingTransactions, users } = data;

  return (
    <main className="section-block" style={{ minHeight: "90vh", borderBottom: "none" }}>
      <div className="container">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem", marginBottom: "2rem" }}>
          <div>
            <span className="section-kicker">RIXOS Command Center</span>
            <h1 className="section-title" style={{ marginBottom: "0.25rem" }}>
              Admin <span className="gradient-text">Control Panel</span>
            </h1>
          </div>
          <button type="button" onClick={runDailyRoi} className="btn btn-crimson">
            Run Daily ROI Distribution
          </button>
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

        <div className="plan-grid" style={{ marginBottom: "2rem" }}>
          <div className="fin-card">
            <span className="section-kicker">Total Members</span>
            <h2 style={{ fontSize: "1.9rem", margin: "0.35rem 0" }}>{stats.totalUsers}</h2>
          </div>
          <div className="fin-card">
            <span className="section-kicker">Total Deposited</span>
            <h2 style={{ fontSize: "1.9rem", margin: "0.35rem 0" }}>${stats.totalDeposited.toFixed(2)}</h2>
          </div>
          <div className="fin-card">
            <span className="section-kicker">Total Withdrawn</span>
            <h2 style={{ fontSize: "1.9rem", margin: "0.35rem 0" }}>${stats.totalWithdrawn.toFixed(2)}</h2>
          </div>
          <div className="fin-card">
            <span className="section-kicker">Active Package Volume</span>
            <h2 style={{ fontSize: "1.9rem", margin: "0.35rem 0" }}>${stats.activePackagesVolume.toFixed(2)}</h2>
          </div>
        </div>

        {/* PENDING DEPOSITS & WITHDRAWALS */}
        <div className="fin-card" style={{ marginBottom: "2rem" }}>
          <h3 style={{ marginBottom: "1rem" }}>
            Pending BEP-20 Deposits &amp; Withdrawals ({pendingTransactions.length})
          </h3>
          {pendingTransactions.length === 0 ? (
            <p style={{ color: "var(--text-muted)" }}>No pending requests right now.</p>
          ) : (
            <div className="table-wrap">
              <table className="fin-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>User</th>
                    <th>Type</th>
                    <th>Amount</th>
                    <th>TxHash / Wallet</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingTransactions.map((tx) => (
                    <tr key={tx.id}>
                      <td>#{tx.id}</td>
                      <td>{tx.username}</td>
                      <td>{tx.type}</td>
                      <td>${tx.amount.toFixed(2)} (Net ${tx.net_amount.toFixed(2)})</td>
                      <td style={{ maxWidth: "220px", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {tx.tx_hash || tx.wallet_address}
                      </td>
                      <td style={{ display: "flex", gap: "0.5rem" }}>
                        <button
                          type="button"
                          onClick={() => handleTxDecision(tx.id, "approve")}
                          className="btn btn-crimson"
                          style={{ padding: "0.4rem 0.8rem", fontSize: "0.78rem" }}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTxDecision(tx.id, "reject")}
                          className="btn btn-outline"
                          style={{ padding: "0.4rem 0.8rem", fontSize: "0.78rem" }}
                        >
                          Reject
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* MEMBERS DIRECTORY */}
        <div className="fin-card" style={{ marginBottom: "2rem" }}>
          <h3 style={{ marginBottom: "1rem" }}>Registered Members ({users.length})</h3>
          <div className="table-wrap">
            <table className="fin-table">
              <thead>
                <tr>
                  <th>Username</th>
                  <th>Role</th>
                  <th>Code</th>
                  <th>Balance</th>
                  <th>Deposited</th>
                  <th>ROI Earned</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.username}</td>
                    <td>{u.role}</td>
                    <td>{u.referral_code}</td>
                    <td>${u.usdt_balance.toFixed(2)}</td>
                    <td>${u.total_deposited.toFixed(2)}</td>
                    <td>${u.total_roi_earned.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* PLATFORM SETTINGS */}
        <form onSubmit={saveSettings} className="fin-card" style={{ maxWidth: "600px", display: "grid", gap: "0.9rem" }}>
          <h3>BEP-20 Treasury Settings</h3>
          <label style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
            Deposit Receiving BEP-20 Address
          </label>
          <input
            type="text"
            value={bep20Addr}
            onChange={(e) => setBep20Addr(e.target.value)}
            style={{
              width: "100%",
              padding: "0.78rem 1rem",
              borderRadius: "10px",
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.2)",
              color: "var(--text-main)",
            }}
          />
          <button type="submit" className="btn btn-web3" style={{ width: "fit-content" }}>
            Save Settings
          </button>
        </form>
      </div>
    </main>
  );
}
