'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { UserRole } from '@/types';

const PROTECTED_PLAYER_PREFIXES = [
  '/player/payouts',
  '/player/profile',
  '/player/favorites',
  '/player/history',
];

function isPathPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function normalizePortalPath(pathname: string, hostname: string = ''): string {
  const host = hostname.toLowerCase();
  if (host.startsWith('admin.') && !isPathPrefix(pathname, '/admin')) {
    if (pathname === '/auth/login') return '/admin/auth/login';
    if (pathname === '/auth/signup') return '/admin/auth/signup';
    return `/admin${pathname === '/' ? '' : pathname}`;
  }
  if ((host.startsWith('studio.') || host.startsWith('dev.')) && !isPathPrefix(pathname, '/developer')) {
    if (pathname === '/auth/login') return '/developer/auth/login';
    if (pathname === '/auth/signup') return '/developer/auth/signup';
    return `/developer${pathname === '/' ? '' : pathname}`;
  }
  return pathname;
}

export function evaluateNavigationAccess(
  pathname: string,
  hostname: string,
  auth: { isAuthenticated: boolean; role: UserRole; loading: boolean }
): string | null {
  if (auth.loading || !pathname) return null;

  const effectivePath = normalizePortalPath(pathname, hostname);
  const { isAuthenticated, role } = auth;

  // 1. Admin Console Portal Protection
  if (isPathPrefix(effectivePath, '/admin')) {
    if (isPathPrefix(effectivePath, '/admin/auth')) {
      return null;
    }
    const isAdminStaff =
      role === 'ADMIN' ||
      role === 'SUPER_ADMIN' ||
      role === 'MODERATOR' ||
      role === 'FINANCE';
    if (!isAuthenticated) {
      return `/admin/auth/login?redirect=${encodeURIComponent(effectivePath)}`;
    }
    if (!isAdminStaff) {
      if (role === 'DEVELOPER') return '/developer';
      if (role === 'PLAYER') return '/';
      return `/admin/auth/login?redirect=${encodeURIComponent(effectivePath)}`;
    }
    return null;
  }

  // 2. Developer Studio Portal Protection
  if (isPathPrefix(effectivePath, '/developer')) {
    const isPublicDev =
      effectivePath === '/developer' ||
      isPathPrefix(effectivePath, '/developer/auth') ||
      isPathPrefix(effectivePath, '/developer/docs') ||
      isPathPrefix(effectivePath, '/developer/onboard') ||
      effectivePath === '/developer/agreement' ||
      effectivePath === '/developer/terms' ||
      effectivePath === '/developer/privacy' ||
      effectivePath === '/developer/support';

    if (isPublicDev) {
      return null;
    }

    const isDevAuthorized =
      role === 'DEVELOPER' || role === 'ADMIN' || role === 'SUPER_ADMIN';
    if (!isAuthenticated) {
      return `/developer/auth/login?redirect=${encodeURIComponent(effectivePath)}`;
    }
    if (!isDevAuthorized) {
      if (role === 'PLAYER') return '/developer/onboard?notice=agreement_required';
      return '/admin';
    }
    return null;
  }

  // 3. Player Private Sub-Pages Protection (leaves public /player/[username] open)
  const isProtectedPlayerPage =
    effectivePath === '/player' ||
    PROTECTED_PLAYER_PREFIXES.some((prefix) => isPathPrefix(effectivePath, prefix));

  if (isProtectedPlayerPage) {
    if (!isAuthenticated) {
      return `/auth/login?redirect=${encodeURIComponent(effectivePath)}`;
    }
    if (role !== 'PLAYER') {
      if (role === 'DEVELOPER') return '/developer';
      if (
        role === 'ADMIN' ||
        role === 'SUPER_ADMIN' ||
        role === 'MODERATOR' ||
        role === 'FINANCE'
      ) {
        return '/admin';
      }
      return `/auth/login?redirect=${encodeURIComponent(effectivePath)}`;
    }
  }

  return null;
}

export default function NavigationGuard() {
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated, role, loading } = useAuth();
  const lastInAppClick = useRef<number>(Date.now());

  // Track legitimate in-app clicks on links, buttons, and navigation options
  useEffect(() => {
    const handleUserInteraction = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.closest('a') ||
          target.closest('button') ||
          target.closest('[role="button"]') ||
          target.closest('[data-nav-option]'))
      ) {
        lastInAppClick.current = Date.now();
        try {
          sessionStorage.setItem('gv_last_inapp_nav', Date.now().toString());
        } catch {}
      }
    };

    document.addEventListener('click', handleUserInteraction, { capture: true });
    return () => {
      document.removeEventListener('click', handleUserInteraction, { capture: true });
    };
  }, []);

  // Enforce Navigation Integrity & Cross-Role URL Protection
  useEffect(() => {
    const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
    const redirectTarget = evaluateNavigationAccess(pathname, hostname, {
      isAuthenticated,
      role,
      loading,
    });

    if (redirectTarget) {
      router.replace(redirectTarget);
      return;
    }

    if (!loading) {
      try {
        sessionStorage.setItem('gv_current_page', pathname);
      } catch {}
    }
  }, [pathname, isAuthenticated, role, loading, router]);

  return null;
}
