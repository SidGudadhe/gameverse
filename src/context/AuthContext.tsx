'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { UserRole } from '@/types';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  emailVerified?: boolean;
  twoFactorEnabled?: boolean;
  avatarUrl?: string;
}

type PortalScope = 'ADMIN' | 'DEVELOPER' | 'PLAYER';

interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  isAuthenticated: boolean;
  role: UserRole;
  setSession: (user: AuthUser) => void;
  refreshUser: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
  authModalOpen: boolean;
  authModalMode: 'LOGIN' | 'SIGNUP';
  openAuthModal: (mode?: 'LOGIN' | 'SIGNUP') => void;
  closeAuthModal: () => void;
}

const STORAGE_KEYS: Record<PortalScope, string> = {
  PLAYER: 'gameverse_user',
  DEVELOPER: 'gameverse_developer_user',
  ADMIN: 'gameverse_admin_user',
};

function getPortalScope(pathname?: string | null): PortalScope {
  if (pathname) {
    if (pathname === '/admin' || pathname.startsWith('/admin/')) return 'ADMIN';
    if (pathname === '/developer' || pathname.startsWith('/developer/')) return 'DEVELOPER';
  }
  if (typeof window !== 'undefined') {
    const host = (window.location.hostname || '').toLowerCase();
    if (host.startsWith('admin.')) return 'ADMIN';
    if (host.startsWith('studio.') || host.startsWith('dev.')) return 'DEVELOPER';
  }
  return 'PLAYER';
}

function isRoleValidForPortal(role: UserRole | undefined, portal: PortalScope): boolean {
  if (!role) return false;
  if (portal === 'PLAYER') return role === 'PLAYER';
  if (portal === 'DEVELOPER') {
    return role === 'DEVELOPER' || role === 'ADMIN' || role === 'SUPER_ADMIN';
  }
  return (
    role === 'ADMIN' ||
    role === 'SUPER_ADMIN' ||
    role === 'MODERATOR' ||
    role === 'FINANCE'
  );
}

function readCachedPortalUser(portal: PortalScope): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const cached = localStorage.getItem(STORAGE_KEYS[portal]);
    if (!cached) return null;
    const parsed = JSON.parse(cached);
    if (parsed && parsed.id && parsed.role) {
      if (isRoleValidForPortal(parsed.role, portal)) {
        return parsed;
      }
      localStorage.removeItem(STORAGE_KEYS[portal]);
    }
  } catch {}
  return null;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  isAuthenticated: false,
  role: 'GUEST',
  setSession: () => {},
  refreshUser: async () => null,
  logout: async () => {},
  authModalOpen: false,
  authModalMode: 'LOGIN',
  openAuthModal: () => {},
  closeAuthModal: () => {},
});

