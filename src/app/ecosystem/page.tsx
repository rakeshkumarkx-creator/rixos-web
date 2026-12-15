import React from "react";
import Link from "next/link";

export default function EcosystemPage() {
  const modules = [
    {
      id: "ai",
      tag: "01 • AI Technology",
      title: "AI Studio & Smart Automation",
      desc: "Generative AI content, creative automation, and intelligent analytics tools built for global RIXOS teams.",
      video: "/assets/videos/pinterest/pin1.mp4",
      poster: "/assets/posters/pin1.jpg",
    },
    {
      id: "blockchain",
      tag: "02 • Blockchain Infrastructure",
      title: "Blockchain Network & Settlement",
      desc: "Transparent Web3 architecture powered by BNB Smart Chain (BEP-20) automated settlement rails.",
      video: "/assets/videos/blockchain-globe.mp4",
      poster: "/assets/posters/blockchain-globe.jpg",
    },
    {
      id: "crypto",
      tag: "03 • Crypto & Digital Assets",
      title: "BEP-20 USDT Wallet Engine",
      desc: "Automated 24/7 USDT deposits and withdrawals with immutable ledger accounting and instant balance updates.",
      video: "/assets/videos/pinterest/pin3.mp4",
      poster: "/assets/posters/pin3.jpg",
    },
    {
      id: "nft",
      tag: "04 • NFT Marketplace",
      title: "Digital Collectibles & Assets",
      desc: "Curated NFT collections, creator drops, and metaverse-ready digital ownership modules.",
      video: "/assets/videos/pinterest/pin8.mp4",
      poster: "/assets/posters/pin8.jpg",
    },
    {
      id: "metaverse",
      tag: "05 • Metaverse World",
      title: "Immersive 3D Virtual Spaces",
      desc: "Next-generation virtual hubs, interactive digital events, and Web3 commerce environments.",
      video: "/assets/videos/pinterest/pin6.mp4",
      poster: "/assets/posters/pin6.jpg",
    },
    {
      id: "casino",
      tag: "06 • Gaming & Casino",
      title: "Third-Party Casino API Lobby",
      desc: "Live casino and gaming entertainment integrated via third-party APIs directly connected to your RIXOS USDT wallet.",
      video: "/assets/videos/pinterest/pin15.mp4",
      poster: "/assets/posters/pin15.jpg",
    },
  ];

  return (
    <main>
      <section className="page-hero">
        <div className="container">
          <span className="section-kicker">Complete Digital Ecosystem</span>
          <h1 className="section-title">
            Six Pillars of <span className="gradient-text">RIXOS Web3</span>
          </h1>
          <p className="section-desc">
            Explore every digital vertical inside RIXOS Global Digital Ecosystem — from AI and
            Blockchain to Metaverse and Casino API gaming.
          </p>
        </div>
      </section>

      <section className="section-block" style={{ borderBottom: "none" }}>
        <div className="container">
          <div className="video-grid">
            {modules.map((m) => (
              <article id={m.id} key={m.id} className="video-card reveal">
                <div className="video-card-media">
                  <video data-smart-video autoPlay muted loop playsInline preload="metadata" poster={m.poster}>
                    <source src={m.video} type="video/mp4" />
                  </video>
                </div>
                <div className="video-card-body">
                  <span className="video-card-tag">{m.tag}</span>
                  <h3>{m.title}</h3>
                  <p>{m.desc}</p>
                </div>
              </article>
            ))}
          </div>

          <div style={{ marginTop: "2.5rem", display: "flex", gap: "1rem", flexWrap: "wrap" }}>
            <Link href="/register" className="btn-primary">
              Join RIXOS Ecosystem &rarr;
            </Link>
            <Link href="/business-plan" className="btn-secondary">
              View Business Plan
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
