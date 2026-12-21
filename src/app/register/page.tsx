"use client";

import { useEffect } from "react";

/** Legacy public-site registration page: the real auth form lives in the portal. */
export default function RegisterPage() {
  useEffect(() => {
    window.location.replace(`/portal/register${window.location.search}`);
  }, []);

  return (
    <main style={{ minHeight: "calc(100vh - 70px)", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <p>Redirecting to registration&hellip;</p>
    </main>
  );
}
