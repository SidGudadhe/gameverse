'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Heart, Search, Trash2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import GameCard from '@/components/GameCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { FavoritesSkeleton } from '@/components/ui/Skeleton';
import { Game } from '@/types';

export default function PlayerFavoritesPage() {
  const router = useRouter();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [favoriteGames, setFavoriteGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');

  const fetchFavorites = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await fetch('/api/player/favorites');
      if (res.ok) {
        const data = await res.json();
        setFavoriteGames(data.games || []);
      } else {
        setErrorMsg('Unable to load your favorites right now.');
      }
    } catch (err) {
      console.error('Failed to load favorites:', err);
      setErrorMsg('Network error while loading favorites.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      fetchFavorites();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [isAuthenticated, authLoading]);

  const handleRemoveFavorite = async (e: React.MouseEvent, gameId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setErrorMsg(null);

    const previousGames = favoriteGames;
    setFavoriteGames((prev) => prev.filter((g) => g.id !== gameId));

    try {
      const res = await fetch(`/api/player/favorites/${gameId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error('Failed to remove favorite');
      }
    } catch (err) {
      console.error('Failed to remove favorite:', err);
      setFavoriteGames(previousGames);
      setErrorMsg('Could not remove game from favorites. Please try again.');
    }
  };

  // Categories present in the user's favorites
  const categories = Array.from(
    new Set(favoriteGames.map((g) => g.categoryName).filter(Boolean))
  );

  const filteredGames = favoriteGames.filter((g) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      q === '' ||
      (g.title || '').toLowerCase().includes(q) ||
      (g.categoryName || '').toLowerCase().includes(q);
    const matchesCategory =
      selectedCategory === 'ALL' || g.categoryName === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-8 space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
              <Heart className="w-4 h-4 fill-rose-500 text-rose-500" />
            </div>
            <span className="text-[11px] font-bold text-rose-600 uppercase tracking-wider">
              Saved Collection
            </span>
          </div>
          <h1 className="font-heading font-black text-2xl sm:text-3xl text-slate-900 mt-1">
            My Favorite Games
          </h1>
          <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
            Your personal collection of bookmarked games. Play anytime without searching.
          </p>
        </div>

        {isAuthenticated && favoriteGames.length > 0 && (
          <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3.5 py-2 rounded-xl">
            <Heart className="w-3.5 h-3.5 fill-rose-500 text-rose-500" />
            <span>{favoriteGames.length} {favoriteGames.length === 1 ? 'Game' : 'Games'} Saved</span>
          </div>
        )}
      </div>

      {/* Unauthenticated State */}
      {!authLoading && !isAuthenticated ? (
        <div className="bg-white rounded-3xl p-8 sm:p-12 border border-slate-200 text-center max-w-xl mx-auto space-y-4 shadow-sm">
          <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 mx-auto">
            <Heart className="w-8 h-8 fill-rose-500 text-rose-500" />
          </div>
          <h2 className="font-heading font-bold text-xl text-slate-900">
            Sign In to Access Your Favorites
          </h2>
          <p className="text-slate-600 text-xs sm:text-sm leading-relaxed">
            Create a free Gamer account or sign in to save your favorite games and access them across all your devices.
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
        <FavoritesSkeleton />
      ) : errorMsg && favoriteGames.length === 0 ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center space-y-3">
          <p className="text-xs sm:text-sm text-rose-700 font-semibold">{errorMsg}</p>
          <button
            type="button"
            onClick={fetchFavorites}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : favoriteGames.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="No favorite games yet"
          description="Explore our free games catalog and click the heart icon on any game to save it here for quick access!"
          actionLabel="Browse Games"
          onAction={() => {
            router.push('/');
          }}
        />
      ) : (
        <div className="space-y-6">
          {errorMsg && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-2.5 text-xs text-rose-700 font-medium">
              {errorMsg}
            </div>
          )}
          {/* Search & Category Filter Toolbar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
            {/* Category Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none text-xs">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
                  selectedCategory === 'ALL'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                All ({favoriteGames.length})
              </button>
              {categories.map((cat) => (
                <button
                  type="button"
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search your favorites..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>
          </div>

          {/* Favorites Grid with Quick Remove Buttons */}
          {filteredGames.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-700">No favorites match your current filter</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('ALL');
                }}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Reset Filter
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
              {filteredGames.map((game) => (
                <div key={game.id} className="relative group">
                  <GameCard game={game} />
                  <button
                    type="button"
                    onClick={(e) => handleRemoveFavorite(e, game.id)}
                    title="Remove from favorites"
                    className="absolute top-2.5 right-2.5 z-20 w-7 h-7 rounded-lg bg-white/95 hover:bg-rose-600 text-slate-700 hover:text-white border border-slate-200 flex items-center justify-center transition-all opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 shadow-sm cursor-pointer"
                    aria-label="Remove favorite"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
