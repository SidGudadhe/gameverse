'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ShieldCheck,
  Search,
  User as UserIcon,
  Menu,
  LogOut,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useSidebar } from '@/context/SidebarContext';
import GameVerseLogo from '@/components/ui/GameVerseLogo';
import DeveloperLogo from '@/components/ui/DeveloperLogo';

export default function Navbar() {
  const pathname = usePathname() || '/';
  const { user, isAuthenticated, role, logout, openAuthModal } = useAuth();
  const { toggleCollapse, toggleMobile, isCollapsed } = useSidebar();
  const [searchQuery, setSearchQuery] = useState('');

  // 1. Hide Navbar completely inside sandboxed game runner iframes and shared QA play-test pages
  if (pathname.startsWith('/sandbox') || pathname.startsWith('/play-test')) {
    return null;
  }

  const isDevPortal = pathname.startsWith('/developer');
  const isAdminPortal = pathname.startsWith('/admin');

  // =========================================================================
  // PORTAL A: DEVELOPER STUDIO WEBSITE NAVBAR
  // =========================================================================
  if (isDevPortal) {
    return (
      <header className="sticky top-0 z-50 w-full border-b border-slate-200 bg-white shadow-xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Studio Brand */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <DeveloperLogo
              href="/developer"
              size="md"
              showText
              subtitle="Creator Workspace"
            />
          </div>

          {/* Studio Right Actions */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isAuthenticated ? (
              <div className="flex items-center gap-2 sm:gap-3">
                {user?.name && (
                  <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 flex items-center gap-1.5 max-w-[140px] sm:max-w-none truncate">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block shrink-0" />
                    <span className="truncate">{user.name}</span>
                  </span>
                )}

                <button
                  onClick={logout}
                  title="Log Out of Studio"
                  className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <Link
                  href="/developer/auth/login"
                  prefetch={false}
                  className="text-xs font-semibold text-slate-700 hover:text-slate-900 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl hover:bg-slate-100 transition-colors whitespace-nowrap"
                >
                  <span className="sm:hidden">Sign In</span>
                  <span className="hidden sm:inline">Studio Sign In</span>
                </Link>
                <Link
                  href="/developer/auth/signup"
                  prefetch={false}
                  className="bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl shadow-md transition-all active:scale-95 whitespace-nowrap"
                >
                  <span className="sm:hidden">Join</span>
                  <span className="hidden sm:inline">Join as Creator</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>
    );
  }

  // =========================================================================
  // PORTAL B: ADMIN & QA OPERATIONS WEBSITE NAVBAR
  // =========================================================================
  if (isAdminPortal) {
    const isAuthAdmin =
      isAuthenticated && (role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'MODERATOR') && !pathname.startsWith('/admin/auth');

    return (
      <header className="sticky top-0 z-50 w-full border-b border-slate-200 bg-white/95 backdrop-blur-md shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Admin Brand */}
          <div className="flex items-center gap-3">
            <Link href={isAuthAdmin ? '/admin' : '/admin/auth/login'} className="flex items-center gap-2 group">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600 to-amber-500 flex items-center justify-center shadow-md shadow-rose-600/20 group-hover:scale-105 transition-transform">
                <ShieldCheck className="w-5 h-5 text-white" />
              </div>
              <div>
                <span className="font-heading font-black text-xl tracking-wider text-slate-900 flex items-center gap-1.5">
                  GAMEVERSE <span className="text-rose-600">OPS</span>
                </span>
                <span className="text-[10px] font-mono text-rose-700 block -mt-1 tracking-widest uppercase font-semibold">
                  Operations & Security
                </span>
              </div>
            </Link>
          </div>

          {/* Admin Right Actions */}
          <div className="flex items-center gap-3">
            {isAuthAdmin ? (
              <>
                <span className="hidden sm:inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>2FA VERIFIED</span>
                </span>

                <button
                  onClick={logout}
                  title="Log Out of Admin"
                  className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : pathname !== '/admin/auth/login' ? (
              <Link
                href="/admin/auth/login"
                className="bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold px-3.5 py-2 rounded-xl shadow-md transition-all active:scale-95"
              >
                Staff Sign In
              </Link>
            ) : null}
          </div>
        </div>
      </header>
    );
  }

  // =========================================================================
  // PORTAL C: PLAYER GAMING WEBSITE NAVBAR (PURE USER-FACING)
  // =========================================================================
  return (
    <header className="sticky top-0 z-50 w-full border-b border-slate-200 bg-white shadow-xs">
      <div className="w-full px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Sidebar Toggle + Brand Logo */}
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
          {/* Desktop Sidebar Toggle */}
          <button
            type="button"
            onClick={toggleCollapse}
            aria-label="Toggle Navigation Sidebar"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden md:flex w-9 h-9 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent hover:border-slate-200 items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Mobile Sidebar Drawer Toggle */}
          <button
            type="button"
            onClick={toggleMobile}
            aria-label="Toggle Mobile Navigation"
            title="Open navigation menu"
            className="md:hidden w-9 h-9 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent hover:border-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <GameVerseLogo
            href="/"
            size="md"
            showText={true}
            subtitle="Instant Browser Games"
          />
        </div>

        {/* Global Search Bar (Desktop - Expanded Center) */}
        <div className="flex-1 max-w-xl hidden sm:block px-2 min-w-0">
          <form action="/search" method="GET" className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              name="q"
              placeholder="Search free browser games..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-100 border border-slate-200 rounded-xl pl-10 pr-4 py-2 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all shadow-2xs"
            />
          </form>
        </div>

        {/* Player Profile & Authentication Actions (Strictly Gamer Realm Only) */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {/* Authentication State: Log In vs User Avatar */}
          {isAuthenticated ? (
            <div className="flex items-center gap-1.5 sm:gap-2 pl-1.5 sm:pl-2 border-l border-slate-200">
              <Link
                href="/player/profile"
                prefetch={false}
                className="flex items-center gap-2 group hover:opacity-90 transition-opacity"
              >
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-cyan-500 border border-indigo-400/30 flex items-center justify-center text-white font-bold text-xs shadow-sm shrink-0">
                  {user?.name ? user.name[0].toUpperCase() : 'P'}
                </div>
                <div className="hidden xl:block text-left text-xs leading-tight">
                  <div className="font-semibold text-slate-800 group-hover:text-indigo-600 transition-colors">
                    {user?.name || 'Player'}
                  </div>
                  <div className="text-slate-500 text-[10px] font-mono font-medium">Player</div>
                </div>
              </Link>

              <button
                onClick={logout}
                title="Log Out"
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openAuthModal('LOGIN')}
                className="text-[11px] sm:text-xs font-bold text-slate-700 hover:text-slate-900 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span>Log in</span>
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('SIGNUP')}
                className="bg-gradient-to-r from-[#6A38EB] to-[#8B5CF6] hover:from-[#5b2bd9] hover:to-[#7c3aed] text-white text-[11px] sm:text-xs font-bold px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-xl shadow-md shadow-purple-600/20 transition-all active:scale-95 cursor-pointer flex items-center justify-center whitespace-nowrap"
              >
                <span className="sm:hidden">Join</span>
                <span className="hidden sm:inline">Join Free</span>
              </button>
            </div>
          )}

          {/* Mobile Search Quick Link */}
          <Link
            href="/search"
            prefetch={false}
            aria-label="Search games"
            className="sm:hidden w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors border border-slate-200 shrink-0"
          >
            <Search className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </header>
  );
}
