import React from "react";
import Link from "next/link";
import { PACKAGE_TIERS, RANK_TIERS } from "@/lib/mlm";

export default function BusinessPlanPage() {
  return (
    <main>
      <section className="page-hero">
        <div className="container">
          <span className="section-kicker">RIXOS Business Plan</span>
          <h1 className="section-title">
            Packages, ROI &amp; <span className="gradient-text">15 Leadership Ranks</span>
          </h1>
          <p className="section-desc">
            Transparent BEP-20 USDT participation with $30 optional subscription, $100–$6,000
            packages, 0.4%–0.7% daily ROI, 300%/500% caps, 21-level generation bonuses, and 15 ranks.
          </p>
        </div>
      </section>

      <section className="section-block">
        <div className="container">
          <header className="section-header reveal">
            <span className="section-kicker">Global Business Packages</span>
            <h2 className="section-title">
              Choose Your <span className="gradient-text">Participation Tier</span>
            </h2>
          </header>

          <div className="package-grid">
            {PACKAGE_TIERS.map((pkg) => (
              <article key={pkg.name} className="glass-card reveal">
                <span className="section-kicker">{pkg.name}</span>
                <h3 style={{ fontSize: "2rem", margin: "0.4rem 0" }}>${pkg.amount.toLocaleString()}</h3>
                <p style={{ color: "var(--blue-glow)", fontWeight: 700, marginBottom: "0.75rem" }}>
                  {pkg.dailyRoiPct}% Daily ROI
                </p>
                <p style={{ fontSize: "0.86rem", color: "var(--text-muted)" }}>
                  Non-Working Cap: 300% &bull; Working Cap: 500% &bull; 24h Excellence Award: ${pkg.excellenceReward}
                </p>
              </article>
            ))}
          </div>

          <div style={{ marginTop: "1.5rem" }} className="glass-card reveal">
            <h3>Optional $30 Membership Subscription</h3>
            <p style={{ color: "var(--text-muted)", marginTop: "0.4rem" }}>
              Optional membership access unlocking a <strong>50% Direct Income Benefit (Level 1)</strong> on
              direct subscription referrals, alongside standard <strong>5% Direct Referral Bonus</strong> on packages.
            </p>
          </div>
        </div>
      </section>

      <section className="section-block">
        <div className="container">
          <header className="section-header reveal">
            <span className="section-kicker">Leadership Achievement System</span>
            <h2 className="section-title">
              Ranks 01 to 15 <span className="gradient-text">Rewards</span>
            </h2>
            <p className="section-desc">
              40:60 business volume ratio &bull; Minimum 20% monthly rank volume maintenance for subsequent rewards.
            </p>
          </header>

          <div className="table-wrap reveal">
            <table className="rixos-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Title</th>
                  <th>Business Volume</th>
                  <th>Reward</th>
                </tr>
              </thead>
              <tbody>
                {RANK_TIERS.map((r) => (
                  <tr key={r.rank}>
                    <td>#{String(r.rank).padStart(2, "0")}</td>
                    <td>{r.name}</td>
                    <td>${r.volume.toLocaleString()}</td>
                    <td style={{ color: "#38bdf8", fontWeight: 700 }}>${r.reward.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: "2rem" }}>
            <Link href="/register" className="btn-primary">
              Get Started Now &rarr;
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
