import React from "react";
import Link from "next/link";
import { GENERATION_LEVEL_RATES, PACKAGE_TIERS, RANK_TIERS } from "@/lib/mlm";

export default function BusinessPlanPage() {
  return (
    <main>
      <section className="hero-cinematic video-bg-wrapper" style={{ minHeight: "58vh" }}>
        <video
          className="video-bg-media"
          data-smart-video
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/assets/posters/blockchain-globe.jpg"
        >
          <source src="/assets/videos/blockchain-globe.mp4" type="video/mp4" />
        </video>
        <div className="video-bg-overlay" aria-hidden="true" />
        <div className="container hero-content reveal is-visible" style={{ position: "relative", zIndex: 2 }}>
          <span className="section-kicker">RIXOS Compensation Architecture</span>
          <h1 className="hero-headline">
            RIXOS <span className="gradient-text">Compensation &amp; ROI</span> Plan
          </h1>
          <p className="hero-tagline">
            $30 optional subscription, $100–$5,000 packages, 0.4%–0.7% daily ROI, 24h Excellence
            Awards, 21-level generation bonuses, and 15 ranks settled in BEP-20 USDT.
          </p>
        </div>
      </section>

      <section className="section-block">
        <div className="container">
          <header className="section-header reveal">
            <span className="section-kicker">Packages &amp; Subscription</span>
            <h2 className="section-title">
              Membership Access &amp; <span className="gradient-text">Business Packages</span>
            </h2>
          </header>

          <div className="fin-card reveal" style={{ marginBottom: "1.5rem", borderColor: "rgba(255,36,61,0.45)" }}>
            <span className="eco-pill">Optional Subscription</span>
            <div className="fin-price">$30 Membership Access</div>
            <p style={{ margin: 0, color: "var(--text-muted)" }}>
              Optional membership subscription unlocking a <strong>50% Direct Income Benefit (Level 1)</strong> on
              direct subscription referrals, plus standard <strong>5% Direct Referral Bonus</strong> on packages.
            </p>
          </div>

          <div className="plan-grid reveal">
            {PACKAGE_TIERS.map((pkg) => (
              <article
                key={pkg.name}
                className="fin-card"
                style={pkg.name === "Diamond" ? { borderColor: "rgba(255,36,61,0.5)" } : undefined}
              >
                <span className="eco-pill">{pkg.name}</span>
                <div className="fin-price">${pkg.amount.toLocaleString()}</div>
                <p style={{ margin: 0, color: "var(--text-muted)" }}>
                  Daily ROI: {pkg.dailyRoiPct}% &bull; 300%/500% Cap
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section-block">
        <div className="container">
          <div className="leadership-preview-grid reveal">
            <article className="fin-card">
              <span className="eco-pill">24-Hour Direct Business Reward</span>
              <h3 style={{ margin: "0.4rem 0 0.75rem" }}>Excellence Leadership Award</h3>
              <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginBottom: "0.75rem" }}>
                Left-right matching ratio under the same package activated within a 24-hour window.
              </p>
              <table className="fin-table">
                <thead>
                  <tr>
                    <th>Matching Ratio</th>
                    <th>Reward</th>
                  </tr>
                </thead>
                <tbody>
                  {PACKAGE_TIERS.map((pkg) => (
                    <tr key={pkg.name}>
                      <td>${pkg.amount.toLocaleString()} : ${pkg.amount.toLocaleString()}</td>
                      <td style={{ color: "#38bdf8", fontWeight: 700 }}>${pkg.excellenceReward.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </article>

            <article className="fin-card">
              <span className="eco-pill">10 Directs = All 21 Levels</span>
              <h3 style={{ margin: "0.4rem 0 0.75rem" }}>21-Level Generation Bonus</h3>
              <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginBottom: "0.75rem" }}>
                1st–9th directs unlock 2 levels each (1–18); 10th direct unlocks 3 levels (19–21).
              </p>
              <table className="fin-table">
                <thead>
                  <tr>
                    <th>Levels</th>
                    <th>Bonus Rate</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td>Level 1</td><td>{GENERATION_LEVEL_RATES[0]}%</td></tr>
                  <tr><td>Level 2</td><td>{GENERATION_LEVEL_RATES[1]}%</td></tr>
                  <tr><td>Level 3</td><td>{GENERATION_LEVEL_RATES[2]}%</td></tr>
                  <tr><td>Level 4</td><td>{GENERATION_LEVEL_RATES[3]}%</td></tr>
                  <tr><td>Level 5–6</td><td>4%</td></tr>
                  <tr><td>Level 7–8</td><td>3%</td></tr>
                  <tr><td>Level 9–19</td><td>2%</td></tr>
                  <tr><td>Level 20–21</td><td>1%</td></tr>
                </tbody>
              </table>
            </article>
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
              40:60 business volume ratio &bull; Minimum 20% monthly maintenance for subsequent rank rewards.
            </p>
          </header>

          <article className="fin-card reveal" style={{ overflowX: "auto" }}>
            <table className="fin-table">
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
          </article>
        </div>
      </section>

      <section id="policy" className="section-block" style={{ borderBottom: "none" }}>
        <div className="container">
          <header className="section-header reveal">
            <span className="section-kicker">Treasury Rules</span>
            <h2 className="section-title">
              Deposit &amp; <span className="gradient-text">Withdrawal Policy</span>
            </h2>
          </header>

          <div className="plan-grid reveal">
            <div className="fin-card"><span className="eco-pill">01</span><h3>Min Deposit</h3><div className="fin-price">100 USDT</div></div>
            <div className="fin-card"><span className="eco-pill">02</span><h3>Min Withdrawal</h3><div className="fin-price">10 USDT</div></div>
            <div className="fin-card"><span className="eco-pill">03</span><h3>Network</h3><div className="fin-price" style={{ fontSize: "1.35rem" }}>BNB Smart Chain (BEP-20)</div></div>
            <div className="fin-card"><span className="eco-pill">04</span><h3>Service Charge</h3><div className="fin-price">10%</div></div>
            <div className="fin-card"><span className="eco-pill">05</span><h3>Automation</h3><div className="fin-price" style={{ fontSize: "1.35rem" }}>24/7 Automated</div></div>
          </div>

          <div style={{ marginTop: "2rem" }}>
            <Link href="/register" className="btn btn-crimson">
              Get Started Now &rarr;
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
