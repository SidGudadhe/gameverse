'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Users,
  ArrowLeft,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
  Mail,
  ShieldCheck,
  Building2,
  ChevronRight,
  Gamepad2,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';

interface PublishedGamePreview {
  id: string;
  title: string;
  slug: string;
}

interface DeveloperListAccount {
  id: string;
  hasAccountRecord: boolean;
  name: string;
  email: string;
  emailVerified: boolean;
  role: string;
  createdAt: string | null;
  accountStatus: string;
  agreementVersion: string | null;
  agreementAcceptedAt: string | null;
  profile: {
    username: string | null;
    displayName: string;
    studioName: string;
    avatarUrl: string | null;
  };
  stats: {
    totalGames: number;
    publishedCount: number;
    pendingCount: number;
    pausedCount: number;
    changesRequestedCount: number;
    rejectedCount: number;
    draftCount: number;
    gamesWithProblemsCount: number;
    totalProblemsCount: number;
    totalPlays: number;
  };
  publishedGames: PublishedGamePreview[];
}

interface DirectoryMetrics {
  totalDevelopers: number;
  registeredAccounts: number;
  activeAccounts: number;
  developersWithPublishedGames: number;
  totalPublishedGames: number;
  developersWithProblems: number;
  totalGamesWithProblems: number;
  totalProblemsCount: number;
}

