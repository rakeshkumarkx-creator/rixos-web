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
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="brand-mark" aria-label="RIXOS Home">
          <img
            src="/assets/rixos-logo.jpg"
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
              <Link
                href={user.role === "admin" ? "https://rixos-portal.vercel.app/portal/admin" : "https://rixos-portal.vercel.app/portal/dashboard"}
                className="btn btn-outline"
              >
                {user.role === "admin" ? "Admin Panel" : "Member Panel"}
              </Link>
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
              <Link href="https://rixos-portal.vercel.app/portal/login" className="btn btn-outline">
                Member Login
              </Link>
              <Link href="https://rixos-portal.vercel.app/portal/register" className="btn btn-crimson">
                Register
              </Link>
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
              <Link
                href={user.role === "admin" ? "https://rixos-portal.vercel.app/portal/admin" : "https://rixos-portal.vercel.app/portal/dashboard"}
                className="btn btn-outline"
                style={{ flex: 1 }}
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
                className="btn btn-crimson"
                style={{ flex: 1 }}
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link
                href="https://rixos-portal.vercel.app/portal/login"
                className="btn btn-outline"
                style={{ flex: 1 }}
                onClick={() => setMobileOpen(false)}
              >
                Member Login
              </Link>
              <Link
                href="https://rixos-portal.vercel.app/portal/register"
                className="btn btn-crimson"
                style={{ flex: 1 }}
                onClick={() => setMobileOpen(false)}
              >
                Register
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
