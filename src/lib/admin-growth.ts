import { gvDb } from '@/lib/database';
import { Game, GameReview } from '@/types';

export type GrowthTier = 'LOW' | 'MODERATE' | 'HIGH';

export interface AdminGameGrowthMetrics {
  growthScore: number;
  growthTier: GrowthTier;
  totalPlays: number;
  sessionsCount: number;
  totalPlayMinutes: number;
  favoritesCount: number;
  averageRating: number;
  reviewsCount: number;
  badReviewsCount: number;
  hasBadReviews: boolean;
}

export function getGameGrowthAndReviews(game: Game): {
  growth: AdminGameGrowthMetrics;
  playerReviews: GameReview[];
} {
  const totalPlays = game.totalPlays || 0;
  const validSessions = gvDb
    .getSessionsByGameId(game.id)
    .filter((s) => !s.isIvt);
  const sessionsCount = validSessions.length;

  const computedMinutes =
    Math.round(
      (validSessions.reduce((sum, s) => sum + (s.activeSeconds || 0), 0) / 60) *
        10
    ) / 10;
  const totalPlayMinutes = Math.max(game.totalPlayMinutes || 0, computedMinutes);

  const favoritesCount = (gvDb.state.favorites || []).filter(
    (f) => f.gameId === game.id
  ).length;

  const rawReviews = gvDb.getReviewsByGame(game.id);
  const reviewsCount = rawReviews.length;
  const averageRating =
    reviewsCount > 0
      ? Math.round(
          (rawReviews.reduce((sum, r) => sum + r.rating, 0) / reviewsCount) *
            10
        ) / 10
      : game.rating || 0;

  const badReviewsCount = rawReviews.filter((r) => r.rating <= 2).length;
  const hasBadReviews =
    badReviewsCount > 0 || (averageRating > 0 && averageRating < 3.0);

  // Surface low-star / bad reviews first inside Admin inspection panels, then newest
  const playerReviews = [...rawReviews].sort((a, b) => {
    const aIsBad = a.rating <= 2 ? 1 : 0;
    const bIsBad = b.rating <= 2 ? 1 : 0;
    if (aIsBad !== bIsBad) return bIsBad - aIsBad;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  // Transparent composite score led by real play volume and engagement
  const growthScore =
    totalPlays +
    sessionsCount * 10 +
    Math.round(totalPlayMinutes) +
    reviewsCount * 5 +
    favoritesCount * 3;

  const growthTier: GrowthTier =
    growthScore < 5000 ? 'LOW' : growthScore < 10000 ? 'MODERATE' : 'HIGH';

  return {
    growth: {
      growthScore,
      growthTier,
      totalPlays,
      sessionsCount,
      totalPlayMinutes,
      favoritesCount,
      averageRating,
      reviewsCount,
      badReviewsCount,
      hasBadReviews,
    },
    playerReviews,
  };
}

/**
 * Published Live comparator:
 * 1) Games with bad reviews appear FIRST on top (most bad reviews / lowest rating first)
 * 2) Remaining games (and ties) sort ascending by growthScore (lowest growth on top -> highest at bottom)
 */
export function comparePublishedGamesPriority(
  a: { gameTitle?: string; growth?: AdminGameGrowthMetrics | null },
  b: { gameTitle?: string; growth?: AdminGameGrowthMetrics | null }
): number {
  const aHasBad = Boolean(a.growth?.hasBadReviews);
  const bHasBad = Boolean(b.growth?.hasBadReviews);
  if (aHasBad !== bHasBad) return aHasBad ? -1 : 1;

  if (aHasBad && bHasBad) {
    const badCountDiff =
      (b.growth?.badReviewsCount || 0) - (a.growth?.badReviewsCount || 0);
    if (badCountDiff !== 0) return badCountDiff;

    const ratingDiff =
      (a.growth?.averageRating || 0) - (b.growth?.averageRating || 0);
    if (ratingDiff !== 0) return ratingDiff;
  }

  const scoreDiff =
    (a.growth?.growthScore || 0) - (b.growth?.growthScore || 0);
  if (scoreDiff !== 0) return scoreDiff;

  const playDiff = (a.growth?.totalPlays || 0) - (b.growth?.totalPlays || 0);
  if (playDiff !== 0) return playDiff;

  return String(a.gameTitle || '').localeCompare(String(b.gameTitle || ''));
}
