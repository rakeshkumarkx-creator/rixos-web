import React from "react";
import Link from "next/link";
import TradingViewWidget from "@/components/TradingViewWidget";

export default function HomePage() {
  return (
    <main>
      {/* 1. HERO SECTION (Warp Video Backdrop + Edge-less Futuristic AI Robot) */}
      <section className="hero-cinematic video-bg-wrapper">
        <video
          className="video-bg-media"
          style={{ opacity: 0.68 }}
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
        <div className="hero-neon-arc" aria-hidden="true" />
        <div className="hero-ghost-text" aria-hidden="true">
          RIXOS
        </div>

        <div
          className="container hero-editorial-grid reveal is-visible"
          style={{ position: "relative", zIndex: 2 }}
        >
          <div className="hero-content">
            <div className="hero-brand-lockup">
              <img src="/assets/rixos-logo.jpg" alt="RIXOS Crowned Lion Logo" />
              <span>RIXOS GLOBAL DIGITAL ECOSYSTEM</span>
            </div>

            <h1 className="hero-headline">
              <span className="hero-word">WELCOME TO</span>
              <span className="hero-word">THE FUTURE OF</span>
              <span className="hero-word gradient-text">DIGITAL</span>
              <span className="hero-word gradient-text">ECOSYSTEM</span>
            </h1>

            <p className="hero-tagline">
              One Connected World. Multiple Digital Experiences.
            </p>

            <div className="hero-actions">
              <Link href="/ecosystem" className="btn btn-crimson">
                Explore Ecosystem &rarr;
              </Link>
              <Link href="/business-plan" className="btn btn-web3">
                Join RIXOS
              </Link>
            </div>

            <div
              className="hero-quick-access"
              style={{
                marginTop: "1.5rem",
                display: "flex",
                gap: "0.85rem",
                justifyContent: "center",
                flexWrap: "wrap",
              }}
            >
              <Link href="/login" className="btn btn-outline">
                Login
              </Link>
              <Link href="/member" className="btn btn-outline">
                Member Panel
              </Link>
              <Link href="/admin" className="btn btn-outline">
                Admin Panel
              </Link>
            </div>
          </div>

          <div className="hero-robot-float">
            <img
              src="/assets/hero-ai-robot.png"
              alt="Futuristic RIXOS Purple AI Robot"
            />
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

      {/* 2. FEATURED ECOSYSTEM (6 Pillars) */}
      <section className="section-block">
        <div className="container">
          <header className="section-header reveal" style={{ marginBottom: "1.5rem" }}>
            <span className="section-kicker">Featured Ecosystem</span>
            <h2 className="section-title">
              Six Core Pillars of <span className="gradient-text">RIXOS</span>
            </h2>
          </header>

          <div className="bento-eco-grid">
            <article className="bento-card reveal">
              <div className="bento-media">
                <img src="/assets/posters/pin1.jpg" alt="AI Technology Visual" className="video-poster-layer" />
                <video data-smart-video muted loop playsInline preload="none" poster="/assets/posters/pin1.jpg">
                  <source src="/assets/videos/pinterest/pin1.mp4" type="video/mp4" />
                </video>
              </div>
              <div className="bento-body">
                <span className="eco-pill">01 &bull; AI Technology</span>
                <h3>AI Studio</h3>
                <p>AI content, design, and smart tools for global teams.</p>
              </div>
            </article>

            <article className="bento-card reveal">
              <div className="bento-media">
                <img src="/assets/posters/blockchain-globe.jpg" alt="Blockchain Network Visual" className="video-poster-layer" />
                <video data-smart-video muted loop playsInline preload="none" poster="/assets/posters/blockchain-globe.jpg">
                  <source src="/assets/videos/blockchain-globe.mp4" type="video/mp4" />
                </video>
              </div>
              <div className="bento-body">
                <span className="eco-pill">02 &bull; Blockchain</span>
                <h3>Blockchain Network</h3>
                <p>Transparent Web3 architecture and automated settlement rails.</p>
              </div>
            </article>

            <article className="bento-card reveal">
              <div className="bento-media">
                <img src="/assets/posters/pin3.jpg" alt="Crypto & Digital Assets Visual" className="video-poster-layer" />
                <video data-smart-video muted loop playsInline preload="none" poster="/assets/posters/pin3.jpg">
                  <source src="/assets/videos/pinterest/pin3.mp4" type="video/mp4" />
                </video>
              </div>
              <div className="bento-body">
                <span className="eco-pill">03 &bull; Crypto</span>
                <h3>Crypto &amp; Digital Assets</h3>
                <p>Digital asset utility &amp; automated BEP-20 USDT settlement.</p>
              </div>
            </article>

            <article className="bento-card reveal">
              <div className="bento-media">
                <img src="/assets/posters/pin8.jpg" alt="NFT Visual" className="video-poster-layer" />
                <video data-smart-video muted loop playsInline preload="none" poster="/assets/posters/pin8.jpg">
                  <source src="/assets/videos/pinterest/pin8.mp4" type="video/mp4" />
                </video>
              </div>
              <div className="bento-body">
                <span className="eco-pill">04 &bull; NFT</span>
                <h3>NFT Marketplace</h3>
                <p>Unique digital collectibles and metaverse assets.</p>
              </div>
            </article>

            <article className="bento-card reveal">
              <div className="bento-media">
                <img src="/assets/posters/pin6.jpg" alt="Metaverse Visual" className="video-poster-layer" />
                <video data-smart-video muted loop playsInline preload="none" poster="/assets/posters/pin6.jpg">
                  <source src="/assets/videos/pinterest/pin6.mp4" type="video/mp4" />
                </video>
              </div>
              <div className="bento-body">
                <span className="eco-pill">05 &bull; Metaverse</span>
                <h3>Metaverse World</h3>
                <p>Immersive 3D virtual spaces for gaming and commerce.</p>
              </div>
            </article>

            <article className="bento-card reveal">
              <div className="bento-media">
                <img src="/assets/posters/pin15.jpg" alt="Gaming and Casino Visual" className="video-poster-layer" />
                <video data-smart-video muted loop playsInline preload="none" poster="/assets/posters/pin15.jpg">
                  <source src="/assets/videos/pinterest/pin15.mp4" type="video/mp4" />
                </video>
              </div>
              <div className="bento-body">
                <span className="eco-pill">06 &bull; Gaming</span>
                <h3>Casino &amp; Gaming</h3>
                <p>Third-party casino API entertainment with platform balance.</p>
              </div>
            </article>
          </div>

          <div>
            <Link href="/ecosystem" className="btn btn-web3">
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
          <div className="fintech-card reveal">
            <div>
              <span className="section-kicker">Business Opportunity</span>
              <h2 className="section-title">
                Global <span className="gradient-text">Business Model</span>
              </h2>
              <p className="section-desc" style={{ marginBottom: "1.5rem" }}>
                RIXOS offers a structured digital business framework with membership access,
                multi-tier packages, leadership achievement ranks, and automated BEP-20 USDT
                settlements.
              </p>
              <Link href="/business-plan" className="btn btn-crimson">
                Explore Business Plan &rarr;
              </Link>
            </div>
            <div className="fintech-stats-grid">
              <div className="fintech-stat">
                <strong>5 Tiers</strong>
                <span>Global Packages</span>
              </div>
              <div className="fintech-stat">
                <strong>21 Levels</strong>
                <span>Generation Network</span>
              </div>
              <div className="fintech-stat">
                <strong>15 Ranks</strong>
                <span>Leadership System</span>
              </div>
              <div className="fintech-stat">
                <strong>BEP-20</strong>
                <span>Automated USDT</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. LEADERSHIP PREVIEW */}
      <section className="section-block">
        <div className="container">
          <header className="section-header reveal" style={{ marginBottom: "1.5rem" }}>
            <span className="section-kicker">Leadership</span>
            <h2 className="section-title">
              Executive <span className="gradient-text">Leadership</span>
            </h2>
          </header>

          <div className="leadership-preview-grid reveal">
            <article className="leader-preview-card">
              <div className="leader-preview-photo">
                <img
                  src="/assets/leaders/sheikh-maktoum.jpg"
                  alt="Sheikh Maktoum bin Hasher Al Maktoum"
                  loading="lazy"
                />
              </div>
              <div>
                <span className="eco-pill">Founder and CEO</span>
                <h3 style={{ margin: "0.35rem 0 0.5rem", fontSize: "1.25rem" }}>
                  Sheikh Maktoum bin Hasher Al Maktoum
                </h3>
                <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
                  16 years at Emirates Bank introducing digital banking technologies; committed to
                  innovation, security, transparency, and investor trust.
                </p>
              </div>
            </article>

            <article className="leader-preview-card">
              <div className="leader-preview-photo">
                <img
                  src="/assets/leaders/mrs-ibti-hell.jpg"
                  alt="Mrs. Ibti Hell"
                  loading="lazy"
                />
              </div>
              <div>
                <span className="eco-pill">Co-Founder</span>
                <h3 style={{ margin: "0.35rem 0 0.5rem", fontSize: "1.25rem" }}>
                  Mrs. Ibti Hell
                </h3>
                <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
                  Leads strategic vision, brand development, marketing team leadership, and global
                  business promotion across international markets.
                </p>
              </div>
            </article>
          </div>

          <div style={{ marginTop: "1.75rem" }}>
            <Link href="/about#leadership" className="btn btn-outline">
              Meet Full Leadership Team &rarr;
            </Link>
          </div>
        </div>
      </section>

      {/* 5. CASINO PREVIEW */}
      <section className="section-block" style={{ borderBottom: "none" }}>
        <div className="container">
          <div className="casino-preview-card reveal">
            <div>
              <span className="section-kicker">Entertainment Vertical</span>
              <h2 className="section-title">
                RIXOS <span className="gradient-text">Casino Experience</span>
              </h2>
              <p className="section-desc" style={{ marginBottom: "1.5rem" }}>
                A dedicated digital entertainment vertical integrated via third-party casino API
                providers—allowing members to use their platform balance for interactive gaming.
              </p>
              <Link href="/ecosystem#casino" className="btn btn-crimson">
                Explore Casino Showcase &rarr;
              </Link>
            </div>
            <div
              className="eco-media-box"
              style={{ borderRadius: "16px", border: "1px solid rgba(255,36,61,0.35)" }}
            >
              <img
                src="/assets/posters/pin15.jpg"
                alt="RIXOS Casino Roulette"
                className="video-poster-layer"
              />
              <video
                data-smart-video
                muted
                loop
                playsInline
                preload="none"
                poster="/assets/posters/pin15.jpg"
              >
                <source src="/assets/videos/pinterest/pin15.mp4" type="video/mp4" />
              </video>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
