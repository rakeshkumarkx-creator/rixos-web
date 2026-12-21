import React from "react";
import Link from "next/link";

export default function EcosystemPage() {
  const videoModules = [
    {
      id: "ai",
      pill: "01 • AI Technology",
      title: "AI Studio & Smart Tools",
      desc: "AI content generation, automated creative design, and smart productivity tools for global RIXOS members.",
      video: "/assets/videos/pinterest/pin1.mp4",
      poster: "/assets/posters/pin1.jpg",
    },
    {
      id: "blockchain",
      pill: "02 • Blockchain Infrastructure",
      title: "Blockchain Network",
      desc: "Transparent Web3 architecture powered by BNB Smart Chain (BEP-20) automated settlement rails.",
      video: "/assets/videos/blockchain-globe.mp4",
      poster: "/assets/posters/blockchain-globe.jpg",
    },
    {
      id: "crypto",
      pill: "03 • Crypto & Digital Assets",
      title: "Crypto & Digital Assets",
      desc: "Digital asset utility & automated BEP-20 USDT settlement with immutable ledger accounting.",
      video: "/assets/videos/crypto-assets.mp4",
      poster: "/assets/posters/crypto-assets.jpg",
    },
    {
      id: "nft",
      pill: "04 • NFT Marketplace",
      title: "NFT Collectibles & Drops",
      desc: "Unique digital collectibles, creator drops, and metaverse-ready ownership assets.",
      video: "/assets/videos/pinterest/pin8.mp4",
      poster: "/assets/posters/pin8.jpg",
    },
    {
      id: "metaverse",
      pill: "05 • Metaverse World",
      title: "Immersive 3D Metaverse",
      desc: "Next-generation virtual spaces for Web3 events, digital commerce, and interactive experiences.",
      video: "/assets/videos/pinterest/pin6.mp4",
      poster: "/assets/posters/pin6.jpg",
    },
    {
      id: "casino",
      pill: "06 • Gaming & Casino",
      title: "Third-Party Casino API",
      desc: "Live casino and gaming entertainment integrated via third-party APIs connected to your RIXOS USDT balance.",
      video: "/assets/videos/pinterest/pin15.mp4",
      poster: "/assets/posters/pin15.jpg",
    },
  ];

  const platformModules = [
    {
      id: "usdt-wallet",
      pill: "07 • BEP-20 USDT Wallet",
      title: "Automated Deposit & Withdrawal",
      desc: "24/7 BNB Smart Chain (BEP-20) USDT deposits (min 100 USDT) and withdrawals (min 10 USDT, 10% fee).",
    },
    {
      id: "investment",
      pill: "08 • Package Engine",
      title: "Global Business Packages",
      desc: "Participate from $100 Starter to $5,000 Diamond with 0.4%–0.7% daily ROI and 300%/500% return caps.",
    },
    {
      id: "networking",
      pill: "09 • MLM Architecture",
      title: "21-Level Generation Network",
      desc: "5% Direct Referral, 50% Subscription L1 Bonus, 24h Excellence Award, and 21-level generation payouts.",
    },
    {
      id: "rank-rewards",
      pill: "10 • Leadership Ranks",
      title: "15 Achievement Tiers",
      desc: "Progress from Crypto Initiate ($10 reward) to Omniverse Legend ($2,000,000 reward) with 40:60 ratio.",
    },
    {
      id: "support",
      pill: "11 • Dubai Global Hub",
      title: "24/7 Member & Admin Control",
      desc: "Dedicated Member Dashboard, Admin Command Center, and Dubai executive governance.",
    },
  ];

  return (
    <main>
      <section className="hero-cinematic video-bg-wrapper" style={{ minHeight: "64vh" }}>
        <video
          className="video-bg-media"
          data-smart-video
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/assets/posters/ecosystem-orbit.jpg"
        >
          <source src="/assets/videos/ecosystem-orbit.mp4" type="video/mp4" />
        </video>
        <div className="video-bg-overlay" aria-hidden="true" />
        <div className="container hero-content reveal is-visible" style={{ position: "relative", zIndex: 2 }}>
          <span className="section-kicker">Complete Ecosystem</span>
          <h1 className="hero-headline">
            RIXOS <span className="gradient-text">11-Module</span> Digital Universe
          </h1>
          <p className="hero-tagline">
            One unified Web3 architecture connecting AI, Blockchain, Crypto, NFTs, Metaverse,
            Casino Gaming, and automated BEP-20 USDT settlement.
          </p>
        </div>
      </section>

      <section className="section-block">
        <div className="container">
          <header className="section-header reveal">
            <span className="section-kicker">Architecture Blueprint</span>
            <h2 className="section-title">
              Unified <span className="gradient-text">RIXOS Ecosystem</span> Map
            </h2>
          </header>
          <div className="eco-video-card reveal" style={{ overflow: "hidden" }}>
            <img
              src="/assets/rixos-ecosystem-infographic.jpg"
              alt="RIXOS Global Digital Ecosystem Infographic"
              style={{ width: "100%", display: "block" }}
              loading="lazy"
            />
          </div>
        </div>
      </section>

      <section className="section-block" style={{ borderBottom: "none" }}>
        <div className="container">
          <header className="section-header reveal">
            <span className="section-kicker">Ecosystem Verticals</span>
            <h2 className="section-title">
              All <span className="gradient-text">11 Core</span> Modules
            </h2>
          </header>

          <div className="featured-grid">
            {videoModules.map((m) => (
              <article id={m.id} key={m.id} className="eco-video-card reveal">
                <div className="eco-media-box">
                  <img src={m.poster} alt={m.title} className="video-poster-layer" />
                  <video data-smart-video muted loop playsInline preload="none" poster={m.poster}>
                    <source src={m.video} type="video/mp4" />
                  </video>
                </div>
                <div className="eco-card-body">
                  <span className="eco-pill">{m.pill}</span>
                  <h3>{m.title}</h3>
                  <p>{m.desc}</p>
                </div>
              </article>
            ))}

            {platformModules.map((m) => (
              <article id={m.id} key={m.id} className="eco-video-card reveal">
                <div className="eco-card-body">
                  <span className="eco-pill">{m.pill}</span>
                  <h3>{m.title}</h3>
                  <p>{m.desc}</p>
                </div>
              </article>
            ))}
          </div>

          <div style={{ marginTop: "2.25rem", display: "flex", gap: "1rem", flexWrap: "wrap" }}>
            <a href="/portal/register" data-auth-open="register" className="btn btn-crimson">
              Join RIXOS Ecosystem &rarr;
            </a>
            <Link href="/business-plan" className="btn btn-web3">
              View Business Plan
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