export function AuthProvider({
  children,
  initialUser = null,
}: {
  children: React.ReactNode;
  initialUser?: AuthUser | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const currentPortal = getPortalScope(pathname);
  const currentPortalRef = useRef<PortalScope>(currentPortal);
  currentPortalRef.current = currentPortal;

  const [sessionPortal, setSessionPortal] = useState<PortalScope>(currentPortal);
  const validInitialPlayer =
    currentPortal === 'PLAYER' && initialUser && isRoleValidForPortal(initialUser.role, 'PLAYER')
      ? initialUser
      : null;
  const [user, setUser] = useState<AuthUser | null>(validInitialPlayer);
  const [loading, setLoading] = useState(!validInitialPlayer);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'LOGIN' | 'SIGNUP'>('LOGIN');
  const userRef = useRef<AuthUser | null>(user);

  const openAuthModal = useCallback((mode: 'LOGIN' | 'SIGNUP' = 'LOGIN') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Instant synchronous session setter scoped to the current portal
  const setSession = useCallback((newUser: AuthUser) => {
    const activePath =
      typeof window !== 'undefined' ? window.location.pathname : pathname;
    const targetPortal = getPortalScope(activePath);
    if (!newUser || !isRoleValidForPortal(newUser.role, targetPortal)) {
      return;
    }
    setSessionPortal(targetPortal);
    setUser(newUser);
    userRef.current = newUser;
    setLoading(false);
    try {
      localStorage.setItem(STORAGE_KEYS[targetPortal], JSON.stringify(newUser));
      window.dispatchEvent(
        new CustomEvent('gameverse_auth_change', {
          detail: { user: newUser, portal: targetPortal },
        })
      );
    } catch {}
  }, [pathname]);

  const clearSession = useCallback((portalOverride?: PortalScope) => {
    const targetPortal = portalOverride || currentPortalRef.current;
    if (targetPortal === currentPortalRef.current) {
      setUser(null);
      userRef.current = null;
      setLoading(false);
    }
    try {
      localStorage.removeItem(STORAGE_KEYS[targetPortal]);
      window.dispatchEvent(
        new CustomEvent('gameverse_auth_change', {
          detail: { user: null, portal: targetPortal },
        })
      );
    } catch {}
  }, []);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    const activePath =
      typeof window !== 'undefined' ? window.location.pathname : '/';
    const targetPortal = getPortalScope(activePath);
    try {
      const res = await fetch(`/api/auth/me?portal=${targetPortal}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (res.ok) {
        let data: any = null;
        try {
          data = await res.json();
        } catch {
          data = null;
        }
        if (data?.user) {
          if (!isRoleValidForPortal(data.user.role, targetPortal)) {
            clearSession(targetPortal);
            return null;
          }
          if (targetPortal === currentPortalRef.current) {
            setSessionPortal(targetPortal);
            setUser(data.user);
            userRef.current = data.user;
            setLoading(false);
          }
          try {
            localStorage.setItem(STORAGE_KEYS[targetPortal], JSON.stringify(data.user));
          } catch {}
          return data.user;
        }
      } else if (res.status === 401 || res.status === 403 || res.status === 404) {
        clearSession(targetPortal);
        return null;
      }
      return userRef.current;
    } catch {
      return userRef.current;
    } finally {
      if (targetPortal === currentPortalRef.current) {
        setLoading(false);
      }
    }
  }, [clearSession]);

  // Whenever portal changes (e.g., /developer -> /admin/developers), isolate cached state cleanly & revalidate
  useEffect(() => {
    const cached = readCachedPortalUser(currentPortal);
    setSessionPortal(currentPortal);
    if (cached) {
      setUser(cached);
      userRef.current = cached;
      setLoading(false);
    } else if (currentPortal === 'PLAYER' && initialUser && isRoleValidForPortal(initialUser.role, 'PLAYER')) {
      setUser(initialUser);
      userRef.current = initialUser;
      setLoading(false);
    } else {
      setUser(null);
      userRef.current = null;
      setLoading(true);
    }
    refreshUser();
  }, [currentPortal, initialUser, refreshUser]);

  useEffect(() => {
    // Synchronize cross-tab & cross-component changes scoped strictly to the same portal
    const handleAuthChange = (e: any) => {
      const detail = e.detail;
      const eventPortal: PortalScope | undefined = detail?.portal;
      const nextUser: AuthUser | null =
        detail && 'user' in detail ? detail.user : detail;
      if (eventPortal && eventPortal !== currentPortalRef.current) {
        return;
      }
      if (nextUser && nextUser.id && isRoleValidForPortal(nextUser.role, currentPortalRef.current)) {
        setUser(nextUser);
        setLoading(false);
      } else {
        setUser(null);
        setLoading(false);
      }
    };

    const handleStorageChange = (e: StorageEvent) => {
      const expectedKey = STORAGE_KEYS[currentPortalRef.current];
      if (e.key === expectedKey) {
        if (e.newValue) {
          try {
            const parsed = JSON.parse(e.newValue);
            if (parsed && parsed.id && isRoleValidForPortal(parsed.role, currentPortalRef.current)) {
              setUser(parsed);
            } else {
              setUser(null);
            }
            setLoading(false);
          } catch {
            setUser(null);
            setLoading(false);
          }
        } else {
          setUser(null);
          setLoading(false);
        }
      }
    };

    window.addEventListener('gameverse_auth_change', handleAuthChange);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      window.removeEventListener('gameverse_auth_change', handleAuthChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const logout = useCallback(async () => {
    const currentPath =
      typeof window !== 'undefined' ? window.location.pathname : pathname || '/';
    const targetPortal = getPortalScope(currentPath);
    clearSession(targetPortal);
    try {
      if (typeof window !== 'undefined' && (window as any).google?.accounts?.id) {
        (window as any).google.accounts.id.disableAutoSelect();
      }
      await fetch(`/api/auth/logout?portal=${targetPortal}`, {
        method: 'POST',
        cache: 'no-store',
      });
    } catch {}
    router.refresh();
    if (targetPortal === 'DEVELOPER') {
      router.push('/developer/auth/login');
    } else if (targetPortal === 'ADMIN') {
      router.push('/admin/auth/login');
    } else {
      router.push('/');
    }
  }, [clearSession, pathname, router]);

  const isPortalSynced = sessionPortal === currentPortal;
  const exposedUser = isPortalSynced ? user : null;
  const exposedLoading = isPortalSynced ? loading : true;
  const role = exposedUser?.role || 'GUEST';
  const isAuthenticated = !!exposedUser;

  return (
    <AuthContext.Provider
      value={{
        user: exposedUser,
        loading: exposedLoading,
        isAuthenticated,
        role,
        setSession,
        refreshUser,
        logout,
        authModalOpen,
        authModalMode,
        openAuthModal,
        closeAuthModal,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
