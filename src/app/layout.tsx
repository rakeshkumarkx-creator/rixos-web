import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "../styles/main.css";
import "../styles/leadership.css";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import RevealInit from "@/components/RevealInit";
import AuthModal from "@/components/AuthModal";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
});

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
    <html lang="en" className={inter.className}>
      <body>
        <SiteHeader />
        <RevealInit />
        {children}
        <SiteFooter />
        <AuthModal />
      </body>
    </html>
  );
}
