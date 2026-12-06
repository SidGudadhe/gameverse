import React from 'react';
import { gvDb } from '@/lib/database';
import AllGamesCatalog from '@/components/AllGamesCatalog';
import WebAdBanner from '@/components/ads/WebAdBanner';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const allGames = gvDb.getGames({ status: 'PUBLISHED' });
  const categories = gvDb.getCategories();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-8 space-y-6">
      <WebAdBanner placement="HOMEPAGE_TOP" />

      <AllGamesCatalog initialGames={allGames} categories={categories} />

      {allGames.length > 0 && (
        <div className="pt-4 border-t border-slate-200">
          <WebAdBanner placement="HOMEPAGE_MIDDLE_NATIVE" />
        </div>
      )}
    </div>
  );
}
