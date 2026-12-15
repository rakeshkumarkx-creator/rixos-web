"use client";

import React, { useState } from "react";

export default function ContactPage() {
  const [sent, setSent] = useState(false);

  return (
    <main>
      <section className="page-hero">
        <div className="container">
          <span className="section-kicker">24/7 Global Support</span>
          <h1 className="section-title">
            Contact <span className="gradient-text">RIXOS Dubai Hub</span>
          </h1>
          <p className="section-desc">
            Dubai, UAE &bull; 25.2048&deg; N, 55.2708&deg; E &bull; support@rixos.live
          </p>
        </div>
      </section>

      <section className="section-block" style={{ borderBottom: "none" }}>
        <div className="container" style={{ maxWidth: "700px" }}>
          <form
            className="glass-card"
            onSubmit={(e) => {
              e.preventDefault();
              setSent(true);
            }}
          >
            <h2 style={{ marginBottom: "1rem" }}>Send a Message</h2>
            <div style={{ display: "grid", gap: "0.9rem" }}>
              <input
                type="text"
                placeholder="Your Full Name"
                required
                style={{
                  padding: "0.85rem 1rem",
                  borderRadius: "12px",
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.2)",
                  color: "var(--text-main)",
                }}
              />
              <input
                type="email"
                placeholder="Your Email"
                required
                style={{
                  padding: "0.85rem 1rem",
                  borderRadius: "12px",
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.2)",
                  color: "var(--text-main)",
                }}
              />
              <textarea
                rows={4}
                placeholder="How can our Dubai team help you?"
                required
                style={{
                  padding: "0.85rem 1rem",
                  borderRadius: "12px",
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.2)",
                  color: "var(--text-main)",
                }}
              />
              <button type="submit" className="btn-primary" style={{ justifyContent: "center" }}>
                Submit Inquiry
              </button>
              {sent && (
                <p style={{ color: "#38bdf8", textAlign: "center" }}>
                  Thank you! Your message has been logged for the RIXOS Support Team.
                </p>
              )}
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}
