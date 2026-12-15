import React from "react";

export default function AboutPage() {
  return (
    <main>
      <section className="section-block">
        <div className="container">
          <header className="section-header reveal is-visible">
            <span className="section-kicker">Dubai Global Hub &bull; 25.2048&deg; N, 55.2708&deg; E</span>
            <h1 className="section-title">
              Dubai-Based <span className="gradient-text">Global Digital Ecosystem</span>
            </h1>
            <p className="section-desc">
              Headquartered in Dubai, UAE, RIXOS unifies AI, Blockchain, Crypto, NFTs, Metaverse,
              and Gaming into one connected digital economy.
            </p>
          </header>

          <div className="leadership-preview-grid reveal">
            <article className="leader-preview-card" style={{ gridTemplateColumns: "1fr" }}>
              <div>
                <span className="eco-pill">Our Mission</span>
                <h2 style={{ margin: "0.4rem 0 0.6rem", fontSize: "1.35rem" }}>
                  Empowering Global Digital Participation
                </h2>
                <p style={{ margin: 0, color: "var(--text-muted)" }}>
                  Delivering transparent Web3 infrastructure, automated BEP-20 USDT settlements, and
                  scalable digital business opportunities for worldwide members.
                </p>
              </div>
            </article>
            <article className="leader-preview-card" style={{ gridTemplateColumns: "1fr" }}>
              <div>
                <span className="eco-pill">Our Vision</span>
                <h2 style={{ margin: "0.4rem 0 0.6rem", fontSize: "1.35rem" }}>
                  One Connected Web3 Future
                </h2>
                <p style={{ margin: 0, color: "var(--text-muted)" }}>
                  Bridging institutional fintech discipline from the UAE with next-generation
                  decentralized commerce, AI studios, and interactive metaverse entertainment.
                </p>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section
        id="leadership"
        className="rixos-leadership-section"
        aria-labelledby="leadership-heading"
      >
        <div className="rixos-leadership-container">
          <header className="rixos-leadership-header reveal">
            <span className="section-kicker">Executive Leadership</span>
            <h2 id="leadership-heading" className="rixos-section-title">
              Leadership Behind <span className="gradient-text">RIXOS</span>
            </h2>
          </header>

          <article className="leader-card leader-card--reversed reveal">
            <div className="leader-portrait-stage">
              <img
                src="/assets/leaders/sheikh-maktoum.jpg"
                alt=""
                aria-hidden="true"
                className="leader-portrait-ghost"
              />
              <img
                src="/assets/leaders/sheikh-maktoum.jpg"
                alt="Sheikh Maktoum bin Hasher Al Maktoum"
                className="leader-portrait-main"
              />
              <div className="leader-portrait-vignette" aria-hidden="true" />
            </div>
            <div className="leader-content">
              <div className="leader-meta-top">
                <span className="leader-eyebrow">Founder &amp; Executive Vision</span>
                <h3 className="leader-headline">
                  Driving Innovation, Building a Prosperous Future for the UAE and Beyond.
                </h3>
              </div>
              <div className="leader-identity">
                <h4 className="leader-name">Sheikh Maktoum bin Hasher Al Maktoum</h4>
                <span className="leader-designation">Founder and CEO</span>
              </div>
              <p className="leader-description">
                Leading RIXOS Global Digital Ecosystem from Dubai with deep banking and institutional
                expertise—committed to security, transparency, and long-term investor trust.
              </p>
              <div className="leader-experience">
                <span className="leader-block-label">Experience</span>
                <p>16 years at Emirates Bank introducing digital banking technologies across the UAE.</p>
              </div>
              <div className="leader-responsibilities-wrap">
                <span className="leader-block-label">Key Responsibilities</span>
                <ul className="leader-responsibilities">
                  <li>Global Ecosystem Expansion &amp; Corporate Governance</li>
                  <li>Institutional Partnerships &amp; Strategic Investments</li>
                  <li>Security, Transparency &amp; Executive Oversight</li>
                </ul>
              </div>
            </div>
          </article>

          <article className="leader-card reveal">
            <div className="leader-portrait-stage">
              <img
                src="/assets/leaders/mrs-ibti-hell.jpg"
                alt=""
                aria-hidden="true"
                className="leader-portrait-ghost"
              />
              <img
                src="/assets/leaders/mrs-ibti-hell.jpg"
                alt="Mrs. Ibti Hell"
                className="leader-portrait-main"
              />
              <div className="leader-portrait-vignette" aria-hidden="true" />
            </div>
            <div className="leader-content">
              <div className="leader-meta-top">
                <span className="leader-eyebrow">Co-Founder Profile</span>
                <h3 className="leader-headline">
                  Scaling Operations, Brand Authority, and Global Partner Networks.
                </h3>
              </div>
              <div className="leader-identity">
                <h4 className="leader-name">Mrs. Ibti Hell</h4>
                <span className="leader-designation">Co-Founder</span>
              </div>
              <p className="leader-description">
                Leads strategic vision, brand development, marketing team leadership, and global
                business promotion across international Web3 markets.
              </p>
              <div className="leader-experience">
                <span className="leader-block-label">Experience</span>
                <p>12+ years in international operations, brand leadership, and fintech scaling.</p>
              </div>
              <div className="leader-responsibilities-wrap">
                <span className="leader-block-label">Key Responsibilities</span>
                <ul className="leader-responsibilities">
                  <li>Strategic Brand &amp; Global Marketing Leadership</li>
                  <li>International Community &amp; Partner Growth</li>
                  <li>Operational Execution &amp; Compliance Architecture</li>
                </ul>
              </div>
            </div>
          </article>
        </div>
      </section>
    </main>
  );
}
