"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const PORTAL = "/portal"; // same-domain portal (Caddy routes /portal* to web-portal)
type Tab = "login" | "register";

/** In-page Phase-2 auth form: any [data-auth-open] click opens this modal. */
export default function AuthModal() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("login");
  const frameRef = useRef<HTMLIFrameElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    document.body.style.overflow = "";
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const trigger = (e.target as HTMLElement).closest<HTMLElement>("[data-auth-open]");
      if (trigger) {
        e.preventDefault();
        setTab(trigger.dataset.authOpen === "register" ? "register" : "login");
        setOpen(true);
        document.body.style.overflow = "hidden";
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [close]);

  if (!open) return null;

  const src = PORTAL ? `${PORTAL}/${tab}` : `/${tab}`;
  if (frameRef.current && frameRef.current.getAttribute("src") !== src) {
    frameRef.current.setAttribute("src", src);
  }

  return (
    <div
      className="auth-modal-backdrop is-open"
      aria-hidden="false"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="auth-modal" role="dialog" aria-modal="true" aria-label="RIXOS Login and Registration">
        <div className="auth-modal-head">
          <div className="auth-modal-tabs">
            {(["login", "register"] as Tab[]).map((t) => (
              <button
                key={t}
                type="button"
                className={`auth-modal-tab${tab === t ? " is-active" : ""}`}
                onClick={() => setTab(t)}
              >
                {t === "login" ? "Login" : "Register"}
              </button>
            ))}
          </div>
          <button type="button" className="auth-modal-close" aria-label="Close" onClick={close}>
            &times;
          </button>
        </div>
        <iframe
          ref={frameRef}
          className="auth-modal-frame"
          title="RIXOS Member Login and Registration"
          src={src}
          loading="lazy"
        />
      </div>
    </div>
  );
}
