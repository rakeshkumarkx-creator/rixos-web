import React from "react";

export default function AboutPage() {
  const leaders = [
    {
      role: "Founder & CEO",
      name: "Sheikh Maktoum bin Hasher Al Maktoum",
      img: "/assets/leaders/ceo-sheikh-maktoum.jpg",
      bio: "Leading RIXOS Global Digital Ecosystem from Dubai with a vision to unify Web3 infrastructure, AI tools, and automated digital asset settlement.",
      exp: "15+ Years in International Finance & Digital Ventures",
      resp: "Global Expansion, Corporate Governance, Strategic Partnerships",
    },
    {
      role: "Co-Founder",
      name: "Mrs. Ibti Hell",
      img: "/assets/leaders/cofounder-ibti-hell.jpg",
      bio: "Architecting operational excellence, partner compliance, and scalable community ecosystems across international markets.",
      exp: "12+ Years in Operations & Fintech Architecture",
      resp: "Operational Execution, Compliance & Community Scaling",
    },
    {
      role: "Marketing Manager",
      name: "Mrs. Rii Hab",
      img: "/assets/leaders/marketing-rii-hab.jpg",
      bio: "Driving RIXOS global brand positioning, digital campaigns, and strategic partner outreach across key regions.",
      exp: "10+ Years in Global Brand & Growth Marketing",
      resp: "Brand Strategy, Global Outreach & Digital Campaigns",
    },
  ];

  return (
    <main>
      <section className="page-hero">
        <div className="container">
          <span className="section-kicker">Dubai Global Hub &bull; 25.2048&deg; N, 55.2708&deg; E</span>
          <h1 className="section-title">
            About <span className="gradient-text">RIXOS Leadership</span>
          </h1>
          <p className="section-desc">
            Headquartered in Dubai, UAE, RIXOS connects global members through transparent Web3
            architecture and executive leadership.
          </p>
        </div>
      </section>

      <section className="leadership-section">
        <div className="container">
          {leaders.map((leader, idx) => (
            <article
              key={leader.name}
              className={`editorial-leader-card reveal${idx % 2 === 1 ? " reverse" : ""}`}
            >
              <div className="editorial-portrait-col">
                <img src={leader.img} alt="" className="editorial-portrait-ghost" aria-hidden="true" />
                <img src={leader.img} alt={leader.name} className="editorial-portrait-main" />
              </div>
              <div className="editorial-info-col">
                <span className="leader-designation">{leader.role}</span>
                <h2 className="leader-name">{leader.name}</h2>
                <p className="leader-bio">{leader.bio}</p>
                <div className="leader-meta-grid">
                  <div className="leader-meta-item">
                    <strong>Experience</strong>
                    <span>{leader.exp}</span>
                  </div>
                  <div className="leader-meta-item">
                    <strong>Responsibilities</strong>
                    <span>{leader.resp}</span>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
