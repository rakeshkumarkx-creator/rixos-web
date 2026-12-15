import React from "react";
import Link from "next/link";

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <div className="brand-mark">
              <img
                src="/assets/rixos-logo.jpg"
                alt="RIXOS Logo"
                className="brand-logo-img"
              />
              <span className="brand-text-wrap">
                <span className="brand-name">RIXOS</span>
                <span className="brand-sub">GLOBAL DIGITAL ECOSYSTEM</span>
              </span>
            </div>
            <p>
              A futuristic Web3 ecosystem unifying AI, Blockchain, Crypto, NFTs,
              Metaverse, and Gaming with automated BEP-20 USDT settlement.
            </p>
            <p
              style={{
                marginTop: "0.75rem",
                fontSize: "0.8rem",
                color: "#c4b5fd",
              }}
            >
              Global Hub: Dubai, UAE &bull; 25.2048&deg; N, 55.2708&deg; E
            </p>
          </div>
          <div className="footer-col">
            <h4>Navigation</h4>
            <ul>
              <li><Link href="/">Home</Link></li>
              <li><Link href="/ecosystem">Ecosystem</Link></li>
              <li><Link href="/business-plan">Business Plan</Link></li>
              <li><Link href="/about">About Us</Link></li>
              <li><Link href="/contact">Contact</Link></li>
            </ul>
          </div>
          <div className="footer-col">
            <h4>Ecosystem</h4>
            <ul>
              <li><Link href="/ecosystem#ai">AI Technology</Link></li>
              <li><Link href="/ecosystem#blockchain">Blockchain</Link></li>
              <li><Link href="/ecosystem#crypto">Crypto &amp; Assets</Link></li>
              <li><Link href="/ecosystem#nft">NFT Marketplace</Link></li>
              <li><Link href="/ecosystem#metaverse">Metaverse World</Link></li>
              <li><Link href="/ecosystem#casino">Gaming &amp; Casino</Link></li>
            </ul>
          </div>
          <div className="footer-col">
            <h4>Access</h4>
            <ul>
              <li><Link href="/login">Member Login</Link></li>
              <li><Link href="/register">Create Account</Link></li>
              <li><Link href="/member">Member Panel</Link></li>
              <li><Link href="/admin">Admin Panel</Link></li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <span>&copy; 2026 RIXOS Global Digital Ecosystem. All rights reserved.</span>
          <span>Network: BNB Smart Chain (BEP-20 USDT Only)</span>
        </div>
      </div>
    </footer>
  );
}
