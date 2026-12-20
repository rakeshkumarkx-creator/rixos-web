"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

function RegisterFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [sponsorCode, setSponsorCode] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [side, setSide] = useState<"left" | "right">("left");
  const [status, setStatus] = useState<{ text: string; isError?: boolean } | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const ref = searchParams.get("ref");
    if (ref) setSponsorCode(ref);
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ sponsorCode, username, email, password, side }),
      });
      let data: any;
      try {
        data = await res.json();
      } catch {
        const txt = await res.text().catch(() => "");
        throw new Error(txt || `Server error ${res.status}`);
      }
      if (!res.ok) {
        setStatus({ text: data.error || "Registration failed", isError: true });
        setLoading(false);
        return;
      }
      setStatus({ text: "Account created! Redirecting to Member Panel..." });
      setTimeout(() => {
        router.push("/member");
        router.refresh();
        setTimeout(() => {
          if (window.location.pathname.includes("register")) {
            window.location.href = "/member";
          }
        }, 800);
      }, 100);
    } catch (err: any) {
      console.error("Register fetch error:", err);
      setStatus({ text: err?.message || "Network error. Please try again.", isError: true });
      setLoading(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "0.85rem 1rem",
    borderRadius: "12px",
    background: "rgba(255, 255, 255, 0.06)",
    border: "1px solid rgba(255, 255, 255, 0.24)",
    color: "var(--text-main)",
    fontFamily: "inherit",
    fontSize: "0.94rem",
    outline: "none",
  };

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        position: "relative",
        zIndex: 2,
        width: "100%",
        maxWidth: "420px",
        padding: "clamp(1.75rem, 4vw, 2.5rem)",
        borderRadius: "24px",
        background: "linear-gradient(155deg, rgba(25, 19, 48, 0.56), rgba(10, 8, 22, 0.44))",
        backdropFilter: "blur(28px) saturate(155%)",
        WebkitBackdropFilter: "blur(28px) saturate(155%)",
        border: "1px solid rgba(255, 255, 255, 0.22)",
        boxShadow: "0 28px 70px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.25)",
      }}
    >
      <h1 style={{ margin: "0 0 0.25rem", fontSize: "2rem", fontWeight: 800 }}>Signup</h1>
      <p style={{ margin: "0 0 1.4rem", fontSize: "0.92rem", color: "var(--text-muted)" }}>
        Create your RIXOS account
      </p>

      <div style={{ marginBottom: "0.85rem" }}>
        <input
          type="text"
          placeholder="Sponsor / Referral Code (e.g. RIXOS-1001)"
          value={sponsorCode}
          onChange={(e) => setSponsorCode(e.target.value)}
          style={inputStyle}
        />
      </div>
      <div style={{ marginBottom: "0.85rem" }}>
        <input
          type="text"
          placeholder="User Name"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          style={inputStyle}
        />
      </div>
      <div style={{ marginBottom: "0.85rem" }}>
        <input
          type="email"
          placeholder="Email Address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          style={inputStyle}
        />
      </div>
      <div style={{ marginBottom: "0.85rem" }}>
        <input
          type="password"
          placeholder="Password (6+ chars)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          style={inputStyle}
        />
      </div>
      <div style={{ marginBottom: "1.1rem", display: "flex", gap: "0.75rem" }}>
        <button
          type="button"
          onClick={() => setSide("left")}
          className={side === "left" ? "btn btn-crimson" : "btn btn-outline"}
          style={{ flex: 1, justifyContent: "center", padding: "0.6rem" }}
        >
          Left Team
        </button>
        <button
          type="button"
          onClick={() => setSide("right")}
          className={side === "right" ? "btn btn-crimson" : "btn btn-outline"}
          style={{ flex: 1, justifyContent: "center", padding: "0.6rem" }}
        >
          Right Team
        </button>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="btn btn-crimson"
        style={{ width: "100%", justifyContent: "center" }}
      >
        {loading ? "Creating Account..." : "Create Account"}
      </button>

      {status && (
        <p
          style={{
            margin: "0.8rem 0 0",
            fontSize: "0.85rem",
            textAlign: "center",
            color: status.isError ? "#f87171" : "#38bdf8",
          }}
        >
          {status.text}
        </p>
      )}

      <p style={{ margin: "1.2rem 0 0", textAlign: "center", fontSize: "0.85rem", color: "var(--text-muted)" }}>
        Already have an account?{" "}
        <Link href="/login" style={{ color: "var(--blue-glow)", fontWeight: 600 }}>
          Login
        </Link>
      </p>
    </form>
  );
}

export default function RegisterPage() {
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
      <Suspense fallback={<div style={{ color: "#fff" }}>Loading...</div>}>
        <RegisterFormInner />
      </Suspense>
    </main>
  );
}
