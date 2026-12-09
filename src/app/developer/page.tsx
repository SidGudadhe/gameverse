'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Code,
  Plus,
  Gamepad2,
  Clock,
  Wallet,
  Users,
  BarChart3,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  Zap,
  Globe,
  FileCode,
  TrendingUp,
  Award,
  Layers,
  ChevronLeft,
  ChevronRight,
  Eye,
  Building,
  Bell,
  AlertTriangle,
  Flame,
  FileText,
  RotateCcw,
  Check,
  Info,
  Sliders,
  Filter,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/Button';
import DeveloperLogo from '@/components/ui/DeveloperLogo';

function formatAdSenseTimestamp(
  isoDate?: string,
  fallbackLabel?: string
): { dateLabel: string; timeLabel: string } {
  if (!isoDate) {
    return { dateLabel: fallbackLabel || '—', timeLabel: '—' };
  }
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return { dateLabel: fallbackLabel || '—', timeLabel: '—' };
  }
  const dateLabel = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
  const timePart = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed);
  const tzParts = new Intl.DateTimeFormat('en-US', {
    timeZoneName: 'short',
  }).formatToParts(parsed);
  const tzName = tzParts.find((part) => part.type === 'timeZoneName')?.value || 'Local';
  return {
    dateLabel,
    timeLabel: `${timePart} | ${tzName}`,
  };
}

