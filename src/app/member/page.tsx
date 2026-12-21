"use client";

import { useEffect } from "react";

/** Legacy public-site member page: the real panel lives in the portal. */
export default function MemberPage() {
  useEffect(() => {
    window.location.replace("/portal/dashboard");
  }, []);

  return (
    <main style={{ minHeight: "calc(100vh - 70px)", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <p>Redirecting to panel&hellip;</p>
    </main>
  );
}
