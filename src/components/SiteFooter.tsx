import React from "react";
import Link from "next/link";

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid" style={{ display: "block" }}>
          <div className="footer-col" style={{ textAlign: "center" }}>
            <Link
              href="/"
              className="brand-mark"
              style={{ marginBottom: "0.85rem", justifyContent: "center" }}
            >
              <img
                src="/assets/rixos-logo-official.png"
                alt="RIXOS Logo"
                className="brand-logo-img"
              />
              <span className="brand-text-wrap">
                <span className="brand-title">RIXOS</span>
                <span className="brand-sub">Global Digital Ecosystem</span>
              </span>
            </Link>
            <p style={{ margin: "0 auto", maxWidth: "420px" }}>
              One Connected World. Multiple Digital Experiences. Automated BNB Smart Chain
              (BEP-20) USDT settlement &amp; Web3 ecosystem showcase.
            </p>
          </div>
        </div>

        <div className="footer-bottom">
          <span>&copy; 2026 RIXOS GLOBAL DIGITAL ECOSYSTEM. All rights reserved.</span>
          <span>
            Developed by <strong style={{ color: "#38bdf8" }}>Codevanta Technology</strong> &bull;{" "}
            <a href="tel:+919113798955" style={{ color: "#38bdf8", fontWeight: 600 }}>
              9113798955
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}
