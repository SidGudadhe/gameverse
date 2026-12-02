'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  RefreshCw,
  Users,
  Mail,
  Building2,
  ShieldCheck,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  PauseCircle,
  Clock,
  Gamepad2,
  Eye,
  Bug,
  FileWarning,
  MessageSquareWarning,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';

interface GameProblem {
  id: string;
  source: string;
  sourceLabel: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  title: string;
  description?: string;
  reason?: string;
  reportedAt?: string;
}

interface DeveloperGameItem {
  id: string;
  title: string;
  slug: string;
  categoryName: string;
  engine: string;
  thumbnailUrl: string;
  status: string;
  statusLabel: string;
  isLiveOnPlayerSite: boolean;
  hasPendingUpdate: boolean;
  currentVersionId: string;
  currentVersionNumber: string;
  totalPlays: number;
  publishedAt: string | null;
  updatedAt: string;
  reviewSubmissionId: string;
  sandboxUrl: string;
  problemsCount: number;
  problems: GameProblem[];
}

interface PublishedGameSummary {
  id: string;
  title: string;
  slug: string;
  categoryName: string;
  currentVersionNumber: string;
  totalPlays: number;
  publishedAt: string | null;
  reviewSubmissionId: string;
}

interface DeveloperDetail {
  id: string;
  hasAccountRecord: boolean;
  name: string;
  email: string;
  emailVerified: boolean;
  role: string;
  createdAt: string | null;
  deletionRequestedAt: string | null;
  scheduledDeletionAt: string | null;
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
  publishedGames: PublishedGameSummary[];
  games: DeveloperGameItem[];
  generalOpenTickets: Array<{
    id: string;
    subject: string;
    category: string;
    message: string;
    status: string;
    createdAt: string;
  }>;
}

type GameTab = 'ALL' | 'PUBLISHED' | 'PROBLEMS' | 'PENDING_OTHER';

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

