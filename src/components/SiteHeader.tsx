"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

interface HeaderUser {
  username: string;
  role: string; // API returns "MEMBER" | "SUPER_ADMIN"
}

export default function SiteHeader() {
  const pathname = usePathname();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState<HeaderUser | null>(null);
  const isAdminUser = !!user && user.role.toUpperCase().includes("ADMIN");

  useEffect(() => {
    const saved =
      localStorage.getItem("rixos-theme") === "light" ? "light" : "dark";
    setTheme(saved);
    document.documentElement.setAttribute("data-theme", saved);

    fetch("/api/auth/me", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        // /auth/me returns the flat user object (login wraps it in {user}).
        const u = data?.user ?? data;
        if (u?.username || u?.id || u?.userId) {
          setUser({ username: u.username, role: u.role ?? "MEMBER" });
        } else setUser(null);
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
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    setUser(null);
    window.location.href = "/portal/login";
  };

  const navLinks = [
    { href: "/", label: "Home" },
    { href: "/ecosystem", label: "Ecosystem" },
    { href: "/business-plan", label: "Business Plan" },
    { href: "/about", label: "About Us" },
    { href: "/contact", label: "Contact" },
  ];

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="brand-mark" aria-label="RIXOS Home">
          <img
            src="/assets/rixos-logo-official.png"
            alt="RIXOS Crowned Lion Logo"
            className="brand-logo-img"
          />
          <span className="brand-text-wrap">
            <span className="brand-title">RIXOS</span>
            <span className="brand-sub">Global Digital Ecosystem</span>
          </span>
        </Link>

        <nav className="nav-links" aria-label="Primary Navigation">
          {navLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={pathname === item.href ? "is-active" : ""}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="header-actions">
          <button
            type="button"
            className="theme-toggle-btn"
            id="theme-toggle-btn"
            aria-label="Toggle Light/Night Mode"
            title="Toggle Theme"
            onClick={toggleTheme}
          >
            {theme === "light" ? "\u2600" : "\u263E"}
          </button>

          {user ? (
            <>
              <a
                href={isAdminUser ? "/portal/admin" : "/portal/dashboard"}
                className="btn btn-outline"
              >
                {isAdminUser ? "Admin Panel" : "Member Panel"}
              </a>
              <button
                type="button"
                onClick={handleLogout}
                className="btn btn-crimson"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <a href="/portal/login" data-auth-open="login" className="btn btn-outline">
                Login
              </a>
              <a href="/portal/register" data-auth-open="register" className="btn btn-crimson">
                Register
              </a>
            </>
          )}
        </div>

        <button
          type="button"
          className="hamburger-btn"
          id="mobile-menu-toggle"
          aria-label="Toggle Menu"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((prev) => !prev)}
        >
          &#9776;
        </button>
      </div>

      <nav
        className={`mobile-drawer${mobileOpen ? " is-open" : ""}`}
        id="mobile-drawer"
        aria-label="Mobile Navigation"
      >
        {navLinks.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={pathname === item.href ? "is-active" : ""}
            onClick={() => setMobileOpen(false)}
          >
            {item.label}
          </Link>
        ))}
        <div className="mobile-drawer-actions">
          <button
            type="button"
            className="theme-toggle-btn"
            aria-label="Toggle Theme"
            onClick={toggleTheme}
          >
            {theme === "light" ? "\u2600" : "\u263E"}
          </button>
          {user ? (
            <>
              <a
                href={isAdminUser ? "/portal/admin" : "/portal/dashboard"}
                className="btn btn-outline"
                style={{ flex: 1 }}
                onClick={() => setMobileOpen(false)}
              >
                {isAdminUser ? "Admin Panel" : "Member Panel"}
              </a>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  handleLogout();
                }}
                className="btn btn-crimson"
                style={{ flex: 1 }}
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <a
                href="/portal/login"
                data-auth-open="login"
                className="btn btn-outline"
                style={{ flex: 1 }}
                onClick={() => setMobileOpen(false)}
              >
                Login
              </a>
              <a
                href="/portal/register"
                data-auth-open="register"
                className="btn btn-crimson"
                style={{ flex: 1 }}
                onClick={() => setMobileOpen(false)}
              >
                Register
              </a>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
