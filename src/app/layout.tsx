import type { Metadata } from "next";
import "../styles/main.css";
import "../styles/leadership.css";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import RevealInit from "@/components/RevealInit";

// Font: system stack via CSS ("Inter", -apple-system, "Segoe UI", Roboto...).
// Removed next/font/google so production builds never depend on fetching
// Google Fonts at build time (that fetch failed inside Docker and blocked
// deploys); devices with Inter installed still use it, others fall back.

export const metadata: Metadata = {
  title: "RIXOS GLOBAL DIGITAL ECOSYSTEM — Welcome to the Future",
  description:
    "RIXOS Global Digital Ecosystem — Futuristic Web3 platform unifying AI, Blockchain, Crypto, NFTs, Metaverse, and Gaming.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <SiteHeader />
        <RevealInit />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
