'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  CheckCircle,
  Play,
  Search,
  RefreshCw,
  Gamepad2,
  Rocket,
  X,
  AlertCircle,
  CheckCircle2,
  Globe,
  Clock,
  RotateCcw,
  XCircle,
  TrendingUp,
  Star,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';

type QueueFilter = 'PUBLISHED' | 'PENDING' | 'CHANGES_REQUESTED' | 'REJECTED';
type ChangeStageFilter = 'OPEN' | 'COMPLETED';

export default function AdminDashboard() {
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [metrics, setMetrics] = useState({
    totalSubmissions: 0,
    publishedLive: 0,
    pendingQa: 0,
    changesRequested: 0,
    changesOpen: 0,
    changesCompleted: 0,
    rejected: 0,
  });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<QueueFilter>('PUBLISHED');
  const [changeSubFilter, setChangeSubFilter] = useState<ChangeStageFilter>('OPEN');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedReviewIds, setExpandedReviewIds] = useState<Record<string, boolean>>({});

  const fetchSubmissions = useCallback(async (
    filter = statusFilter,
    search = searchQuery,
    subFilter = changeSubFilter
  ) => {
    setLoading(true);
    setFetchError(null);
    try {
      const query = new URLSearchParams();
      query.set('status', filter);
      if (filter === 'CHANGES_REQUESTED') query.set('changeStage', subFilter);
      if (search.trim()) query.set('search', search.trim());

      const res = await fetch(`/api/admin/submissions?${query.toString()}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFetchError(data.error || 'Failed to load admin submissions queue.');
        return;
      }
      setSubmissions(Array.isArray(data.submissions) ? data.submissions : []);
      if (data.metrics) setMetrics(data.metrics);
    } catch {
      setFetchError('Network error loading operations queue.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery, changeSubFilter]);

  // Debounced auto-fetch when filter or search changes
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchSubmissions(statusFilter, searchQuery, changeSubFilter);
    }, 150);
    return () => clearTimeout(timer);
  }, [statusFilter, changeSubFilter, searchQuery, fetchSubmissions]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchSubmissions(statusFilter, searchQuery, changeSubFilter);
  };

  const handleCardSelect = (target: QueueFilter) => {
    setStatusFilter(target);
    if (target === 'CHANGES_REQUESTED') {
      setChangeSubFilter(
        metrics.changesOpen === 0 && metrics.changesCompleted > 0 ? 'COMPLETED' : 'OPEN'
      );
    }
  };

  const getStatusBadge = (s: any) => {
    const effective = s.version?.status === 'QUARANTINED' || s.game?.status === 'SUSPENDED'
      ? 'QUARANTINED'
      : s.status;
    const isLive = s.game?.status === 'PUBLISHED';
    const isPaused = Boolean(s.isPublishPaused || s.game?.status === 'UNPUBLISHED');

    if (effective === 'QUARANTINED') {
      return <Badge variant="danger">QUARANTINED</Badge>;
    }
    if (effective === 'REJECTED') {
      return <Badge variant="danger">REJECTED</Badge>;
    }
    if (effective === 'CHANGES_REQUESTED') {
      if (s.developerChangeCompletedAt) {
        return (
          <div className="flex flex-col items-start gap-1">
            <Badge variant="success">CHANGE COMPLETED</Badge>
            <span className="text-[10px] font-mono font-semibold text-emerald-700">
              {isPaused
                ? 'Developer Done · Paused (Ready for Unpause)'
                : isLive
                ? 'Developer Done · Verify & Close'
                : 'Developer Done · Ready for Review'}
            </span>
          </div>
        );
      }
      return (
        <div className="flex flex-col items-start gap-1">
          <Badge variant="warning">CHANGE REQUESTED</Badge>
          <span
            className={`text-[10px] font-mono font-semibold ${
              isPaused
                ? 'text-rose-700'
                : isLive
                ? 'text-emerald-700'
                : 'text-slate-500'
            }`}
          >
            {isPaused
              ? 'Paused from Player Site'
              : isLive
              ? 'Published Live • Update Needed'
              : 'Unpublished • Draft Fix Needed'}
          </span>
        </div>
      );
    }
    if (effective === 'APPROVED' || effective === 'PUBLISHED') {
      return <Badge variant="success">PUBLISHED LIVE</Badge>;
    }
    if (effective === 'QA_TESTING') {
      return <Badge variant="cyan">IN TESTING</Badge>;
    }
    return (
      <div className="flex flex-col items-start gap-1">
        <Badge variant="warning">PENDING REVIEW</Badge>
        <span className="text-[10px] font-mono text-slate-500">
          {isLive ? 'Live Game Update' : 'Awaiting Publish'}
        </span>
      </div>
    );
  };

  const activeFilterLabel =
    statusFilter === 'PENDING'
      ? 'Pending Games (Awaiting Publish)'
      : statusFilter === 'CHANGES_REQUESTED'
      ? changeSubFilter === 'COMPLETED'
        ? 'Change Complete (Developer Finished Changes)'
        : 'Change Request (Awaiting Developer Fix)'
      : statusFilter === 'REJECTED'
      ? 'Rejected Builds'
      : 'Published Live (Bad Reviews First · Low → High Growth)';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-rose-500" />
            <span className="text-[11px] font-bold text-rose-600 uppercase tracking-wider">
              Operations Center
            </span>
          </div>
          <h1 className="font-heading font-black text-2xl sm:text-3xl text-slate-900 mt-1">
            QA &amp; Content Moderation Queue
          </h1>
          <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
            Monitor live player-catalog games, review pending developer uploads, manage change requests, and inspect rejected builds.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/admin/launch-checklist"
            className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold px-3.5 py-2 rounded-xl border border-emerald-200 transition-colors flex items-center gap-1.5"
          >
            <Rocket className="w-3.5 h-3.5" />
            <span>Launch Pre-Flight</span>
          </Link>
          <Link
            href="/admin/audit-logs"
            className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold px-3.5 py-2 rounded-xl border border-indigo-200 transition-colors flex items-center gap-1.5"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Audit Logs</span>
          </Link>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchSubmissions(statusFilter, searchQuery)}
            leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Error Banner */}
      {fetchError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* 4 Core Admin Operations Metric Cards (Clickable Queue Filters) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => handleCardSelect('PUBLISHED')}
          className={`text-left bg-white rounded-2xl p-5 border shadow-xs space-y-2 transition-all cursor-pointer ${
            statusFilter === 'PUBLISHED'
              ? 'border-emerald-500 ring-2 ring-emerald-500/20'
              : 'border-slate-200 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 font-semibold">Published Live</span>
            <Globe className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="font-heading font-black text-3xl text-emerald-600">
            {metrics.publishedLive}
          </div>
          <div className="text-[11px] text-emerald-700 font-medium">
            Games live on player website
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleCardSelect('PENDING')}
          className={`text-left bg-white rounded-2xl p-5 border shadow-xs space-y-2 transition-all cursor-pointer ${
            statusFilter === 'PENDING'
              ? 'border-amber-500 ring-2 ring-amber-500/20'
              : 'border-slate-200 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 font-semibold">Pending Games</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="font-heading font-black text-3xl text-amber-500">
            {metrics.pendingQa}
          </div>
          <div className="text-[11px] text-slate-500">
            Uploaded by developers, awaiting publish
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleCardSelect('CHANGES_REQUESTED')}
          className={`text-left bg-white rounded-2xl p-5 border shadow-xs space-y-2 transition-all cursor-pointer ${
            statusFilter === 'CHANGES_REQUESTED'
              ? 'border-indigo-600 ring-2 ring-indigo-600/20'
              : 'border-slate-200 hover:border-indigo-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 font-semibold">Change Request</span>
            <RotateCcw className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="font-heading font-black text-3xl text-indigo-600">
            {metrics.changesRequested}
          </div>
          <div className="text-[11px] text-slate-500">
            Both published &amp; unpublished games
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleCardSelect('REJECTED')}
          className={`text-left bg-white rounded-2xl p-5 border shadow-xs space-y-2 transition-all cursor-pointer ${
            statusFilter === 'REJECTED'
              ? 'border-rose-500 ring-2 ring-rose-500/20'
              : 'border-slate-200 hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 font-semibold">Rejected Builds</span>
            <XCircle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="font-heading font-black text-3xl text-rose-600">
            {metrics.rejected}
          </div>
          <div className="text-[11px] text-rose-700">
            Rejected or quarantined builds
          </div>
        </button>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {(
            [
              { id: 'PUBLISHED', label: `Published Live (${metrics.publishedLive})` },
              { id: 'PENDING', label: `Pending Games (${metrics.pendingQa})` },
              { id: 'CHANGES_REQUESTED', label: `Change Request (${metrics.changesRequested})` },
              { id: 'REJECTED', label: `Rejected Builds (${metrics.rejected})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleCardSelect(tab.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearchSubmit} className="relative w-full md:w-72">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by game, studio, or slug..."
            className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-8 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </form>
      </div>

      {/* Change Request Sub-Options: 1. Change Request vs 2. Change Complete */}
      {statusFilter === 'CHANGES_REQUESTED' && (
        <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setChangeSubFilter('OPEN')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer border ${
                changeSubFilter === 'OPEN'
                  ? 'bg-amber-50 border-amber-400 text-amber-900 ring-2 ring-amber-400/20'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
              <span>Change Request ({metrics.changesOpen})</span>
            </button>

            <button
              type="button"
              onClick={() => setChangeSubFilter('COMPLETED')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer border ${
                changeSubFilter === 'COMPLETED'
                  ? 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-2 ring-emerald-500/20'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Change Complete ({metrics.changesCompleted})</span>
            </button>
          </div>
          <span className="text-[11px] text-slate-500">
            {changeSubFilter === 'OPEN'
              ? 'Games currently waiting for developer changes'
              : 'Games where developer clicked "Change has been completed"'}
          </span>
        </div>
      )}

      {/* Submissions Review Queue Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-heading font-bold text-base text-slate-900">
              {statusFilter === 'PUBLISHED'
                ? 'Published Live · Player Website Growth & Reviews'
                : 'Submissions Review Queue'}
              {statusFilter !== 'PUBLISHED' && (
                <span className="ml-2 text-xs font-normal text-slate-500">
                  · {activeFilterLabel}
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {statusFilter === 'PUBLISHED'
                ? `Showing ${submissions.length} published ${submissions.length === 1 ? 'game' : 'games'} · Bad reviews shown first on top, then lowest growth to highest growth`
                : `Showing ${submissions.length} ${submissions.length === 1 ? 'item' : 'items'}`}
            </p>
          </div>
        </div>

        {submissions.length === 0 ? (
          <div className="p-12">
            <EmptyState
              icon={Gamepad2}
              title="No Games Found"
              description={
                searchQuery.trim()
                  ? `No games match "${searchQuery.trim()}" in ${activeFilterLabel}.`
                  : `There are currently no items in ${activeFilterLabel}.`
              }
              actionLabel={statusFilter !== 'PUBLISHED' || searchQuery ? 'Show Published Live' : 'Refresh Queue'}
              onAction={() => {
                if (statusFilter === 'PUBLISHED' && !searchQuery) {
                  fetchSubmissions('PUBLISHED', '');
                } else {
                  setStatusFilter('PUBLISHED');
                  setSearchQuery('');
                }
              }}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase font-semibold text-[10px] tracking-wider">
                <tr>
                  <th className="px-5 py-3.5">Game</th>
                  <th className="px-5 py-3.5">Studio / Creator</th>
                  {statusFilter === 'PUBLISHED' ? (
                    <>
                      <th className="px-5 py-3.5">Growth (Low → High)</th>
                      <th className="px-5 py-3.5">Player Reviews (Bad First)</th>
                    </>
                  ) : (
                    <>
                      <th className="px-5 py-3.5">Engine</th>
                      <th className="px-5 py-3.5">Security Check</th>
                    </>
                  )}
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">
                    {statusFilter === 'PUBLISHED' ? 'Published Date' : 'Date'}
                  </th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700 font-sans">
                {submissions.map((s) => {
                  const isLiveGame = Boolean(s.isLiveOnPlayerSite || s.game?.status === 'PUBLISHED');
                  const publishDateRaw =
                    s.publishedAt ||
                    s.game?.publishedAt ||
                    s.version?.publishedAt ||
                    (isLiveGame ? s.reviewedAt || s.game?.updatedAt : null);
                  const notePreview =
                    s.status === 'REJECTED' || s.status === 'QUARANTINED'
                      ? s.rejectionReason || s.manualNotes
                      : s.status === 'CHANGES_REQUESTED'
                      ? s.changeRequested || s.manualNotes
                      : null;
                  const showGrowthColumns = statusFilter === 'PUBLISHED';
                  const growth = s.growth || {
                    growthScore: s.game?.totalPlays || 0,
                    growthTier:
                      (s.game?.totalPlays || 0) < 5000
                        ? 'LOW'
                        : (s.game?.totalPlays || 0) < 10000
                        ? 'MODERATE'
                        : 'HIGH',
                    totalPlays: s.game?.totalPlays || 0,
                    sessionsCount: 0,
                    favoritesCount: 0,
                    averageRating: s.game?.rating || 0,
                    reviewsCount: (s.playerReviews || []).length,
                    badReviewsCount: 0,
                    hasBadReviews: false,
                  };
                  const reviews = Array.isArray(s.playerReviews) ? s.playerReviews : [];
                  const isReviewsExpanded = Boolean(expandedReviewIds[s.id]);

                  return (
                    <React.Fragment key={s.id}>
                      <tr className={`hover:bg-slate-50/60 transition-colors ${growth.hasBadReviews && showGrowthColumns ? 'bg-rose-50/35' : ''}`}>
                        <td className="px-5 py-4 font-semibold text-slate-900">
                          <div className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                            <span>{s.gameTitle}</span>
                            {s.game?.isFeatured && (
                              <span className="text-[10px] bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded font-normal">
                                Featured
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono mt-0.5 flex items-center gap-2">
                            <span>v{s.version?.versionNumber || '1.0.0'}</span>
                            {s.game?.slug && <span className="text-slate-400">/{s.game.slug}</span>}
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          <div className="text-slate-800 font-medium">{s.developerName}</div>
                          <div className="text-[11px] text-slate-500">
                            {s.rights?.aiDisclosure || s.game?.developedBy || 'Human Developed'}
                          </div>
                        </td>

                        {showGrowthColumns ? (
                          <>
                            <td className="px-5 py-4">
                              <div className="flex flex-col items-start gap-1">
                                <span
                                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                    growth.growthTier === 'LOW'
                                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                                      : growth.growthTier === 'MODERATE'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  }`}
                                >
                                  <TrendingUp className="w-3 h-3" />
                                  <span>
                                    {growth.growthTier === 'LOW'
                                      ? 'Low Growth · Needs Focus'
                                      : growth.growthTier === 'MODERATE'
                                      ? 'Moderate Growth'
                                      : 'High Growth'}
                                  </span>
                                </span>
                                <span className="text-[11px] font-mono font-semibold text-slate-800">
                                  {growth.totalPlays.toLocaleString()} plays
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  {growth.sessionsCount} sessions · {growth.favoritesCount} favs
                                </span>
                              </div>
                            </td>

                            <td className="px-5 py-4">
                              <div className="flex flex-col items-start gap-1.5">
                                {growth.hasBadReviews && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300">
                                    <AlertTriangle className="w-3 h-3 text-rose-600" />
                                    <span>
                                      {growth.badReviewsCount > 0
                                        ? `${growth.badReviewsCount} Bad ${growth.badReviewsCount === 1 ? 'Review' : 'Reviews'} · Priority`
                                        : 'Low Rating · Priority'}
                                    </span>
                                  </span>
                                )}
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                                  <span>{Number(growth.averageRating || 0).toFixed(1)}</span>
                                  <span className="text-slate-400 font-normal">·</span>
                                  <span className="text-[11px] text-slate-600">
                                    {reviews.length} {reviews.length === 1 ? 'Review' : 'Reviews'}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedReviewIds((prev) => ({
                                      ...prev,
                                      [s.id]: !prev[s.id],
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 text-[11px] font-semibold transition-colors cursor-pointer"
                                >
                                  <MessageSquare className="w-3 h-3" />
                                  <span>{isReviewsExpanded ? 'Hide Reviews' : 'View Reviews'}</span>
                                  {isReviewsExpanded ? (
                                    <ChevronUp className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="px-5 py-4">
                              <div className="text-cyan-700 font-mono text-[11px]">
                                {s.game?.engine || 'HTML5'}
                              </div>
                              <div className="text-[11px] text-slate-500 capitalize">
                                {s.game?.orientation?.toLowerCase() || 'landscape'}
                              </div>
                            </td>

                            <td className="px-5 py-4">
                              <div
                                className={`flex items-center gap-1.5 font-semibold text-[11px] ${
                                  s.version?.status === 'QUARANTINED' ? 'text-rose-600' : 'text-emerald-600'
                                }`}
                              >
                                <CheckCircle className="w-3.5 h-3.5 flex-shrink-0" />
                                <span>
                                  {s.version?.status === 'QUARANTINED' ? 'Quarantined' : 'Pre-Flight Passed'}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                                {s.version?.scanResults?.extractedFilesCount || 1} files · Verified
                              </div>
                            </td>
                          </>
                        )}

                        <td className="px-5 py-4">
                          {getStatusBadge(s)}
                          {notePreview && (
                            <div
                              title={notePreview}
                              className="text-[11px] text-slate-500 mt-1 max-w-[220px] truncate"
                            >
                              {notePreview}
                            </div>
                          )}
                        </td>

                        <td className="px-5 py-4 text-slate-500 text-[11px] whitespace-nowrap">
                          {isLiveGame && publishDateRaw ? (
                            <div className="space-y-0.5">
                              <div
                                className="font-semibold text-emerald-700"
                                title={`Published at ${new Date(publishDateRaw).toLocaleString()}`}
                              >
                                Published:{' '}
                                {new Date(publishDateRaw).toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </div>
                              {statusFilter !== 'PUBLISHED' && s.submittedAt && (
                                <div className="text-[10px] text-slate-400">
                                  Sub:{' '}
                                  {new Date(s.submittedAt).toLocaleDateString('en-IN', {
                                    day: '2-digit',
                                    month: 'short',
                                    year: 'numeric',
                                  })}
                                </div>
                              )}
                            </div>
                          ) : s.submittedAt ? (
                            <div>
                              {new Date(s.submittedAt).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="px-5 py-4 text-right">
                          <div className="inline-flex items-center justify-end gap-2 flex-wrap">
                            <Link
                              href={`/admin/review/${s.id}`}
                              className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-all shadow-xs"
                            >
                              <Play className="w-3 h-3 fill-white" />
                              <span>Review &amp; QA</span>
                            </Link>
                          </div>
                        </td>
                      </tr>

                      {showGrowthColumns && isReviewsExpanded && (
                        <tr className="bg-slate-50/90">
                          <td colSpan={7} className="px-5 py-4">
                            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                                <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                                  <MessageSquare className="w-3.5 h-3.5 text-indigo-600" />
                                  <span>
                                    Player Reviews for {s.gameTitle} ({reviews.length})
                                  </span>
                                </span>
                                <Link
                                  href={`/admin/review/${s.id}`}
                                  className="text-[11px] font-semibold text-indigo-600 hover:underline"
                                >
                                  Open in Review &amp; QA →
                                </Link>
                              </div>

                              {reviews.length === 0 ? (
                                <p className="text-xs text-slate-500">
                                  No written player reviews yet (catalog rating: ★{' '}
                                  {Number(growth.averageRating || 0).toFixed(1)}).
                                </p>
                              ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                  {reviews.map((rev: any) => (
                                    <div
                                      key={rev.id}
                                      className={`p-3 rounded-xl border space-y-1.5 text-xs ${
                                        rev.rating <= 2
                                          ? 'bg-rose-50/70 border-rose-200'
                                          : 'bg-slate-50 border-slate-200/80'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="font-bold text-slate-900">
                                            {rev.displayName || rev.username}
                                          </span>
                                          <span className="text-[10px] font-mono text-slate-500">
                                            @{rev.username}
                                          </span>
                                          {rev.rating <= 2 && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300">
                                              Bad Review
                                            </span>
                                          )}
                                          {rev.isVerifiedPlayer && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                              Verified Player
                                            </span>
                                          )}
                                        </div>
                                        <span className="inline-flex items-center gap-0.5 font-bold text-amber-600">
                                          <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                                          <span>{rev.rating}/5</span>
                                        </span>
                                      </div>
                                      <p className="text-slate-700 leading-relaxed">{rev.comment}</p>
                                      <div className="text-[10px] text-slate-400 flex items-center justify-between">
                                        <span>
                                          {new Date(rev.createdAt).toLocaleDateString('en-IN', {
                                            day: '2-digit',
                                            month: 'short',
                                            year: 'numeric',
                                          })}
                                        </span>
                                        <span>{rev.helpfulCount || 0} helpful votes</span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
