import type { Metadata } from 'next';
import './globals.css';
import './wo-theme.css';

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
      <body className="rixos-cosmic-bg text-slate-100 antialiased">
        <div className="rixos-particles" aria-hidden="true" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem('rixos-theme')==='light'){document.documentElement.dataset.theme='light'}}catch(e){}`,
          }}
        />
        {children}
      </body>
    </html>
  );
}
