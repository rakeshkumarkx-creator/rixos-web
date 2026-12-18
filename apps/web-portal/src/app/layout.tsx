import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'RIXOS GLOBAL — Unified Member & Admin Portal',
  description: 'RIXOS Global Digital Ecosystem — Unified Member & Admin Dashboard',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="rixos-cosmic-bg text-slate-100 antialiased">{children}</body>
    </html>
  );
}
