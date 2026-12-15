"use client";

import React, { useState } from "react";

export default function ContactPage() {
  const [sent, setSent] = useState(false);

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "0.85rem 1rem",
    borderRadius: "12px",
    background: "rgba(255,255,255,0.06)",
    border: "1px solid rgba(255,255,255,0.2)",
    color: "var(--text-main)",
    fontFamily: "inherit",
  };

  return (
    <main>
      <section className="section-block" style={{ borderBottom: "none" }}>
        <div className="container">
          <header className="section-header reveal is-visible">
            <span className="section-kicker">24/7 Global Support</span>
            <h1 className="section-title">
              Contact <span className="gradient-text">RIXOS</span>
            </h1>
            <p className="section-desc">
              Dubai Global Hub &bull; 25.2048&deg; N, 55.2708&deg; E &bull; support@rixos.live
            </p>
          </header>

          <div className="contact-grid reveal is-visible">
            <form
              className="contact-card"
              onSubmit={(e) => {
                e.preventDefault();
                setSent(true);
              }}
            >
              <h2 style={{ margin: "0 0 1.25rem", fontSize: "1.35rem" }}>Send an Inquiry</h2>
              <div style={{ display: "grid", gap: "0.9rem" }}>
                <input type="text" placeholder="Your Full Name" required style={inputStyle} />
                <input type="email" placeholder="Your Email Address" required style={inputStyle} />
                <textarea rows={4} placeholder="How can our Dubai team assist you?" required style={inputStyle} />
                <button type="submit" className="btn btn-crimson">
                  Submit Inquiry &rarr;
                </button>
                {sent && (
                  <p style={{ color: "#38bdf8", margin: 0 }}>
                    Thank you! Your inquiry has been received by the RIXOS Support Team.
                  </p>
                )}
              </div>
            </form>

            <aside className="contact-card" id="social">
              <span className="eco-pill">Headquarters</span>
              <h2 style={{ margin: "0.4rem 0 1rem", fontSize: "1.35rem" }}>
                RIXOS Global Digital Ecosystem
              </h2>
              <p style={{ color: "var(--text-muted)", marginBottom: "1rem" }}>
                Dubai, United Arab Emirates (25.2048&deg; N, 55.2708&deg; E)
              </p>
              <p style={{ color: "var(--text-muted)", marginBottom: "0.5rem" }}>
                <strong>Support Email:</strong> support@rixos.live
              </p>
              <p style={{ color: "var(--text-muted)", marginBottom: "0.5rem" }}>
                <strong>Development &amp; Technical Desk:</strong> Codevanta Technology (+91 9113798955)
              </p>
              <p style={{ color: "var(--text-muted)", margin: 0 }}>
                <strong>Settlement Network:</strong> BNB Smart Chain (BEP-20 USDT Only)
              </p>
            </aside>
          </div>
        </div>
      </section>
    </main>
  );
}
