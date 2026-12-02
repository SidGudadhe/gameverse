'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { History, Clock, Play, Gamepad2, Star } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { EmptyState } from '@/components/ui/EmptyState';
import { HistorySkeleton } from '@/components/ui/Skeleton';
import { Game } from '@/types';

interface HistoryItem {
  id: string;
  gameId: string;
  userId: string;
  lastPlayedAt: string;
  playCount: number;
  totalPlaySeconds: number;
  totalPlayMinutes?: number;
  winCount?: number;
  game?: Game;
}

export default function PlayerHistoryPage() {
  const router = useRouter();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchHistory = async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const res = await fetch('/api/player/history');
      if (res.ok) {
        const data = await res.json();
        setHistoryItems(data.history || []);
      } else {
        setLoadError('Unable to load your play history right now.');
      }
    } catch (err) {
      console.error('Failed to load history:', err);
      setLoadError('Network error while loading play history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      fetchHistory();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [isAuthenticated, authLoading]);

  const formatPlaytime = (seconds: number, minutesOverride?: number) => {
    const mins =
      typeof minutesOverride === 'number' && Number.isFinite(minutesOverride) && minutesOverride > 0
        ? Math.floor(minutesOverride)
        : Math.floor((seconds || 0) / 60);
    if (mins < 1) return '< 1 min';
    if (mins < 60) return `${mins} ${mins === 1 ? 'min' : 'mins'}`;
    const hours = (mins / 60).toFixed(1);
    return `${hours} hrs`;
  };

  const formatTimeAgo = (dateStr: string) => {
    if (!dateStr) return 'Recently';
    const parsedMs = new Date(dateStr).getTime();
    if (Number.isNaN(parsedMs)) return 'Recently';
    const diffMs = Math.max(0, Date.now() - parsedMs);
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return 'Yesterday';
    return `${diffDays}d ago`;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-8 space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
              <History className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">
              Gameplay Activity
            </span>
          </div>
          <h1 className="font-heading font-black text-2xl sm:text-3xl text-slate-900 mt-1">
            Recently Played Games
          </h1>
          <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
            Pick up right where you left off. Games you have played on GameVerse.
          </p>
        </div>

        {isAuthenticated && historyItems.length > 0 && (
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3.5 py-2 rounded-xl">
            <Clock className="w-3.5 h-3.5" />
            <span>{historyItems.length} {historyItems.length === 1 ? 'Game' : 'Games'} Played</span>
          </div>
        )}
      </div>

      {/* Unauthenticated State */}
      {!authLoading && !isAuthenticated ? (
        <div className="bg-white rounded-3xl p-8 sm:p-12 border border-slate-200 text-center max-w-xl mx-auto space-y-4 shadow-sm">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mx-auto">
            <History className="w-8 h-8" />
          </div>
          <h2 className="font-heading font-bold text-xl text-slate-900">
            Sign In to View Your History
          </h2>
          <p className="text-slate-600 text-xs sm:text-sm leading-relaxed">
            Sign in with your Gamer account to automatically record your gaming sessions and resume playing anytime.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <Link
              href="/auth/login"
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-6 py-2.5 rounded-xl shadow-xs transition-all active:scale-95"
            >
              Sign In
            </Link>
            <Link
              href="/auth/signup"
              className="bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold px-6 py-2.5 rounded-xl border border-slate-200 transition-colors"
            >
              Create Account
            </Link>
          </div>
        </div>
      ) : loading ? (
        <HistorySkeleton />
      ) : loadError ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center space-y-3">
          <p className="text-xs sm:text-sm text-rose-700 font-semibold">{loadError}</p>
          <button
            type="button"
            onClick={fetchHistory}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : historyItems.length === 0 ? (
        <EmptyState
          icon={Gamepad2}
          title="No played games yet"
          description="You haven't played any games yet. Pick any game from the catalog to jump into the action!"
          actionLabel="Explore Games"
          onAction={() => {
            router.push('/');
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {historyItems.map((item) => {
            const game = item.game;
            if (!game) return null;
            const playCount = item.playCount || 1;

            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col justify-between hover:border-indigo-500/60 transition-all shadow-xs group"
              >
                <div>
                  {/* Thumbnail Banner */}
                  <div className="relative aspect-video w-full overflow-hidden bg-slate-100">
                    <img
                      src={game.thumbnailUrl || '/images/placeholders/thumb.png'}
                      alt={game.title}
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (!img.dataset.fallbackApplied) {
                          img.dataset.fallbackApplied = '1';
                          img.src = '/images/placeholders/thumb.png';
                        }
                      }}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute top-2.5 left-2.5">
                      <span className="bg-white/90 backdrop-blur-xs text-slate-800 text-[10px] font-medium px-2 py-0.5 rounded-md border border-slate-200 shadow-xs">
                        {game.categoryName}
                      </span>
                    </div>

                    <div className="absolute top-2.5 right-2.5">
                      <span className="bg-white/90 backdrop-blur-xs text-amber-800 text-[10px] font-semibold px-2 py-0.5 rounded-md border border-amber-200 flex items-center gap-1 shadow-xs">
                        <Clock className="w-3 h-3 text-amber-600" />
                        <span>{formatTimeAgo(item.lastPlayedAt)}</span>
                      </span>
                    </div>
                  </div>

                  {/* Body Info */}
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="flex items-center gap-1 text-amber-500 font-semibold">
                        <Star className="w-3.5 h-3.5 fill-amber-400" />
                        <span>{(game.rating ?? 0).toFixed(1)}</span>
                      </span>
                      <span>{formatPlaytime(item.totalPlaySeconds, item.totalPlayMinutes)} played</span>
                    </div>

                    <h3 className="font-heading font-bold text-base text-slate-900 line-clamp-1 group-hover:text-indigo-600 transition-colors">
                      {game.title}
                    </h3>
                    <p className="text-slate-600 text-xs line-clamp-2 leading-relaxed">
                      {game.shortDescription}
                    </p>
                  </div>
                </div>

                {/* Bottom Action */}
                <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500 text-[11px]">
                    Played {playCount} {playCount === 1 ? 'time' : 'times'}
                    {typeof item.winCount === 'number' && item.winCount > 0
                      ? ` · ${item.winCount} ${item.winCount === 1 ? 'win' : 'wins'}`
                      : ''}
                  </span>

                  <Link
                    href={`/game/${game.slug}`}
                    className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-3.5 py-1.5 rounded-lg shadow-xs transition-all active:scale-95"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    <span>Play Again</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
