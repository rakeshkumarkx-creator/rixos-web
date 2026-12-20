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
                src="/assets/rixos-logo.jpg"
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

        <nav
          aria-label="Account links"
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: "0.75rem 1.5rem",
            margin: "1.5rem 0 1rem",
            fontSize: "0.9rem",
          }}
        >
          <Link href="https://rixos-portal.vercel.app/portal/login" style={{ color: "#e2e8f0", fontWeight: 600 }}>
            Member Login
          </Link>
          <Link href="https://rixos-portal.vercel.app/portal/register" style={{ color: "#e2e8f0", fontWeight: 600 }}>
            Register
          </Link>
          <Link href="https://rixos-portal.vercel.app/portal/login" style={{ color: "#fbbf24", fontWeight: 600 }}>
            Admin Login
          </Link>
        </nav>
        <p style={{ textAlign: "center", fontSize: "0.78rem", opacity: 0.7, marginBottom: "1rem" }}>
          Admins sign in with the same secure login — your role opens the Admin Panel automatically.
        </p>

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
