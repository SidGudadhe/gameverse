'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Flame, Trophy, Sparkles, Clock, Gamepad2, Search } from 'lucide-react';
import { Game } from '@/types';
import GameCard from '@/components/GameCard';
import HeroCarousel from '@/components/HeroCarousel';
import CategoryNavChips, { CategoryNavItem } from '@/components/CategoryNavChips';

interface AllGamesCatalogProps {
  initialGames: Game[];
  categories: CategoryNavItem[];
}

type SortOption = 'popular' | 'trending' | 'top_rated' | 'newest';
type MainCategoryFilter = 'ALL' | 'VEG' | 'NON_VEG';

export default function AllGamesCatalog({ initialGames, categories }: AllGamesCatalogProps) {
  const [sortBy, setSortBy] = useState<SortOption>('trending');
  const [mainCategory, setMainCategory] = useState<MainCategoryFilter>('ALL');

  const featuredGames = useMemo(() => {
    const featured = initialGames.filter((g) => g.isFeatured);
    return featured.length > 0 ? featured : initialGames;
  }, [initialGames]);

  const filteredGames = useMemo(() => {
    const base =
      mainCategory === 'ALL'
        ? [...initialGames]
        : initialGames.filter((g) => (g.mainCategory || 'VEG') === mainCategory);

    if (sortBy === 'popular') {
      base.sort((a, b) => (b.totalPlays || 0) - (a.totalPlays || 0));
    } else if (sortBy === 'top_rated') {
      base.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    } else if (sortBy === 'newest') {
      base.sort(
        (a, b) =>
          new Date(b.publishedAt || b.createdAt).getTime() -
          new Date(a.publishedAt || a.createdAt).getTime()
      );
    } else {
      base.sort((a, b) => {
        const scoreA = (a.totalPlays || 0) * 0.5 + (a.rating || 0) * 1000;
        const scoreB = (b.totalPlays || 0) * 0.5 + (b.rating || 0) * 1000;
        return scoreB - scoreA;
      });
    }

    return base;
  }, [initialGames, mainCategory, sortBy]);

  const sortOptions: { id: SortOption; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'trending', label: 'Trending', icon: Flame },
    { id: 'popular', label: 'Most Played', icon: Trophy },
    { id: 'top_rated', label: 'Top Rated', icon: Sparkles },
    { id: 'newest', label: 'Newest', icon: Clock },
  ];

  return (
    <div className="space-y-5 min-w-0 max-w-full">
      {/* Compact All Games Directory Header Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 sm:px-5 sm:py-3.5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600 shrink-0">
            <Gamepad2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center flex-wrap gap-2">
              <h1 className="font-heading font-black text-lg sm:text-xl text-slate-900 tracking-tight">
                All Games
              </h1>
              <span className="text-[11px] font-mono font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">
                {filteredGames.length} {filteredGames.length === 1 ? 'Game' : 'Games'}
              </span>
              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                Play Free • No Login Required
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              Click any game to start playing instantly in your browser.
            </p>
          </div>
        </div>

        {/* Main Category Filter + Search Link */}
        <div className="flex items-center flex-wrap gap-1.5 shrink-0">
          {(
            [
              { id: 'ALL', label: 'All Games' },
              { id: 'VEG', label: '🟢 Veg' },
              { id: 'NON_VEG', label: '🔴 Non-Veg' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMainCategory(tab.id)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                mainCategory === tab.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
          <Link
            href="/search"
            prefetch={false}
            className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search</span>
          </Link>
        </div>
      </div>

      {/* Category Filter Chips */}
      <CategoryNavChips activeSlug="all" initialCategories={categories} mainCategory={mainCategory} />

      {/* Featured Spotlight (only shown when published games exist) */}
      {initialGames.length > 0 && <HeroCarousel featuredGames={featuredGames} />}

      {/* Sort Bar + All Games Grid */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-200 pb-2.5">
          <div className="min-w-0">
            <h2 className="font-heading font-black text-base sm:text-lg text-slate-900">
              All Playable Games
            </h2>
            <p className="text-[11px] text-slate-500">
              Browse every HTML5 &amp; WebGL release ready for instant play
            </p>
          </div>

          <div className="flex items-center flex-wrap gap-1.5 shrink-0">
            {sortOptions.map((opt) => {
              const Icon = opt.icon;
              const active = sortBy === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortBy(opt.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {initialGames.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 sm:p-10 text-center space-y-2.5 shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center mx-auto">
              <Gamepad2 className="w-6 h-6" />
            </div>
            <h3 className="font-heading font-black text-lg sm:text-xl text-slate-900">
              No Games Published Yet
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              There are currently 0 published games in the catalog. Once creators submit and publish HTML5 or WebGL builds in Developer Studio, they will appear right here for instant play without login.
            </p>
          </div>
        ) : filteredGames.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3 shadow-xs">
            <p className="text-sm font-semibold text-slate-700">
              No games found for this category filter.
            </p>
            <button
              type="button"
              onClick={() => setMainCategory('ALL')}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
            >
              Show All Games
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {filteredGames.map((game) => (
              <GameCard key={game.id} game={game} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
