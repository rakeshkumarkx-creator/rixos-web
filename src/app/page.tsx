import React from "react";
import Link from "next/link";
import TradingViewWidget from "@/components/TradingViewWidget";

export default function HomePage() {
  return (
    <main>
      {/* 1. HERO SECTION */}
      <section className="hero-section video-bg-wrapper">
        <video
          className="video-bg-media"
          style={{ opacity: 0.72 }}
          data-smart-video
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/assets/posters/pin14.jpg"
        >
          <source src="/assets/videos/pinterest/pin14.mp4" type="video/mp4" />
        </video>
        <div className="video-bg-overlay" aria-hidden="true" />

        <div className="hero-ghost-brand" aria-hidden="true">
          RIXOS
        </div>

        <img
          src="/assets/images/hero-ai-robot.png"
          alt="Futuristic AI Robot"
          className="hero-robot-layer"
        />

        <div className="container hero-content">
          <div className="hero-badge">
            <img src="/assets/rixos-logo.jpg" alt="RIXOS" />
            <span>RIXOS GLOBAL DIGITAL ECOSYSTEM</span>
          </div>

          <h1 className="hero-title">
            WELCOME TO
            <br />
            THE FUTURE OF{" "}
            <span className="gradient-text">DIGITAL ECOSYSTEM</span>
          </h1>

          <p className="hero-sub">
            One Connected World. Multiple Digital Experiences.
          </p>

          <div className="hero-cta-row">
            <Link href="/ecosystem" className="btn-primary">
              Explore Ecosystem &rarr;
            </Link>
            <Link href="/register" className="btn-secondary">
              Join RIXOS
            </Link>
          </div>

          <div className="hero-quick-links">
            <Link href="/login" className="btn-outline">
              Login
            </Link>
            <Link href="/member" className="btn-outline">
              Member Panel
            </Link>
            <Link href="/admin" className="btn-outline">
              Admin Panel
            </Link>
          </div>
        </div>
      </section>

      {/* MARQUEE TICKER */}
      <div className="web3-ticker" aria-label="Ecosystem Ticker">
        <div className="ticker-track">
          <span className="ticker-item"><span>&#9670;</span> AI TECHNOLOGY</span>
          <span className="ticker-item"><span>&#9670;</span> BLOCKCHAIN INFRASTRUCTURE</span>
          <span className="ticker-item"><span>&#9670;</span> CRYPTO &amp; DIGITAL ASSETS</span>
          <span className="ticker-item"><span>&#9670;</span> NFT MARKETPLACE</span>
          <span className="ticker-item"><span>&#9670;</span> METAVERSE WORLD</span>
          <span className="ticker-item"><span>&#9670;</span> GAMING &amp; CASINO</span>
          <span className="ticker-item"><span>&#9670;</span> AI TECHNOLOGY</span>
          <span className="ticker-item"><span>&#9670;</span> BLOCKCHAIN INFRASTRUCTURE</span>
          <span className="ticker-item"><span>&#9670;</span> CRYPTO &amp; DIGITAL ASSETS</span>
          <span className="ticker-item"><span>&#9670;</span> NFT MARKETPLACE</span>
          <span className="ticker-item"><span>&#9670;</span> METAVERSE WORLD</span>
          <span className="ticker-item"><span>&#9670;</span> GAMING &amp; CASINO</span>
        </div>
      </div>

      {/* 2. ECOSYSTEM OVERVIEW (6 Pillars) */}
      <section className="section-block">
        <div className="container">
          <header className="section-header reveal">
            <span className="section-kicker">Featured Ecosystem</span>
            <h2 className="section-title">
              Six Core Pillars of <span className="gradient-text">RIXOS</span>
            </h2>
          </header>

          <div className="video-grid">
            <Link href="/ecosystem#ai" className="video-card reveal">
              <div className="video-card-media">
                <video data-smart-video autoPlay muted loop playsInline preload="metadata" poster="/assets/posters/pin1.jpg">
                  <source src="/assets/videos/pinterest/pin1.mp4" type="video/mp4" />
                </video>
              </div>
              <div className="video-card-body">
                <span className="video-card-tag">01 &bull; AI Technology</span>
                <h3>AI Studio</h3>
                <p>AI content, design, and smart tools for global teams.</p>
              </div>
            </Link>

            <Link href="/ecosystem#blockchain" className="video-card reveal">
              <div className="video-card-media">
                <video data-smart-video autoPlay muted loop playsInline preload="metadata" poster="/assets/posters/blockchain-globe.jpg">
                  <source src="/assets/videos/blockchain-globe.mp4" type="video/mp4" />
                </video>
              </div>
              <div className="video-card-body">
                <span className="video-card-tag">02 &bull; Blockchain</span>
                <h3>Blockchain Network</h3>
                <p>Transparent Web3 architecture and automated settlement rails.</p>
              </div>
            </Link>

            <Link href="/ecosystem#crypto" className="video-card reveal">
              <div className="video-card-media">
                <video data-smart-video autoPlay muted loop playsInline preload="metadata" poster="/assets/posters/pin3.jpg">
                  <source src="/assets/videos/pinterest/pin3.mp4" type="video/mp4" />
                </video>
              </div>
              <div className="video-card-body">
                <span className="video-card-tag">03 &bull; Crypto</span>
                <h3>Crypto &amp; Digital Assets</h3>
                <p>Digital asset utility &amp; automated BEP-20 USDT settlement.</p>
              </div>
            </Link>

            <Link href="/ecosystem#nft" className="video-card reveal">
              <div className="video-card-media">
                <video data-smart-video autoPlay muted loop playsInline preload="metadata" poster="/assets/posters/pin8.jpg">
                  <source src="/assets/videos/pinterest/pin8.mp4" type="video/mp4" />
                </video>
              </div>
              <div className="video-card-body">
                <span className="video-card-tag">04 &bull; NFT</span>
                <h3>NFT Marketplace</h3>
                <p>Unique digital collectibles and metaverse assets.</p>
              </div>
            </Link>

            <Link href="/ecosystem#metaverse" className="video-card reveal">
              <div className="video-card-media">
                <video data-smart-video autoPlay muted loop playsInline preload="metadata" poster="/assets/posters/pin6.jpg">
                  <source src="/assets/videos/pinterest/pin6.mp4" type="video/mp4" />
                </video>
              </div>
              <div className="video-card-body">
                <span className="video-card-tag">05 &bull; Metaverse</span>
                <h3>Metaverse World</h3>
                <p>Immersive 3D virtual spaces for gaming and commerce.</p>
              </div>
            </Link>

            <Link href="/ecosystem#casino" className="video-card reveal">
              <div className="video-card-media">
                <video data-smart-video autoPlay muted loop playsInline preload="metadata" poster="/assets/posters/pin15.jpg">
                  <source src="/assets/videos/pinterest/pin15.mp4" type="video/mp4" />
                </video>
              </div>
              <div className="video-card-body">
                <span className="video-card-tag">06 &bull; Gaming</span>
                <h3>Casino &amp; Gaming</h3>
                <p>Third-party casino API entertainment with platform balance.</p>
              </div>
            </Link>
          </div>

          <div style={{ marginTop: "2rem" }}>
            <Link href="/ecosystem" className="btn-secondary">
              Explore Complete Ecosystem &rarr;
            </Link>
          </div>
        </div>
      </section>

      {/* 2B. LIVE MARKET TERMINAL */}
      <section className="section-block">
        <div className="container">
          <header className="section-header reveal" style={{ marginBottom: "1.25rem" }}>
            <span className="section-kicker">Live Crypto Market</span>
            <h2 className="section-title">
              Real-Time <span className="gradient-text">TradingView</span>
            </h2>
          </header>
          <TradingViewWidget />
        </div>
      </section>

      {/* 3. BUSINESS INTRODUCTION */}
      <section className="section-block">
        <div className="container">
          <div className="business-intro-box reveal">
            <div>
              <span className="section-kicker">Business Opportunity</span>
              <h2 className="section-title">
                Structured <span className="gradient-text">Growth &amp; Rewards</span>
              </h2>
              <p className="section-desc">
                Participate through $100–$6,000 packages, 0.4%–0.7% daily ROI, 21-level generation
                bonuses, and 15 leadership ranks settled in BEP-20 USDT.
              </p>
              <div style={{ marginTop: "1.5rem" }}>
                <Link href="/business-plan" className="btn-primary">
                  View Business Plan &rarr;
                </Link>
              </div>
            </div>

            <div className="bp-mini-stats">
              <div className="bp-mini-stat">
                <strong>$100 – $6K</strong>
                <span>5 Business Packages</span>
              </div>
              <div className="bp-mini-stat">
                <strong>0.4% – 0.7%</strong>
                <span>Daily ROI Rate</span>
              </div>
              <div className="bp-mini-stat">
                <strong>21 Levels</strong>
                <span>Generation Bonus</span>
              </div>
              <div className="bp-mini-stat">
                <strong>15 Ranks</strong>
                <span>Up to $2M Reward</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. LEADERSHIP PREVIEW */}
      <section className="section-block">
        <div className="container">
          <header className="section-header reveal">
            <span className="section-kicker">Executive Leadership</span>
            <h2 className="section-title">
              Led From <span className="gradient-text">Dubai Global Hub</span>
            </h2>
          </header>

          <div className="leader-preview-grid">
            <article className="leader-preview-card reveal">
              <div className="leader-preview-photo">
                <img src="/assets/leaders/ceo-sheikh-maktoum.jpg" alt="Sheikh Maktoum bin Hasher Al Maktoum" />
              </div>
              <div className="leader-preview-meta">
                <span>Founder &amp; CEO</span>
                <h3>Sheikh Maktoum bin Hasher Al Maktoum</h3>
                <p>Global expansion, corporate governance, and Web3 ecosystem strategy.</p>
              </div>
            </article>

            <article className="leader-preview-card reveal">
              <div className="leader-preview-photo">
                <img src="/assets/leaders/cofounder-ibti-hell.jpg" alt="Mrs. Ibti Hell" />
              </div>
              <div className="leader-preview-meta">
                <span>Co-Founder</span>
                <h3>Mrs. Ibti Hell</h3>
                <p>Operational execution, compliance architecture, and community scaling.</p>
              </div>
            </article>

            <article className="leader-preview-card reveal">
              <div className="leader-preview-photo">
                <img src="/assets/leaders/marketing-rii-hab.jpg" alt="Mrs. Rii Hab" />
              </div>
              <div className="leader-preview-meta">
                <span>Marketing Manager</span>
                <h3>Mrs. Rii Hab</h3>
                <p>International brand positioning, partner outreach, and digital campaigns.</p>
              </div>
            </article>
          </div>

          <div style={{ marginTop: "1.75rem" }}>
            <Link href="/about" className="btn-secondary">
              Meet Our Leadership &rarr;
            </Link>
          </div>
        </div>
      </section>

      {/* 5. GAMING & CASINO PREVIEW */}
      <section className="section-block video-bg-wrapper" style={{ borderBottom: "none" }}>
        <video
          className="video-bg-media"
          style={{ opacity: 0.42 }}
          data-smart-video
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/assets/posters/pin15.jpg"
        >
          <source src="/assets/videos/pinterest/pin15.mp4" type="video/mp4" />
        </video>
        <div className="video-bg-overlay" aria-hidden="true" />
        <div className="container" style={{ position: "relative", zIndex: 2 }}>
          <div className="casino-preview-grid">
            <div className="reveal">
              <span className="section-kicker">Third-Party Casino API</span>
              <h2 className="section-title">
                Luxury <span className="gradient-text">Gaming &amp; Casino</span>
              </h2>
              <p className="section-desc">
                Integrated third-party live casino and gaming modules linked seamlessly with your
                RIXOS USDT account balance.
              </p>
              <div className="hero-cta-row" style={{ marginTop: "1.5rem" }}>
                <Link href="/ecosystem#casino" className="btn-primary">
                  Explore Gaming &rarr;
                </Link>
                <Link href="/register" className="btn-secondary">
                  Register Now
                </Link>
              </div>
            </div>
            <div className="casino-video-frame reveal">
              <video data-smart-video autoPlay muted loop playsInline preload="metadata" poster="/assets/posters/pin15.jpg">
                <source src="/assets/videos/pinterest/pin15.mp4" type="video/mp4" />
              </video>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