export default function DeveloperPage() {
  const { user, isAuthenticated, role } = useAuth();
  const [games, setGames] = useState<any[]>([]);
  const [notificationsData, setNotificationsData] = useState<{
    counts: { total: number; notices: number; changeRequests: number; growth: number };
    notices: any[];
    changeRequests: any[];
    growth: any[];
  }>({
    counts: { total: 0, notices: 0, changeRequests: 0, growth: 0 },
    notices: [],
    changeRequests: [],
    growth: [],
  });
  const [activeTab, setActiveTab] = useState<'ALL' | 'NOTICES' | 'CHANGE_REQUESTS' | 'GROWTH'>('ALL');
  const [filterQuery, setFilterQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(50);
  const [pageInput, setPageInput] = useState('1');
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [readableNotice, setReadableNotice] = useState<any>(null);
  const [completingCrId, setCompletingCrId] = useState<string | null>(null);
  const [crActionError, setCrActionError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const handleMarkChangeCompleted = async (cr: any) => {
    if (!cr?.submissionId) return;
    setCompletingCrId(cr.id);
    setCrActionError(null);
    try {
      const res = await fetch(`/api/developer/change-requests/${cr.submissionId}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCrActionError(data.error || 'Could not mark change as completed.');
        return;
      }
      const notifRes = await fetch('/api/developer/notifications', { cache: 'no-store' });
      const notifData = await notifRes.json().catch(() => null);
      if (notifData?.success) {
        setNotificationsData(notifData);
      }
    } catch {
      setCrActionError('Network error while marking change completed.');
    } finally {
      setCompletingCrId(null);
    }
  };

  // Load authenticated developer stats & notifications
  useEffect(() => {
    if (isAuthenticated) {
      setLoading(true);
      setLoadError(null);
      Promise.all([
        fetch('/api/developer/games').then(async (r) => {
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || 'Failed to load studio games.');
          return j;
        }),
        fetch('/api/developer/notifications').then(async (r) => {
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || 'Failed to load notifications.');
          return j;
        }),
      ])
        .then(([gamesData, notifData]) => {
          setGames(gamesData.games || []);
          if (notifData.success) {
            setNotificationsData(notifData);
          }
        })
        .catch((err: any) => {
          setLoadError(err?.message || 'Unable to load developer studio data. Please refresh.');
        })
        .finally(() => {
          setLoading(false);
        });
    } else {
      setLoading(false);
    }
  }, [isAuthenticated]);

  const handleDismiss = (id: string) => {
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  // =========================================================================
  // VIEW 1: AUTHENTICATED DEVELOPER DASHBOARD
  // =========================================================================
  if (isAuthenticated) {
    const isAuthorized = role === 'DEVELOPER' || role === 'ADMIN' || role === 'SUPER_ADMIN';

    if (!isAuthorized) {
      return (
        <div className="max-w-md mx-auto my-16 bg-white border border-slate-200 rounded-3xl p-8 text-center shadow-xl">
          <div className="w-16 h-16 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center mx-auto mb-5 text-indigo-600">
            <Sparkles className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight mb-2">
            Creator Studio Activation Required
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            Your current active session is registered as a <span className="font-mono text-indigo-700 font-bold bg-indigo-50 px-1 py-0.5 rounded">PLAYER</span>.
            To publish HTML5/WebGL games and manage builds, complete creator onboarding or sign into your developer studio account.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link href="/developer/auth/login" className="w-full">
              <Button variant="outline" className="w-full">
                Sign In to Studio
              </Button>
            </Link>
            <Link href="/developer/onboard" className="w-full">
              <Button variant="primary" className="w-full bg-indigo-600 hover:bg-indigo-500">
                Enroll as Creator
              </Button>
            </Link>
          </div>
        </div>
      );
    }

    // Dynamic metrics computation from live database records
    const totalPlays = games.reduce((acc, g) => acc + (g.totalPlays || 0), 0);
    const totalPlaytimeMinutes = games.reduce((acc, g) => {
      return acc + (g.totalPlayMinutes || 0);
    }, 0);
    const playtimeHours = Math.round((totalPlaytimeMinutes / 60) * 10) / 10;

    // Real published games count: "jo game website par live hai"
    const publishedGames = games.filter((g) => g.status === 'PUBLISHED');
    const publishedGamesCount = publishedGames.length;
    const reviewGamesCount = games.filter((g) => g.status !== 'PUBLISHED').length;

    // Combined stream of notifications
    const allNotices = (notificationsData.notices || []).filter((n) => !dismissedIds.has(n.id));
    const allChangeRequests = (notificationsData.changeRequests || []).filter((cr) => !dismissedIds.has(cr.id));
    const allGrowth = (notificationsData.growth || []).filter((g) => !dismissedIds.has(g.id));

    const totalActiveNotifications = allNotices.length + allChangeRequests.length + allGrowth.length;

    const normalizedQuery = filterQuery.trim().toLowerCase();
    const matchesQuery = (parts: Array<string | undefined | null>) => {
      if (!normalizedQuery) return true;
      return parts.some((part) => (part || '').toLowerCase().includes(normalizedQuery));
    };

    type UnifiedNotificationRow =
      | { kind: 'NOTICE'; sortMs: number; notice: any }
      | { kind: 'CHANGE_REQUEST'; sortMs: number; cr: any }
      | { kind: 'GROWTH'; sortMs: number; growth: any };

    const getSortMs = (iso?: string) => {
      if (!iso) return 0;
      const t = new Date(iso).getTime();
      return Number.isFinite(t) ? t : 0;
    };

    const rawRows: UnifiedNotificationRow[] = [
      ...(activeTab === 'ALL' || activeTab === 'NOTICES'
        ? allNotices
            .filter((n) => matchesQuery([n.title, n.body, n.author, 'Official Admin Notice']))
            .map((notice) => ({
              kind: 'NOTICE' as const,
              sortMs: getSortMs(notice.createdAt),
              notice,
            }))
        : []),
      ...(activeTab === 'ALL' || activeTab === 'CHANGE_REQUESTS'
        ? allChangeRequests
            .filter((cr) =>
              matchesQuery([
                cr.title,
                cr.gameTitle,
                cr.adminNote,
                cr.severity,
                cr.reviewedBy,
                'Change / Update Request',
              ])
            )
            .map((cr) => ({
              kind: 'CHANGE_REQUEST' as const,
              sortMs: getSortMs(cr.createdAt),
              cr,
            }))
        : []),
      ...(activeTab === 'ALL' || activeTab === 'GROWTH'
        ? allGrowth
            .filter((g) =>
              matchesQuery([g.title, g.gameTitle, g.body, g.metric, g.trend, g.severity, 'Growth Notifications'])
            )
            .map((growth) => ({
              kind: 'GROWTH' as const,
              sortMs: getSortMs(growth.createdAt),
              growth,
            }))
        : []),
    ];

    rawRows.sort((a, b) => b.sortMs - a.sortMs);

    const totalFilteredRows = rawRows.length;
    const totalPages = Math.max(1, Math.ceil(totalFilteredRows / rowsPerPage));
    const safePage = Math.min(Math.max(1, currentPage), totalPages);
    const pageStart = totalFilteredRows === 0 ? 0 : (safePage - 1) * rowsPerPage;
    const pageEnd = Math.min(totalFilteredRows, pageStart + rowsPerPage);
    const pagedRows = rawRows.slice(pageStart, pageEnd);

    const commitPageInput = (raw: string) => {
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed) && parsed >= 1) {
        const clamped = Math.min(parsed, totalPages);
        setCurrentPage(clamped);
        setPageInput(String(clamped));
      } else {
        setPageInput(String(safePage));
      }
    };

    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-fade-in">
        {/* Studio Command Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="flex items-center gap-4">
            <DeveloperLogo size="lg" />
            <div>
              <div className="flex items-center gap-2">
                <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-mono">
                  Creator Workspace • Studio Hub
                </span>
              </div>
              <h1 className="font-heading font-black text-2xl sm:text-3xl text-slate-900 mt-1">
                {user?.name || 'Studio Developer'}
              </h1>
              <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
                Monitor live catalog games, review admin update requests, and inspect player growth surges.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/developer/payouts"
              className="bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3.5 py-2 rounded-xl border border-slate-200 shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Wallet className="w-4 h-4 text-emerald-600" />
              <span>Revenue Ledger</span>
            </Link>
            <Link
              href="/developer/games"
              className="bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3.5 py-2 rounded-xl border border-slate-200 shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Gamepad2 className="w-4 h-4 text-indigo-600" />
              <span>My Games</span>
            </Link>
            <Link
              href="/developer/submit"
              className="flex items-center gap-1.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-xs transition-all active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Upload New Game</span>
            </Link>
          </div>
        </div>

        {loadError && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
            {loadError}
          </div>
        )}

        {/* =========================================================================
            SECTION 1: CORE METRIC BOXES ("chote chote boxex me")
            1. Total publish Games (jo game website par live hai)
            2. Total games Playtime (0 hrs Across 0 verified player sessions)
            3. Catalog Builds & QA Pipeline
            ========================================================================= */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* BOX 1: Total Published Games (jo game website par live hai) */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs relative overflow-hidden flex flex-col justify-between hover:border-indigo-300 transition-all">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                    Total Published Games
                  </span>
                  <span className="text-[10px] text-emerald-700 font-semibold font-mono">
                    ( Live on GameVerse )
                  </span>
                </div>
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
                  <Globe className="w-4 h-4" />
                </div>
              </div>

              <div className="font-heading font-black text-3xl sm:text-4xl text-slate-900 tracking-tight">
                {publishedGamesCount}
              </div>

              <div className="flex items-center gap-1.5 pt-1 text-[11px] font-mono">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block animate-pulse" />
                  <span>{publishedGamesCount} Live in Catalog</span>
                </span>
                {games.length > publishedGamesCount && (
                  <span className="text-slate-400">
                    ({games.length - publishedGamesCount} in review)
                  </span>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
              <Link
                href="/developer/games"
                className="text-indigo-600 hover:text-indigo-700 font-semibold flex items-center gap-1"
              >
                <span>Manage Catalog</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
              <span className="text-[10px] font-mono text-slate-400">Active Titles</span>
            </div>
          </div>

          {/* BOX 2: Total games Playtime (0 hrs Across 0 verified player sessions) */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs relative overflow-hidden flex flex-col justify-between hover:border-cyan-300 transition-all">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                    Total Games Playtime
                  </span>
                  <span className="text-[10px] text-cyan-700 font-semibold font-mono">
                    Verified Player Engagement
                  </span>
                </div>
                <div className="w-9 h-9 rounded-xl bg-cyan-50 text-cyan-600 flex items-center justify-center font-bold">
                  <Clock className="w-4 h-4" />
                </div>
              </div>

              <div className="font-heading font-black text-3xl sm:text-4xl text-slate-900 tracking-tight">
                {playtimeHours} <span className="text-lg text-slate-500 font-normal">hrs</span>
              </div>

              <p className="text-xs text-slate-600 leading-snug">
                Across <strong className="text-slate-900 font-bold">{totalPlays.toLocaleString()}</strong> verified player sessions.
              </p>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
              <Link
                href="/developer/analytics"
                className="text-cyan-700 hover:text-cyan-800 font-semibold flex items-center gap-1"
              >
                <span>View Session Analytics</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
              <span className="text-[10px] font-mono text-emerald-600 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                <span>Anti-Cheat Validated</span>
              </span>
            </div>
          </div>

          {/* BOX 3: Studio Catalog Builds */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs relative overflow-hidden flex flex-col justify-between hover:border-purple-300 transition-all">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                    Studio Catalog Builds
                  </span>
                  <span className="text-[10px] text-purple-700 font-semibold font-mono">
                    ( Live + Review Pipeline )
                  </span>
                </div>
                <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
                  <Layers className="w-4 h-4" />
                </div>
              </div>

              <div className="font-heading font-black text-3xl sm:text-4xl text-slate-900 font-mono tracking-tight">
                {games.length}
              </div>

              <p className="text-xs text-slate-600 leading-snug">
                {publishedGamesCount} published live and {reviewGamesCount} pending or in review.
              </p>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
              <Link
                href="/developer/games"
                className="text-purple-700 hover:text-purple-800 font-semibold flex items-center gap-1"
              >
                <span>Manage Builds & QA</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </div>
        </div>

        {/* =========================================================================
            SECTION 2: NOTIFICATIONS & ACTIVITY TABLE (AdSense Sites Table Style)
            Notice > change/update requist > growth ke notification
            ========================================================================= */}
        <div className="bg-white rounded-xl border border-[#dadce0] overflow-hidden shadow-2xs">
          {/* Top Header & Quick Search Bar */}
          <div className="px-5 py-4 border-b border-[#e0e0e0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <Bell className="w-4 h-4 text-[#1a73e8]" />
                <h2 className="font-heading font-bold text-lg text-[#202124] tracking-tight">
                  Studio Activity &amp; Communication Streams
                </h2>
                {totalActiveNotifications > 0 && (
                  <span className="bg-[#e8f0fe] text-[#1a73e8] border border-[#d2e3fc] text-[11px] font-medium px-2 py-0.5 rounded-full">
                    {totalActiveNotifications} Active
                  </span>
                )}
              </div>
              <p className="text-xs text-[#5f6368]">
                Official admin notices, game build change requests, and playtime growth alerts.
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#5f6368] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={filterQuery}
                onChange={(e) => {
                  setFilterQuery(e.target.value);
                  setCurrentPage(1);
                  setPageInput('1');
                }}
                placeholder="Filter by title, game, or feedback..."
                aria-label="Filter notifications"
                className="w-full h-8 pl-8 pr-3 rounded-lg border border-[#dadce0] bg-white text-xs text-[#202124] placeholder:text-[#5f6368] focus:outline-none focus:border-[#1a73e8] focus:ring-1 focus:ring-[#1a73e8]"
              />
            </div>
          </div>

          {/* AdSense-Style "Filters:" Toolbar Strip */}
          <div className="px-5 py-2.5 border-b border-[#e0e0e0] bg-white flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex items-center gap-1.5 text-[#5f6368] font-medium mr-1">
              <Filter className="w-3.5 h-3.5" />
              <span>Filters:</span>
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveTab('ALL');
                setCurrentPage(1);
                setPageInput('1');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'ALL'
                  ? 'bg-[#e8f0fe] text-[#1a73e8] border-[#d2e3fc]'
                  : 'bg-white text-[#3c4043] border-[#dadce0] hover:bg-[#f8f9fa]'
              }`}
            >
              {activeTab === 'ALL' && <Check className="w-3.5 h-3.5" />}
              <span>All Updates</span>
              <span className="text-[11px] opacity-80 tabular-nums">{totalActiveNotifications}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('NOTICES');
                setCurrentPage(1);
                setPageInput('1');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'NOTICES'
                  ? 'bg-[#e8f0fe] text-[#1a73e8] border-[#d2e3fc]'
                  : 'bg-white text-[#3c4043] border-[#dadce0] hover:bg-[#f8f9fa]'
              }`}
            >
              {activeTab === 'NOTICES' && <Check className="w-3.5 h-3.5" />}
              <span>Notice</span>
              <span className="text-[11px] opacity-80 tabular-nums">{allNotices.length}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('CHANGE_REQUESTS');
                setCurrentPage(1);
                setPageInput('1');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'CHANGE_REQUESTS'
                  ? 'bg-[#e8f0fe] text-[#1a73e8] border-[#d2e3fc]'
                  : 'bg-white text-[#3c4043] border-[#dadce0] hover:bg-[#f8f9fa]'
              }`}
            >
              {activeTab === 'CHANGE_REQUESTS' && <Check className="w-3.5 h-3.5" />}
              <span>Change / Update Request</span>
              <span className="text-[11px] opacity-80 tabular-nums">{allChangeRequests.length}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('GROWTH');
                setCurrentPage(1);
                setPageInput('1');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'GROWTH'
                  ? 'bg-[#e8f0fe] text-[#1a73e8] border-[#d2e3fc]'
                  : 'bg-white text-[#3c4043] border-[#dadce0] hover:bg-[#f8f9fa]'
              }`}
            >
              {activeTab === 'GROWTH' && <Check className="w-3.5 h-3.5" />}
              <span>Growth Notifications</span>
              <span className="text-[11px] opacity-80 tabular-nums">{allGrowth.length}</span>
            </button>

            {(filterQuery || activeTab !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setFilterQuery('');
                  setActiveTab('ALL');
                  setCurrentPage(1);
                  setPageInput('1');
                }}
                className="ml-auto text-xs font-medium text-[#1a73e8] hover:underline px-2 py-1 cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>

          {crActionError && (
            <div className="mx-5 my-3 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {crActionError}
            </div>
          )}

          {/* AdSense Sites-Style Data Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left border-collapse">
              <thead className="border-b border-[#dadce0] bg-[#f8f9fa] text-[12px] font-medium text-[#5f6368]">
                <tr>
                  <th className="py-3 px-5 font-medium">Notification / Game</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 font-medium">Details / Feedback</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Action</th>
                  <th className="py-3 px-5 font-medium whitespace-nowrap text-right">Last updated</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#e0e0e0] bg-white text-[13px] text-[#202124]">
                {pagedRows.length > 0 ? (
                  pagedRows.map((row) => {
                    if (row.kind === 'NOTICE') {
                      const notice = row.notice;
                      const ts = formatAdSenseTimestamp(notice.createdAt, notice.timeAgo);
                      return (
                        <tr
                          key={notice.id}
                          className="hover:bg-[#f8f9fa] transition-colors align-top"
                        >
                          <td className="py-3.5 px-5 max-w-[260px]">
                            <button
                              type="button"
                              onClick={() => setReadableNotice(notice)}
                              className="text-left font-medium text-[#1a73e8] hover:underline cursor-pointer leading-snug block"
                            >
                              {notice.title}
                            </button>
                            <div className="mt-1 flex items-center gap-1.5 flex-wrap text-[11px] text-[#5f6368]">
                              {notice.pinned && (
                                <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 font-semibold border border-indigo-200">
                                  PINNED
                                </span>
                              )}
                              <span>By {notice.author || 'Admin Team'}</span>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="inline-flex items-center gap-2 text-xs font-medium text-[#202124]">
                              <span className="w-2 h-2 rounded-full bg-[#1a73e8] shrink-0" />
                              <span>Official Admin Notice</span>
                            </span>
                          </td>

                          <td className="py-3.5 px-4 max-w-[320px]">
                            <p className="text-xs text-[#3c4043] leading-relaxed line-clamp-2">
                              {notice.body || '—'}
                            </p>
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => setReadableNotice(notice)}
                                className="px-2.5 py-1 rounded-md bg-white hover:bg-[#f1f3f4] text-[#1a73e8] border border-[#dadce0] text-xs font-medium transition-colors inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Read Full Notice</span>
                              </button>
                              {notice.actionUrl && (
                                <Link
                                  href={notice.actionUrl}
                                  className="px-2.5 py-1 rounded-md bg-white hover:bg-[#f1f3f4] text-[#3c4043] border border-[#dadce0] text-xs font-medium transition-colors inline-flex items-center gap-1"
                                >
                                  <span>{notice.actionLabel || 'View'}</span>
                                  <ArrowRight className="w-3 h-3" />
                                </Link>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDismiss(notice.id)}
                                title="Dismiss notice"
                                className="px-2 py-1 rounded-md text-[#5f6368] hover:text-[#202124] hover:bg-[#f1f3f4] text-xs transition-colors cursor-pointer"
                              >
                                Dismiss
                              </button>
                            </div>
                          </td>

                          <td className="py-3.5 px-5 whitespace-nowrap text-right">
                            <div className="text-xs font-medium text-[#202124] tabular-nums">
                              {ts.dateLabel}
                            </div>
                            <div className="text-[11px] text-[#5f6368] font-mono tabular-nums mt-0.5">
                              {ts.timeLabel}
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    if (row.kind === 'CHANGE_REQUEST') {
                      const cr = row.cr;
                      const ts = formatAdSenseTimestamp(cr.createdAt, cr.timeAgo);
                      const dotColor =
                        cr.type === 'BUILD_REJECTED'
                          ? 'bg-[#d93025]'
                          : cr.type === 'APPROVAL_NOTICE' || cr.type === 'CHANGE_COMPLETED'
                          ? 'bg-[#1e8e3e]'
                          : cr.type === 'PENDING_ADMIN_REVIEW'
                          ? 'bg-[#1a73e8]'
                          : 'bg-[#f29900]';
                      const statusText =
                        cr.type === 'BUILD_REJECTED'
                          ? 'Needs attention • Rejected'
                          : cr.type === 'CHANGE_COMPLETED'
                          ? 'Change completed'
                          : cr.type === 'PENDING_ADMIN_REVIEW'
                          ? 'Getting ready • In review'
                          : cr.isPublishPaused
                          ? 'Paused • Needs attention'
                          : 'Requires review';

                      return (
                        <tr
                          key={cr.id}
                          className="hover:bg-[#f8f9fa] transition-colors align-top"
                        >
                          <td className="py-3.5 px-5 max-w-[270px]">
                            <div className="flex items-start gap-2.5">
                              {cr.gameThumbnail && (
                                <img
                                  src={cr.gameThumbnail}
                                  alt=""
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src = '/images/placeholders/thumb.png';
                                  }}
                                  className="w-10 h-7 rounded object-cover bg-slate-100 border border-[#dadce0] shrink-0 mt-0.5"
                                />
                              )}
                              <div className="min-w-0">
                                <Link
                                  href={`/developer/submit?edit=${cr.gameId}&requestRef=${cr.id}`}
                                  className="font-medium text-[#1a73e8] hover:underline leading-snug block"
                                >
                                  {cr.title}
                                </Link>
                                <div className="mt-0.5 flex items-center gap-1.5 flex-wrap text-[11px] text-[#5f6368]">
                                  {cr.versionNumber && (
                                    <span className="font-mono">v{cr.versionNumber}</span>
                                  )}
                                  {cr.reviewedBy && <span>• {cr.reviewedBy}</span>}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#202124]">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                              <span>{statusText}</span>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 max-w-[360px]">
                            <div className="space-y-2">
                              <div>
                                <span className="text-[10px] uppercase font-semibold text-[#5f6368] block tracking-wider">
                                  Admin Review Feedback & Action Required:
                                </span>
                                <p className="text-xs text-[#3c4043] leading-relaxed whitespace-pre-line mt-0.5">
                                  {cr.adminNote || '—'}
                                </p>
                              </div>

                              {cr.type === 'CHANGE_REQUESTED' && cr.submissionId && (
                                <div className="pt-1.5 border-t border-[#e0e0e0] flex items-center gap-2 flex-wrap">
                                  <button
                                    type="button"
                                    disabled={completingCrId === cr.id}
                                    onClick={() => handleMarkChangeCompleted(cr)}
                                    className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-[11px] font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>
                                      {completingCrId === cr.id
                                        ? 'Updating...'
                                        : 'Change has been completed'}
                                    </span>
                                  </button>
                                </div>
                              )}

                              {cr.type === 'CHANGE_COMPLETED' && (
                                <div className="text-[11px] text-[#1e8e3e] font-medium flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  <span>Change has been completed — Sent to Admin queue</span>
                                </div>
                              )}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Link
                                href={`/developer/submit?edit=${cr.gameId}&requestRef=${cr.id}`}
                                className="px-2.5 py-1 rounded-md bg-white hover:bg-[#f1f3f4] text-[#1a73e8] border border-[#dadce0] text-xs font-medium transition-colors inline-flex items-center gap-1 cursor-pointer"
                                title={`Open game update form for ${cr.gameTitle} to change info, upload build, and resubmit to Admin`}
                              >
                                <Sliders className="w-3 h-3" />
                                <span>{cr.actionLabel || 'Open Game Form & Resubmit to Admin'}</span>
                              </Link>
                              {cr.sandboxUrl && (
                                <Link
                                  href={cr.sandboxUrl}
                                  target="_blank"
                                  className="px-2.5 py-1 rounded-md bg-white hover:bg-[#f1f3f4] text-[#3c4043] border border-[#dadce0] text-xs font-medium transition-colors inline-flex items-center gap-1"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>Sandbox</span>
                                </Link>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDismiss(cr.id)}
                                title="Dismiss request"
                                className="px-2 py-1 rounded-md text-[#5f6368] hover:text-[#202124] hover:bg-[#f1f3f4] text-xs transition-colors cursor-pointer"
                              >
                                Dismiss
                              </button>
                            </div>
                          </td>

                          <td className="py-3.5 px-5 whitespace-nowrap text-right">
                            <div className="text-xs font-medium text-[#202124] tabular-nums">
                              {ts.dateLabel}
                            </div>
                            <div className="text-[11px] text-[#5f6368] font-mono tabular-nums mt-0.5">
                              {ts.timeLabel}
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    const growth = row.growth;
                    const ts = formatAdSenseTimestamp(growth.createdAt, growth.timeAgo);
                    return (
                      <tr
                        key={growth.id}
                        className="hover:bg-[#f8f9fa] transition-colors align-top"
                      >
                        <td className="py-3.5 px-5 max-w-[260px]">
                          <Link
                            href={growth.actionUrl}
                            className="font-medium text-[#1a73e8] hover:underline leading-snug block"
                          >
                            {growth.title}
                          </Link>
                          {growth.metric && (
                            <span className="inline-block mt-1 px-1.5 py-0.2 rounded bg-[#f1f3f4] text-[#3c4043] text-[11px] font-mono">
                              {growth.metric}
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-2 text-xs font-medium text-[#202124]">
                            <span className="w-2 h-2 rounded-full bg-[#1e8e3e] shrink-0" />
                            <span>Ready • Verified Telemetry</span>
                          </span>
                        </td>

                        <td className="py-3.5 px-4 max-w-[320px]">
                          <p className="text-xs text-[#3c4043] leading-relaxed">
                            {growth.body || '—'}
                          </p>
                          {growth.trend && (
                            <span className="inline-block mt-1 text-[11px] text-[#1e8e3e] font-medium">
                              {growth.trend}
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Link
                              href={growth.actionUrl}
                              className="px-2.5 py-1 rounded-md bg-white hover:bg-[#f1f3f4] text-[#1a73e8] border border-[#dadce0] text-xs font-medium transition-colors inline-flex items-center gap-1"
                            >
                              <span>{growth.actionLabel}</span>
                              <ArrowRight className="w-3 h-3" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleDismiss(growth.id)}
                              title="Dismiss notification"
                              className="px-2 py-1 rounded-md text-[#5f6368] hover:text-[#202124] hover:bg-[#f1f3f4] text-xs transition-colors cursor-pointer"
                            >
                              Dismiss
                            </button>
                          </div>
                        </td>

                        <td className="py-3.5 px-5 whitespace-nowrap text-right">
                          <div className="text-xs font-medium text-[#202124] tabular-nums">
                            {ts.dateLabel}
                          </div>
                          <div className="text-[11px] text-[#5f6368] font-mono tabular-nums mt-0.5">
                            {ts.timeLabel}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center">
                      <div className="max-w-md mx-auto space-y-2.5">
                        <CheckCircle2 className="w-9 h-9 text-[#1e8e3e] mx-auto" />
                        <h4 className="text-sm font-semibold text-[#202124]">
                          {totalActiveNotifications > 0
                            ? 'No Matching Updates'
                            : 'All Updates Reviewed'}
                        </h4>
                        <p className="text-xs text-[#5f6368]">
                          {totalActiveNotifications > 0
                            ? 'No notifications match your current filter selection. Clear filters to view all studio updates.'
                            : 'You are completely caught up! New admin notices, game build change requests, and playtime growth alerts will appear here.'}
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* AdSense-Style Bottom Pagination Bar ("Go to page: of 1 | Show rows: 50 | 1 - 1 of 1") */}
          <div className="px-5 py-2.5 border-t border-[#dadce0] bg-white flex flex-wrap items-center justify-end gap-4 sm:gap-6 text-xs text-[#5f6368]">
            <div className="flex items-center gap-2">
              <span>Go to page:</span>
              <input
                type="text"
                inputMode="numeric"
                value={pageInput}
                aria-label="Go to page"
                onChange={(e) => setPageInput(e.target.value.replace(/[^0-9]/g, ''))}
                onBlur={() => commitPageInput(pageInput)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitPageInput(pageInput);
                  }
                }}
                className="w-10 h-7 border-b border-[#dadce0] focus:border-[#1a73e8] focus:outline-none text-center text-xs text-[#202124] bg-transparent tabular-nums"
              />
              <span className="tabular-nums">of {totalPages}</span>
            </div>

            <div className="h-4 w-px bg-[#e0e0e0] hidden sm:block" />

            <label className="flex items-center gap-2">
              <span>Show rows</span>
              <select
                value={rowsPerPage}
                aria-label="Show rows"
                onChange={(e) => {
                  const nextSize = Number.parseInt(e.target.value, 10) || 50;
                  setRowsPerPage(nextSize);
                  setCurrentPage(1);
                  setPageInput('1');
                }}
                className="h-7 px-1.5 border-b border-[#dadce0] focus:border-[#1a73e8] focus:outline-none bg-transparent text-xs text-[#202124] cursor-pointer tabular-nums"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </label>

            <span className="tabular-nums text-[#202124] font-medium">
              {totalFilteredRows === 0
                ? '0 - 0 of 0'
                : `${pageStart + 1} - ${pageEnd} of ${totalFilteredRows}`}
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous page"
                disabled={safePage <= 1}
                onClick={() => {
                  const prev = Math.max(1, safePage - 1);
                  setCurrentPage(prev);
                  setPageInput(String(prev));
                }}
                className="p-1.5 rounded-full hover:bg-[#f1f3f4] disabled:opacity-35 disabled:hover:bg-transparent text-[#5f6368] cursor-pointer disabled:cursor-default transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next page"
                disabled={safePage >= totalPages}
                onClick={() => {
                  const next = Math.min(totalPages, safePage + 1);
                  setCurrentPage(next);
                  setPageInput(String(next));
                }}
                className="p-1.5 rounded-full hover:bg-[#f1f3f4] disabled:opacity-35 disabled:hover:bg-transparent text-[#5f6368] cursor-pointer disabled:cursor-default transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* =========================================================================
            SECTION 3: RECENT STUDIO GAMES QUICK TABLE
            ========================================================================= */}
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="p-5 sm:p-6 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-heading font-black text-lg text-slate-900">
                Your Studio Games
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Overview of published catalog titles and current review statuses
              </p>
            </div>
            <Link
              href="/developer/games"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
            >
              <span>View All ({games.length})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {games.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 uppercase font-semibold text-[10px] tracking-wider">
                  <tr>
                    <th className="px-6 py-3.5">Game Title</th>
                    <th className="px-6 py-3.5">Engine</th>
                    <th className="px-6 py-3.5">Status</th>
                    <th className="px-6 py-3.5">Plays</th>
                    <th className="px-6 py-3.5 text-right">Studio Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-700">
                  {games.slice(0, 10).map((g) => (
                    <tr key={g.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={g.thumbnailUrl || '/images/placeholders/thumb.png'}
                            alt=""
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = '/images/placeholders/thumb.png';
                            }}
                            className="w-12 h-8 rounded-lg object-cover bg-slate-100 border border-slate-200"
                          />
                          <div>
                            <div className="font-semibold text-slate-900 text-sm">{g.title}</div>
                            <div className="text-[11px] text-slate-500">
                              {g.categoryName} • {g.playerMode === 'BOTH' ? 'Single + Multiplayer' : g.playerMode === 'MULTIPLAYER' ? 'Multiplayer' : 'Singleplayer'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 font-mono text-slate-600">{g.engine}</td>
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              g.status === 'PUBLISHED'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : g.status === 'UNPUBLISHED'
                                ? 'bg-amber-50 text-amber-800 border-amber-300'
                                : g.status === 'QA_TESTING' || g.status === 'SUBMITTED'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : g.status === 'CHANGES_REQUESTED' || g.status === 'REJECTED'
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {g.status === 'PUBLISHED' && <CheckCircle2 className="w-3 h-3" />}
                            {g.status === 'UNPUBLISHED'
                              ? 'Paused by Admin'
                              : g.status === 'REJECTED'
                              ? 'REJECTED (Re-upload Build)'
                              : g.status}
                          </span>
                          {g.status === 'PUBLISHED' && (
                            <span className="text-[9px] text-emerald-600 font-semibold font-mono">
                              Live on Website • Editable anytime
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 font-semibold text-slate-900 font-mono">
                        {(g.totalPlays || 0).toLocaleString()}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2 flex-wrap">
                          <Link
                            href={`/sandbox/${g.id}/${g.currentVersionId || 'v1'}`}
                            target="_blank"
                            className="inline-flex items-center gap-1 bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-lg border border-slate-200 transition-colors font-medium cursor-pointer"
                            title="Test build inside developer sandbox runner"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Sandbox Preview</span>
                          </Link>
                          <Link
                            href={`/developer/submit?edit=${g.id}`}
                            className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-3.5 py-1.5 rounded-lg shadow-2xs transition-all active:scale-95 cursor-pointer"
                            title={
                              g.status === 'PUBLISHED'
                                ? 'Change or update live game information, metadata, video preview, or upload a new build'
                                : 'Open game form to modify details or upload new build'
                            }
                          >
                            <Sliders className="w-3 h-3" />
                            <span>Change / Update Info</span>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-12 text-center space-y-3">
              <Gamepad2 className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">No games uploaded yet</p>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Upload your first HTML5 or WebGL game build to publish on the GameVerse catalog and reach players.
              </p>
              <Link href="/developer/submit" className="inline-block mt-2">
                <Button variant="primary" className="bg-indigo-600 hover:bg-indigo-500">
                  Upload Your First Game
                </Button>
              </Link>
            </div>
          )}
        </div>

        {/* =========================================================================
            READABLE OFFICIAL NOTICE MODAL ("notice readable rahegi")
            ========================================================================= */}
        {readableNotice && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="notice-reader-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in"
            onClick={() => setReadableNotice(null)}
          >
            <div
              className="w-full max-w-2xl bg-white border border-slate-200 rounded-3xl shadow-2xl overflow-hidden text-left"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-6 border-b border-slate-200 bg-slate-50/70 flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-md uppercase tracking-wider">
                      Official Admin Notice (Read-Only)
                    </span>
                    {readableNotice.pinned && (
                      <span className="bg-purple-100 text-purple-800 text-[10px] font-bold px-2 py-0.5 rounded-md">
                        PINNED
                      </span>
                    )}
                    {readableNotice.priority && (
                      <span className="bg-slate-200 text-slate-700 text-[10px] font-mono font-bold px-2 py-0.5 rounded-md">
                        {readableNotice.priority}
                      </span>
                    )}
                  </div>
                  <h3 id="notice-reader-title" className="font-heading font-black text-xl text-slate-900">
                    {readableNotice.title}
                  </h3>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>From <strong className="text-slate-700">{readableNotice.author}</strong></span>
                    <span>•</span>
                    <span>{readableNotice.timeAgo}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReadableNotice(null)}
                  aria-label="Close notice reader"
                  className="w-9 h-9 rounded-full bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-800 border border-slate-200 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 sm:p-8 space-y-5 text-sm text-slate-700 leading-relaxed max-h-[60vh] overflow-y-auto">
                <p className="whitespace-pre-line text-slate-800 text-sm sm:text-base leading-relaxed">
                  {readableNotice.body}
                </p>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1 font-mono">
                  <div className="font-bold text-slate-800 uppercase tracking-wider text-[10px]">
                    Official Platform Communication Record
                  </div>
                  <div>Notice Reference: {readableNotice.id}</div>
                  <div>Posted: {readableNotice.createdAt ? new Date(readableNotice.createdAt).toLocaleString() : readableNotice.timeAgo}</div>
                </div>
              </div>

              <div className="p-5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <span className="text-[11px] text-slate-500">
                  Admin directives are read-only official communications.
                </span>
                <div className="flex items-center gap-2">
                  {readableNotice.actionUrl && (
                    <Link
                      href={readableNotice.actionUrl}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors flex items-center gap-1.5"
                    >
                      <span>{readableNotice.actionLabel || 'Open Reference'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => setReadableNotice(null)}
                    className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: PUBLIC DEVELOPER HOMEPAGE (LANDING PAGE BEFORE LOGIN)
  // =========================================================================
  return (
    <div className="min-h-screen bg-[#F8FAFC] animate-fade-in">
      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-20 border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="max-w-3xl mx-auto text-center space-y-6">
            <DeveloperLogo size="2xl" className="mx-auto mb-2 shadow-xl shadow-purple-600/40" />

            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-purple-50 border border-purple-200 text-purple-800 text-xs font-bold tracking-wide">
              <Sparkles className="w-3.5 h-3.5 text-purple-600" />
              <span>OFFICIAL GAMEVERSE CREATOR NETWORK</span>
            </div>

            <h1 className="font-heading font-black text-4xl sm:text-5xl lg:text-6xl text-slate-900 tracking-tight leading-tight">
              Publish Your Web Games to{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-600 via-indigo-600 to-purple-600">
                Millions of Gamers
              </span>
            </h1>

            <p className="text-slate-600 text-base sm:text-lg leading-relaxed max-w-2xl mx-auto">
              Join independent developers and studios publishing HTML5, WebGL, and WASM games on GameVerse. Zero server costs, sandboxed CDN delivery, and instant release pipelines.
            </p>

            {/* CTA Group */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4">
              <Link
                href="/developer/auth/signup"
                className="w-full sm:w-auto bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-bold text-sm px-8 py-3.5 rounded-2xl shadow-lg shadow-indigo-600/25 transition-all active:scale-95 flex items-center justify-center gap-2"
              >
                <span>Join as Creator</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/developer/auth/login"
                className="w-full sm:w-auto bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-sm px-8 py-3.5 rounded-2xl border border-slate-200 transition-all flex items-center justify-center gap-2"
              >
                <span>Studio Sign In</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Value Props */}
      <section className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white rounded-3xl p-8 border border-slate-200 shadow-xs space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h3 className="font-heading font-bold text-lg text-slate-900">Sandboxed Build Pipeline</h3>
            <p className="text-slate-600 text-xs sm:text-sm leading-relaxed">
              Submit ZIP bundles with automated manifest scanning, CSP isolation, versioned releases, and instant QA rollback controls.
            </p>
          </div>

          <div className="bg-white rounded-3xl p-8 border border-slate-200 shadow-xs space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-cyan-50 text-cyan-600 flex items-center justify-center font-bold">
              <Zap className="w-6 h-6" />
            </div>
            <h3 className="font-heading font-bold text-lg text-slate-900">Zero Hosting Costs</h3>
            <p className="text-slate-600 text-xs sm:text-sm leading-relaxed">
              Upload your ZIP bundle and let our multi-region CDN handle asset caching, global edge distribution, and continuous uptime without server bills.
            </p>
          </div>

          <div className="bg-white rounded-3xl p-8 border border-slate-200 shadow-xs space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
              <BarChart3 className="w-6 h-6" />
            </div>
            <h3 className="font-heading font-bold text-lg text-slate-900">Real-Time Telemetry</h3>
            <p className="text-slate-600 text-xs sm:text-sm leading-relaxed">
              Inspect session lengths, active playtime, device breakdown, and player retention with automated bot and invalid traffic filtration.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
