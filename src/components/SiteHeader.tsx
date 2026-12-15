"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

interface HeaderUser {
  username: string;
  role: "member" | "admin";
}

export default function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState<HeaderUser | null>(null);

  useEffect(() => {
    const saved =
      localStorage.getItem("rixos-theme") === "light" ? "light" : "dark";
    setTheme(saved);
    document.documentElement.setAttribute("data-theme", saved);

    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.user) setUser(data.user);
        else setUser(null);
      })
      .catch(() => setUser(null));
  }, [pathname]);

  const toggleTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    localStorage.setItem("rixos-theme", next);
    document.documentElement.setAttribute("data-theme", next);
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/login");
    router.refresh();
  };

  const navLinks = [
    { href: "/", label: "Home" },
    { href: "/ecosystem", label: "Ecosystem" },
    { href: "/business-plan", label: "Business Plan" },
    { href: "/about", label: "About Us" },
    { href: "/contact", label: "Contact" },
  ];

  return (
    <header className="site-header" id="site-header">
      <div className="container header-inner">
        <Link href="/" className="brand-mark">
          <img
            src="/assets/rixos-logo.jpg"
            alt="RIXOS Crowned Lion Logo"
            className="brand-logo-img"
          />
          <span className="brand-text-wrap">
            <span className="brand-name">RIXOS</span>
            <span className="brand-sub">GLOBAL DIGITAL ECOSYSTEM</span>
          </span>
        </Link>

        <nav className="desktop-nav" aria-label="Main Navigation">
          {navLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-link${pathname === item.href ? " active" : ""}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="header-actions">
          <button
            type="button"
            id="theme-toggle-btn"
            className="btn-theme-toggle"
            aria-label="Toggle Light/Dark Mode"
            title="Switch Light / Dark Mode"
            onClick={toggleTheme}
          >
            {theme === "light" ? "\u2600" : "\u263E"}
          </button>

          {user ? (
            <>
              <Link
                href={user.role === "admin" ? "/admin" : "/member"}
                className="btn-login"
              >
                {user.role === "admin" ? "Admin Panel" : "Member Panel"}
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="btn-register"
                style={{ cursor: "pointer", border: "none" }}
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="btn-login">
                Login
              </Link>
              <Link href="/register" className="btn-register">
                Register
              </Link>
            </>
          )}

          <button
            type="button"
            className="mobile-menu-btn"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
        </div>
      </div>

      <div
        className={`mobile-drawer${mobileOpen ? " open" : ""}`}
        id="mobile-drawer"
      >
        <nav aria-label="Mobile Navigation">
          {navLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-link${pathname === item.href ? " active" : ""}`}
              onClick={() => setMobileOpen(false)}
            >
              {item.label}
            </Link>
          ))}
          <div style={{ display: "flex", gap: "0.75rem", marginTop: "0.75rem" }}>
            {user ? (
              <>
                <Link
                  href={user.role === "admin" ? "/admin" : "/member"}
                  className="btn-login"
                  style={{ flex: 1, textAlign: "center" }}
                  onClick={() => setMobileOpen(false)}
                >
                  {user.role === "admin" ? "Admin Panel" : "Member Panel"}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    handleLogout();
                  }}
                  className="btn-register"
                  style={{ flex: 1, textAlign: "center", border: "none" }}
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="btn-login"
                  style={{ flex: 1, textAlign: "center" }}
                  onClick={() => setMobileOpen(false)}
                >
                  Login
                </Link>
                <Link
                  href="/register"
                  className="btn-register"
                  style={{ flex: 1, textAlign: "center" }}
                  onClick={() => setMobileOpen(false)}
                >
                  Register
                </Link>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
