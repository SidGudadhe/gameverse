import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import Script from 'next/script';
import { cookies } from 'next/headers';
import './globals.css';
import Navbar from '@/components/Navbar';
import GamerSidebar from '@/components/GamerSidebar';
import PlayerContentWrapper from '@/components/PlayerContentWrapper';
import FooterLegal from '@/components/FooterLegal';
import NavigationProgressBar from '@/components/NavigationProgressBar';
import NavigationGuard from '@/components/NavigationGuard';
import PlayerAuthModal from '@/components/PlayerAuthModal';
import { AuthProvider, AuthUser } from '@/context/AuthContext';
import { SidebarProvider } from '@/context/SidebarContext';
import { verifyToken } from '@/lib/auth';

export const metadata: Metadata = {
  title: 'GameVerse — Play Free Instant Browser Games (HTML5 & WebGL)',
  description: 'Instant play thousands of high performance HTML5, WebGL, and WASM games in your browser. No downloads or installs required.',
  icons: {
    icon: '/logo.jpg',
    shortcut: '/logo.jpg',
    apple: '/logo.jpg',
  },
  other: {
    'google-adsense-account': 'ca-pub-4180668711355763',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let initialUser: AuthUser | null = null;
  try {
    const cookieStore = cookies();
    const token = cookieStore.get('gameverse_session')?.value;
    if (token) {
      const decoded = verifyToken(token);
      if (decoded && decoded.userId && decoded.role === 'PLAYER') {
        initialUser = {
          id: decoded.userId,
          email: decoded.email,
          name: decoded.name || decoded.email.split('@')[0],
          role: decoded.role,
        };
      }
    }
  } catch {}

  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col selection:bg-indigo-500 selection:text-white antialiased">
        <Script
          id="google-adsense-script"
          async
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4180668711355763"
          crossOrigin="anonymous"
          strategy="beforeInteractive"
        />
        <AuthProvider initialUser={initialUser}>
          <SidebarProvider>
            <NavigationGuard />
            <PlayerAuthModal />
            <Suspense fallback={null}>
              <NavigationProgressBar />
            </Suspense>
            <Navbar />
            <GamerSidebar />
            <PlayerContentWrapper>
              <main className="flex-1 w-full">{children}</main>
              <FooterLegal />
            </PlayerContentWrapper>
          </SidebarProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
