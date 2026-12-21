"use client";

import { useEffect } from "react";

/** Legacy public-site login page: the real auth form lives in the portal. */
export default function LoginPage() {
  useEffect(() => {
    window.location.replace(`/portal/login${window.location.search}`);
  }, []);

  return (
    <main style={{ minHeight: "calc(100vh - 70px)", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <p>Redirecting to login&hellip;</p>
    </main>
  );
}
