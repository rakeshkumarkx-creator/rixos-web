import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'RIXOS Portal — Phase 2A Infrastructure',
  description: 'RIXOS Global Digital Ecosystem Member & Admin Portal',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-slate-950 text-slate-100 antialiased">{children}</body>
    </html>
  );
}
