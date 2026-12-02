'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ShieldCheck,
  ClipboardList,
  FileText,
  CheckCircle2,
  Users,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { PortalShellSkeleton } from '@/components/ui/Skeleton';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, isAuthenticated, role, loading } = useAuth();

  // Strict role check: only ADMIN, SUPER_ADMIN, or MODERATOR allowed
  const isAuthorized =
    isAuthenticated && (role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'MODERATOR');

  // Ensure client-side document also carries noindex metadata when navigating Admin views
  useEffect(() => {
    if (typeof document !== 'undefined') {
      let meta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'robots';
        document.head.appendChild(meta);
      }
      meta.content = 'noindex, nofollow, noarchive, nosnippet';
    }
  }, []);

  useEffect(() => {
    if (!loading && !isAuthorized && !pathname.startsWith('/admin/auth')) {
      const redirectUrl = `/admin/auth/login?redirect=${encodeURIComponent(pathname)}`;
      if (typeof window !== 'undefined') {
        window.location.replace(redirectUrl);
      }
    }
  }, [loading, isAuthorized, pathname]);

  const navLinks = [
    { href: '/admin', label: 'QA Submissions Queue', icon: ClipboardList, exact: true },
    { href: '/admin/developers', label: 'Developers', icon: Users },
    { href: '/admin/audit-logs', label: 'Security Audit Logs', icon: FileText },
    { href: '/admin/launch-checklist', label: 'Production Launch Checklist', icon: CheckCircle2 },
  ];

  // Allow open access to admin auth pages (login & signup) once gate-authorized
  if (pathname.startsWith('/admin/auth')) {
    return <div className="min-h-screen bg-[#F8FAFC]">{children}</div>;
  }

  if (loading || !isAuthorized) {
    return <PortalShellSkeleton portal="ADMIN" />;
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      {/* Admin Sub-Navigation Header */}
      <div className="border-b border-slate-200 bg-white/95 backdrop-blur-md sticky top-16 z-40 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-12 flex items-center justify-between gap-3 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-2 shrink-0">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="text-xs font-bold text-slate-900 uppercase tracking-wider hidden lg:inline whitespace-nowrap">
              Operations Control
            </span>
            <span className="text-[10px] font-mono bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-semibold shrink-0">
              {user?.role || role}
            </span>
          </div>

          <nav className="flex items-center gap-1 text-xs font-semibold text-slate-600 shrink-0">
            {navLinks.map((item) => {
              const Icon = item.icon;
              const isActive = item.exact
                ? pathname === item.href
                : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold'
                      : 'hover:text-slate-900 hover:bg-slate-100 text-slate-600'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      <main>{children}</main>
    </div>
  );
}
