"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<{ text: string; isError?: boolean } | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ username, password }),
      });
      let data: any;
      try {
        data = await res.json();
      } catch {
        const txt = await res.text().catch(() => "");
        throw new Error(txt || `Server error ${res.status}`);
      }
      if (!res.ok) {
        setStatus({ text: data.error || "Login failed", isError: true });
        setLoading(false);
        return;
      }
      setStatus({ text: "Login successful! Redirecting..." });
      // slight delay to ensure cookie is saved
      setTimeout(() => {
        if (data.user?.role === "admin") {
          router.push("/admin");
        } else {
          router.push("/member");
        }
        router.refresh();
        // fallback hard redirect if next router fails
        setTimeout(() => {
          if (window.location.pathname === "/login") {
            window.location.href = data.user?.role === "admin" ? "/admin" : "/member";
          }
        }, 800);
      }, 100);
    } catch (err: any) {
      console.error("Login fetch error:", err);
      setStatus({ text: err?.message || "Network error. Please try again.", isError: true });
      setLoading(false);
    }
  };

  return (
    <main
      className="video-bg-wrapper"
      style={{
        position: "relative",
        minHeight: "calc(100vh - 70px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "2rem 1rem",
        overflow: "hidden",
      }}
    >
      <video
        className="video-bg-media"
        style={{ opacity: 0.75 }}
        data-smart-video
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        poster="/assets/posters/pin11.jpg"
      >
        <source src="/assets/videos/pinterest/pin11.mp4" type="video/mp4" />
      </video>
      <div className="video-bg-overlay" aria-hidden="true" />

      <form
        onSubmit={handleSubmit}
        style={{
          position: "relative",
          zIndex: 2,
          width: "100%",
          maxWidth: "410px",
          padding: "clamp(1.75rem, 4vw, 2.5rem)",
          borderRadius: "24px",
          background: "linear-gradient(155deg, rgba(25, 19, 48, 0.56), rgba(10, 8, 22, 0.44))",
          backdropFilter: "blur(28px) saturate(155%)",
          WebkitBackdropFilter: "blur(28px) saturate(155%)",
          border: "1px solid rgba(255, 255, 255, 0.22)",
          boxShadow: "0 28px 70px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.25)",
        }}
      >
        <h1 style={{ margin: "0 0 0.25rem", fontSize: "2rem", fontWeight: 800 }}>Login</h1>
        <p style={{ margin: "0 0 1.5rem", fontSize: "0.92rem", color: "var(--text-muted)" }}>
          Welcome back to RIXOS Ecosystem
        </p>

        <div style={{ marginBottom: "0.95rem" }}>
          <input
            type="text"
            placeholder="User Name or Email"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoComplete="username"
            style={{
              width: "100%",
              padding: "0.85rem 1rem",
              borderRadius: "12px",
              background: "rgba(255, 255, 255, 0.06)",
              border: "1px solid rgba(255, 255, 255, 0.24)",
              color: "var(--text-main)",
              fontFamily: "inherit",
              fontSize: "0.94rem",
              outline: "none",
            }}
          />
        </div>

        <div style={{ marginBottom: "1.25rem" }}>
          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            style={{
              width: "100%",
              padding: "0.85rem 1rem",
              borderRadius: "12px",
              background: "rgba(255, 255, 255, 0.06)",
              border: "1px solid rgba(255, 255, 255, 0.24)",
              color: "var(--text-main)",
              fontFamily: "inherit",
              fontSize: "0.94rem",
              outline: "none",
            }}
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="btn btn-crimson"
          style={{ width: "100%", justifyContent: "center" }}
        >
          {loading ? "Signing in..." : "Login"}
        </button>

        {status && (
          <p
            style={{
              margin: "0.85rem 0 0",
              fontSize: "0.85rem",
              textAlign: "center",
              color: status.isError ? "#f87171" : "#38bdf8",
            }}
          >
            {status.text}
          </p>
        )}

        <div
          style={{
            marginTop: "1rem",
            padding: "0.75rem",
            borderRadius: "12px",
            background: "rgba(255,255,255,0.04)",
            border: "1px solid rgba(255,255,255,0.1)",
            fontSize: "0.78rem",
            color: "var(--text-muted)",
          }}
        >
          <div><strong>Demo Member:</strong> <code>rixos_member</code> / <code>member123</code></div>
          <div><strong>Demo Admin:</strong> <code>admin</code> / <code>admin123</code></div>
        </div>

        <p style={{ margin: "1.2rem 0 0", textAlign: "center", fontSize: "0.85rem", color: "var(--text-muted)" }}>
          Don&rsquo;t have an account?{" "}
          <Link href="/register" style={{ color: "var(--blue-glow)", fontWeight: 600 }}>
            Signup
          </Link>
        </p>
      </form>
    </main>
  );
}