export default function AdminDeveloperDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const [developer, setDeveloper] = useState<DeveloperDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [gameTab, setGameTab] = useState<GameTab>('ALL');

  const fetchDeveloper = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/admin/developers/${encodeURIComponent(params.id)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to load developer account.');
        setDeveloper(null);
        return;
      }
      setDeveloper(data.developer || null);
    } catch {
      setErrorMsg('Network error loading developer details.');
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    fetchDeveloper();
  }, [fetchDeveloper]);

  const renderAccountStatusBadge = (status: string) => {
    switch (status) {
      case 'ACTIVE':
        return <Badge variant="success">ACTIVE ACCOUNT</Badge>;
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

  const renderGameStatusBadge = (game: DeveloperGameItem) => {
    if (game.status === 'PUBLISHED') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3" />
          <span>Published Live</span>
        </span>
      );
    }
    if (game.status === 'UNPUBLISHED') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-300">
          <PauseCircle className="w-3 h-3" />
          <span>Paused from Player Site</span>
        </span>
      );
    }
    if (game.status === 'CHANGES_REQUESTED') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
          <AlertTriangle className="w-3 h-3" />
          <span>Changes Requested</span>
        </span>
      );
    }
    if (
      game.status === 'REJECTED' ||
      game.status === 'QUARANTINED' ||
      game.status === 'SUSPENDED'
    ) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
          <XCircle className="w-3 h-3" />
          <span>{game.statusLabel}</span>
        </span>
      );
    }
    if (
      game.status === 'SUBMITTED' ||
      game.status === 'QA_TESTING' ||
      game.status === 'PROCESSING' ||
      game.status === 'SECURITY_REVIEW'
    ) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
          <Clock className="w-3 h-3" />
          <span>{game.statusLabel}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
        <span>{game.statusLabel}</span>
      </span>
    );
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        <div className="h-56 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        <div className="h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (errorMsg || !developer) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
          <Users className="w-7 h-7" />
        </div>
        <h1 className="font-heading font-bold text-2xl text-slate-900">
          Developer Account Unavailable
        </h1>
        <p className="text-sm text-slate-600">
          {errorMsg || 'The requested developer account could not be found.'}
        </p>
        <div className="pt-2">
          <Link
            href="/admin/developers"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Developers Directory</span>
          </Link>
        </div>
      </div>
    );
  }

  const initial = (developer.profile.studioName || developer.name || 'D')
    .charAt(0)
    .toUpperCase();

  const filteredGames = developer.games.filter((g) => {
    if (gameTab === 'PUBLISHED') return g.status === 'PUBLISHED';
    if (gameTab === 'PROBLEMS') return g.problemsCount > 0;
    if (gameTab === 'PENDING_OTHER') return g.status !== 'PUBLISHED';
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Breadcrumb & Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Link
              href="/admin/developers"
              className="hover:text-indigo-700 font-semibold flex items-center gap-1 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Developers</span>
            </Link>
            <span>/</span>
            <span className="font-mono text-slate-700 font-semibold truncate">
              {developer.profile.studioName}
            </span>
          </div>
          <h1 className="font-heading font-black text-2xl sm:text-3xl text-slate-900">
            Developer Inspection: {developer.profile.studioName}
          </h1>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={fetchDeveloper}
          leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
        >
          Refresh
        </Button>
      </div>

      {/* Essential Developer Account Details Card (Admin Ops Info Only — Zero Earnings/Bank Data) */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="flex items-start gap-4">
            {developer.profile.avatarUrl ? (
              <img
                src={developer.profile.avatarUrl}
                alt={developer.profile.studioName}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = '/images/placeholders/thumb.png';
                }}
                className="w-14 h-14 rounded-2xl object-cover border border-slate-200 shrink-0 bg-slate-100"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white font-heading font-black text-xl flex items-center justify-center shrink-0 shadow-xs">
                {initial}
              </div>
            )}

            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-heading font-black text-xl text-slate-900">
                  {developer.profile.studioName}
                </h2>
                {developer.profile.username && (
                  <span className="text-xs font-mono text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md font-semibold">
                    @{developer.profile.username}
                  </span>
                )}
                {renderAccountStatusBadge(developer.accountStatus)}
                {developer.hasAccountRecord && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                      developer.emailVerified
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {developer.emailVerified ? 'Email Verified' : 'Email Unverified'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span>{developer.email}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
                  <Building2 className="w-3.5 h-3.5 text-slate-400" />
                  <span>Account ID: {developer.id}</span>
                </span>
                {developer.name && developer.name !== developer.profile.studioName && (
                  <span className="text-slate-600">
                    Owner Name: <strong>{developer.name}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Operational Counters */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
            <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
              <div className="font-heading font-black text-xl text-emerald-700">
                {developer.stats.publishedCount}
              </div>
              <div className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                Published
              </div>
            </div>

            <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-center">
              <div className="font-heading font-black text-xl text-slate-900">
                {developer.stats.totalGames}
              </div>
              <div className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                Total Games
              </div>
            </div>

            <div
              className={`px-3.5 py-2 rounded-xl border text-center ${
                developer.stats.totalProblemsCount > 0
                  ? 'bg-rose-50 border-rose-200'
                  : 'bg-emerald-50/50 border-emerald-200'
              }`}
            >
              <div
                className={`font-heading font-black text-xl ${
                  developer.stats.totalProblemsCount > 0
                    ? 'text-rose-700'
                    : 'text-emerald-700'
                }`}
              >
                {developer.stats.totalProblemsCount}
              </div>
              <div
                className={`text-[10px] font-bold uppercase tracking-wider ${
                  developer.stats.totalProblemsCount > 0
                    ? 'text-rose-800'
                    : 'text-emerald-800'
                }`}
              >
                Problems
              </div>
            </div>

            <div className="px-3.5 py-2 rounded-xl bg-indigo-50/70 border border-indigo-200 text-center">
              <div className="font-heading font-black text-xl text-indigo-700 font-mono">
                {developer.stats.totalPlays.toLocaleString()}
              </div>
              <div className="text-[10px] font-bold text-indigo-800 uppercase tracking-wider">
                Total Plays
              </div>
            </div>
          </div>
        </div>

        {/* Admin Governance Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Creator Agreement Compliance
            </span>
            <div className="font-semibold text-slate-800 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                {developer.agreementVersion
                  ? `${developer.agreementVersion} (${formatShortDate(developer.agreementAcceptedAt)})`
                  : 'Not Accepted Yet'}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Account Joined
            </span>
            <div className="font-semibold text-slate-800 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
              <span>{formatShortDate(developer.createdAt)}</span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Review Queue Breakdown
            </span>
            <div className="font-semibold text-slate-700">
              Pending: {developer.stats.pendingCount} · Changes Req:{' '}
              {developer.stats.changesRequestedCount}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Moderation Holds
            </span>
            <div className="font-semibold text-slate-700">
              Paused: {developer.stats.pausedCount} · Rejected: {developer.stats.rejectedCount}
            </div>
          </div>
        </div>

        {developer.deletionRequestedAt && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
            Account deletion requested on {formatShortDate(developer.deletionRequestedAt)}
            {developer.scheduledDeletionAt
              ? ` (scheduled for ${formatShortDate(developer.scheduledDeletionAt)})`
              : ''}
            .
          </div>
        )}
      </section>

      {/* All Games, Statuses & Problem Diagnostics */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-heading font-bold text-base text-slate-900 flex items-center gap-2">
              <Gamepad2 className="w-4 h-4 text-indigo-600" />
              <span>All Games, Statuses &amp; Problem Diagnostics ({developer.games.length})</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Every uploaded game, current moderation/publish state, and active QA/player issues.
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { key: 'ALL', label: `All (${developer.games.length})` },
                { key: 'PUBLISHED', label: `Published (${developer.stats.publishedCount})` },
                {
                  key: 'PROBLEMS',
                  label: `With Problems (${developer.stats.gamesWithProblemsCount})`,
                },
                {
                  key: 'PENDING_OTHER',
                  label: `Unpublished (${developer.games.length - developer.stats.publishedCount})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setGameTab(tab.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  gameTab === tab.key
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredGames.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500">
            No games match the selected filter for this developer.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[10px] font-bold uppercase tracking-wider">
                  <th className="py-3 px-5">Game Title &amp; Build</th>
                  <th className="py-3 px-4">Game Status</th>
                  <th className="py-3 px-4">Problems / Issues</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredGames.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50/70 transition-colors align-top">
                    <td className="py-3.5 px-5 min-w-[240px]">
                      <div className="flex items-center gap-3">
                        <img
                          src={g.thumbnailUrl || '/images/placeholders/thumb.png'}
                          alt={g.title}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = '/images/placeholders/thumb.png';
                          }}
                          className="w-12 h-8 rounded-lg object-cover bg-slate-100 border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 text-xs truncate">
                            {g.title}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono truncate">
                            /{g.slug} · v{g.currentVersionNumber} · {g.engine}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {g.categoryName} · {g.totalPlays.toLocaleString()} plays
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        {renderGameStatusBadge(g)}
                        {g.hasPendingUpdate && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                            New Update Queued
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400 font-mono">
                          Updated {formatShortDate(g.updatedAt)}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 min-w-[280px] max-w-md">
                      {g.problems.length === 0 ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>No problems detected</span>
                        </span>
                      ) : (
                        <div className="space-y-2">
                          {g.problems.map((prob) => (
                            <div
                              key={prob.id}
                              className={`p-2.5 rounded-xl border text-[11px] space-y-1 ${
                                prob.severity === 'CRITICAL'
                                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                                  : prob.severity === 'WARNING'
                                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                                  : 'bg-slate-50 border-slate-200 text-slate-800'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-bold flex items-center gap-1">
                                  {prob.source === 'PLAYER_REPORT' ? (
                                    <Bug className="w-3 h-3 shrink-0" />
                                  ) : prob.source === 'SUPPORT_TICKET' ? (
                                    <MessageSquareWarning className="w-3 h-3 shrink-0" />
                                  ) : (
                                    <FileWarning className="w-3 h-3 shrink-0" />
                                  )}
                                  <span>{prob.sourceLabel}</span>
                                </span>
                                {prob.reportedAt && (
                                  <span className="text-[10px] opacity-75 font-mono">
                                    {formatShortDate(prob.reportedAt)}
                                  </span>
                                )}
                              </div>
                              <p className="font-semibold leading-snug">{prob.title}</p>
                              {prob.description && (
                                <p className="text-[11px] opacity-90 leading-snug whitespace-pre-line">
                                  {prob.description}
                                </p>
                              )}
                              {prob.reason && (
                                <p className="text-[10px] opacity-85">
                                  <strong>Reason:</strong> {prob.reason}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/admin/review/${g.reviewSubmissionId}`}
                          className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-3 py-1.5 rounded-lg text-xs transition-colors shadow-2xs"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Review &amp; QA</span>
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Open Studio Support Tickets (Operational Follow-up) */}
      {developer.generalOpenTickets.length > 0 && (
        <section className="bg-amber-50/70 rounded-2xl border border-amber-200 p-5 space-y-2.5">
          <h3 className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
            <MessageSquareWarning className="w-4 h-4 text-amber-700" />
            <span>Open Studio Support Tickets ({developer.generalOpenTickets.length})</span>
          </h3>
          <div className="space-y-2">
            {developer.generalOpenTickets.map((t) => (
              <div
                key={t.id}
                className="text-xs text-amber-900 bg-white border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <span className="font-bold">{t.subject}</span>
                  <span className="text-slate-500 ml-2">({t.category})</span>
                  <p className="text-[11px] text-slate-600 mt-0.5">{t.message}</p>
                </div>
                <span className="text-[10px] font-mono font-semibold text-amber-800 shrink-0">
                  {t.status} · {formatShortDate(t.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