type BucketFilter = 'ALL' | 'HAS_PUBLISHED' | 'HAS_PROBLEMS' | 'ACTIVE';

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function AdminDevelopersPage() {
  const [developers, setDevelopers] = useState<DeveloperListAccount[]>([]);
  const [metrics, setMetrics] = useState<DirectoryMetrics>({
    totalDevelopers: 0,
    registeredAccounts: 0,
    activeAccounts: 0,
    developersWithPublishedGames: 0,
    totalPublishedGames: 0,
    developersWithProblems: 0,
    totalGamesWithProblems: 0,
    totalProblemsCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bucketFilter, setBucketFilter] = useState<BucketFilter>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 220);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchDevelopers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (bucketFilter !== 'ALL') params.set('filter', bucketFilter);
      if (debouncedSearch) params.set('search', debouncedSearch);

      const res = await fetch(`/api/admin/developers?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to load developer accounts.');
        return;
      }
      setDevelopers(data.developers || []);
      if (data.metrics) {
        setMetrics(data.metrics);
      }
    } catch {
      setErrorMsg('Network error loading developers.');
    } finally {
      setLoading(false);
    }
  }, [bucketFilter, debouncedSearch]);

  useEffect(() => {
    fetchDevelopers();
  }, [fetchDevelopers]);

  const renderAccountStatusBadge = (status: string) => {
    switch (status) {
      case 'ACTIVE':
        return <Badge variant="success">ACTIVE</Badge>;
      case 'PENDING_AGREEMENT':
        return <Badge variant="warning">AGREEMENT PENDING</Badge>;
      case 'SUSPENDED':
        return <Badge variant="danger">SUSPENDED</Badge>;
      case 'DELETION_SCHEDULED':
        return <Badge variant="danger">DELETION SCHEDULED</Badge>;
      default:
        return <Badge variant="default">STUDIO ACCOUNT</Badge>;
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <div className="flex items-center gap-2">
            <Link
              href="/admin"
              className="text-xs text-slate-500 hover:text-slate-900 flex items-center gap-1 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>QA Submissions Queue</span>
            </Link>
            <span className="text-slate-300 text-xs">•</span>
            <span className="text-[11px] font-mono text-indigo-600 font-semibold uppercase tracking-wider">
              Developer Account Directory
            </span>
          </div>
          <h1 className="font-heading font-black text-2xl sm:text-3xl text-slate-900 mt-1 flex items-center gap-2.5">
            <Users className="w-7 h-7 text-indigo-600" />
            <span>Developers</span>
          </h1>
          <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
            Select any developer account below to open its Admin inspection page with account status, published games, game statuses, and active problems.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={fetchDevelopers}
          isLoading={loading}
          leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
        >
          Refresh
        </Button>
      </div>

      {/* 4 Filter KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setBucketFilter('ALL')}
          className={`text-left bg-white p-5 rounded-2xl border shadow-xs transition-all cursor-pointer ${
            bucketFilter === 'ALL'
              ? 'border-indigo-500 ring-2 ring-indigo-500/20'
              : 'border-slate-200 hover:border-indigo-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
              All Developers
            </span>
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 font-heading font-black text-2xl text-slate-900">
            {metrics.totalDevelopers}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {metrics.registeredAccounts} registered accounts · {metrics.activeAccounts} active
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            setBucketFilter((prev) => (prev === 'HAS_PUBLISHED' ? 'ALL' : 'HAS_PUBLISHED'))
          }
          className={`text-left bg-white p-5 rounded-2xl border shadow-xs transition-all cursor-pointer ${
            bucketFilter === 'HAS_PUBLISHED'
              ? 'border-emerald-500 ring-2 ring-emerald-500/20'
              : 'border-slate-200 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
              Published Creators
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 font-heading font-black text-2xl text-emerald-700">
            {metrics.developersWithPublishedGames}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {metrics.totalPublishedGames} live published games
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            setBucketFilter((prev) => (prev === 'HAS_PROBLEMS' ? 'ALL' : 'HAS_PROBLEMS'))
          }
          className={`text-left bg-white p-5 rounded-2xl border shadow-xs transition-all cursor-pointer ${
            bucketFilter === 'HAS_PROBLEMS'
              ? 'border-rose-500 ring-2 ring-rose-500/20'
              : 'border-slate-200 hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
              Games With Problems
            </span>
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 font-heading font-black text-2xl text-rose-700">
            {metrics.developersWithProblems}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {metrics.totalGamesWithProblems} flagged games · {metrics.totalProblemsCount} issues
          </p>
        </button>

        <button
          type="button"
          onClick={() => setBucketFilter((prev) => (prev === 'ACTIVE' ? 'ALL' : 'ACTIVE'))}
          className={`text-left bg-white p-5 rounded-2xl border shadow-xs transition-all cursor-pointer ${
            bucketFilter === 'ACTIVE'
              ? 'border-cyan-500 ring-2 ring-cyan-500/20'
              : 'border-slate-200 hover:border-cyan-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
              Active Studios
            </span>
            <div className="w-8 h-8 rounded-xl bg-cyan-50 text-cyan-700 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 font-heading font-black text-2xl text-slate-900">
            {metrics.activeAccounts}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Active creator agreement status
          </p>
        </button>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-2 flex-wrap">
          {(
            [
              { key: 'ALL', label: `All (${metrics.totalDevelopers})` },
              {
                key: 'HAS_PUBLISHED',
                label: `Published Creators (${metrics.developersWithPublishedGames})`,
              },
              {
                key: 'HAS_PROBLEMS',
                label: `With Problems (${metrics.developersWithProblems})`,
              },
              { key: 'ACTIVE', label: `Active (${metrics.activeAccounts})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setBucketFilter(tab.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                bucketFilter === tab.key
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search developer name, email, handle, game..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:bg-white"
          />
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center justify-between">
          <span>{errorMsg}</span>
          <Button variant="outline" size="sm" onClick={fetchDevelopers}>
            Retry
          </Button>
        </div>
      )}

      {/* Clean Clickable Developer Accounts List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 rounded-2xl bg-white border border-slate-200 animate-pulse p-5"
            />
          ))}
        </div>
      ) : developers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <Users className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="font-heading font-bold text-base text-slate-900">
            No matching developer accounts found
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Try clearing your search or switching back to All Developers to view every developer account.
          </p>
          {(bucketFilter !== 'ALL' || searchInput) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setBucketFilter('ALL');
                setSearchInput('');
              }}
            >
              Reset Filters
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {developers.map((dev) => {
            const initial = (dev.profile.studioName || dev.name || 'D')
              .charAt(0)
              .toUpperCase();

            return (
              <Link
                key={dev.id}
                href={`/admin/developers/${encodeURIComponent(dev.id)}`}
                className="group block bg-white rounded-2xl border border-slate-200 hover:border-indigo-400 hover:shadow-md p-4 sm:p-5 transition-all"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Account Identity */}
                  <div className="flex items-start gap-3.5 min-w-0">
                    {dev.profile.avatarUrl ? (
                      <img
                        src={dev.profile.avatarUrl}
                        alt={dev.profile.studioName}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = '/images/placeholders/thumb.png';
                        }}
                        className="w-11 h-11 rounded-2xl object-cover border border-slate-200 shrink-0 bg-slate-100"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white font-heading font-black text-base flex items-center justify-center shrink-0 shadow-xs">
                        {initial}
                      </div>
                    )}

                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="font-heading font-bold text-base text-slate-900 group-hover:text-indigo-700 transition-colors">
                          {dev.profile.studioName || dev.name}
                        </h2>
                        {dev.profile.username && (
                          <span className="text-[11px] font-mono text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md font-semibold">
                            @{dev.profile.username}
                          </span>
                        )}
                        {renderAccountStatusBadge(dev.accountStatus)}
                        {dev.hasAccountRecord && (
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                              dev.emailVerified
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {dev.emailVerified ? 'Verified' : 'Unverified'}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Mail className="w-3.5 h-3.5 text-slate-400" />
                          <span>{dev.email}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                          <Building2 className="w-3.5 h-3.5 text-slate-400" />
                          <span>{dev.id}</span>
                        </span>
                        <span className="text-slate-500">
                          Joined: <strong className="text-slate-700">{formatShortDate(dev.createdAt)}</strong>
                        </span>
                      </div>

                      {dev.publishedGames.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-1 text-[11px] text-slate-600">
                          <Gamepad2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="font-semibold text-emerald-800">Published:</span>
                          <span>
                            {dev.publishedGames
                              .slice(0, 3)
                              .map((pg) => pg.title)
                              .join(', ')}
                            {dev.publishedGames.length > 3
                              ? ` +${dev.publishedGames.length - 3} more`
                              : ''}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quick Operational Counts & Open Arrow */}
                  <div className="flex items-center justify-between lg:justify-end gap-2.5 shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0 border-slate-100">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
                        {dev.stats.publishedCount} Published
                      </span>
                      <span className="px-2.5 py-1 rounded-xl bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700">
                        {dev.stats.totalGames} Games
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-xl border text-xs font-bold ${
                          dev.stats.totalProblemsCount > 0
                            ? 'bg-rose-50 border-rose-200 text-rose-700'
                            : 'bg-emerald-50/60 border-emerald-200 text-emerald-700'
                        }`}
                      >
                        {dev.stats.totalProblemsCount > 0
                          ? `${dev.stats.totalProblemsCount} Problems`
                          : 'No Problems'}
                      </span>
                    </div>

                    <div className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 group-hover:text-indigo-800 pl-2">
                      <span>Open Account</span>
                      <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
