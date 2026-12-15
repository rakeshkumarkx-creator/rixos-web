import React from "react";
import Link from "next/link";

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-col">
            <Link href="/" className="brand-mark" style={{ marginBottom: "0.85rem" }}>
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
            <p style={{ margin: 0, maxWidth: "320px" }}>
              One Connected World. Multiple Digital Experiences. Automated BNB Smart Chain
              (BEP-20) USDT settlement &amp; Web3 ecosystem showcase.
            </p>
          </div>

          <div className="footer-col">
            <h4>Navigation</h4>
            <ul className="footer-links">
              <li><Link href="/">Home</Link></li>
              <li><Link href="/ecosystem">Ecosystem</Link></li>
              <li><Link href="/business-plan">Business Plan</Link></li>
              <li><Link href="/about">About Us</Link></li>
              <li><Link href="/contact">Contact</Link></li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Ecosystem</h4>
            <ul className="footer-links">
              <li><Link href="/ecosystem#ai">AI Technology</Link></li>
              <li><Link href="/ecosystem#blockchain">Blockchain &amp; Crypto</Link></li>
              <li><Link href="/ecosystem#nft">NFT &amp; Metaverse</Link></li>
              <li><Link href="/ecosystem#casino">Gaming &amp; Casino</Link></li>
              <li><Link href="/business-plan">BEP-20 Policy</Link></li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Access</h4>
            <ul className="footer-links">
              <li><Link href="/login">Member Login</Link></li>
              <li><Link href="/register">Create Account</Link></li>
              <li><Link href="/member">Member Panel</Link></li>
              <li><Link href="/admin">Admin Panel</Link></li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>&copy; 2026 RIXOS Global Digital Ecosystem. All rights reserved.</span>
          <span>
            Development by <strong>Codevanta</strong> &bull;{" "}
            <a href="tel:+919113798955" style={{ color: "#38bdf8", fontWeight: 600 }}>
              9113798955
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}
