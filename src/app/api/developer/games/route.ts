import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/security/middleware';
import { gvDb } from '@/lib/database';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = requireRole(req, 'DEVELOPER');
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status') || undefined;
  const search = searchParams.get('search') || undefined;

  // Strict tenant isolation: only return games belonging to this developer
  const rawGames = gvDb.getGames({
    developerId: user!.userId,
    status,
    search,
  });

  const origin = req.nextUrl.origin || 'http://localhost:3000';
  const financialRecords = gvDb.getFinancialRecordsByCreator(user!.userId) || [];

  // Enrich each game with separate metrics: playtime, earnings, performance, direct link
  const enrichedGames = rawGames.map((game) => {
    // Total play minutes strictly from recorded game field or verified session telemetry (zero synthetic multipliers)
    const sessions = gvDb.getSessionsByGameId(game.id).filter((s) => !s.isIvt);
    const sessionPlayMinutes =
      Math.round((sessions.reduce((sum, s) => sum + (s.activeSeconds || 0), 0) / 60) * 10) / 10;
    const totalPlayMinutes =
      typeof (game as any).totalPlayMinutes === 'number'
        ? (game as any).totalPlayMinutes
        : sessionPlayMinutes;
    const playtimeHours = Math.round((totalPlayMinutes / 60) * 10) / 10;

    // Calculate game-specific in-game ad earnings strictly from financial records or verified ad impressions
    const gameRecords = financialRecords.filter((r) => r.gameId === game.id);
    let gameEarnings = gameRecords.reduce((sum, r) => sum + (r.creatorShare || 0), 0);
    if (gameEarnings === 0) {
      const adStats = gvDb.getAdStats(game.id, user!.userId);
      if (adStats && adStats.creatorEarnings > 0) {
        gameEarnings = Math.round(adStats.creatorEarnings * 100) / 100;
      }
    }

    const totalPlaysCount = game.totalPlays || 0;
    const avgEarningPerPlay =
      totalPlaysCount > 0 ? Math.round((gameEarnings / totalPlaysCount) * 10000) / 10000 : 0;

    const directPath = `/game/${game.slug}`;
    const directFullUrl = `${origin}${directPath}`;

    // Performance index strictly from verified rating (no fake 4.5 default on unrated titles)
    const ratingScore = Number(game.rating || 0);
    const performanceTier =
      ratingScore === 0
        ? 'NEW'
        : ratingScore >= 4.7
        ? 'EXCELLENT'
        : ratingScore >= 4.0
        ? 'HIGH_PERFORMER'
        : 'STEADY';

    const versionCount = gvDb.getVersionsByGameId(game.id).length;

    return {
      ...game,
      totalPlayMinutes,
      playtimeHours,
      earnings: gameEarnings,
      avgEarningPerPlay,
      performanceTier,
      versionCount,
      directPath,
      directFullUrl,
    };
  });

  const totalCatalogEarnings =
    Math.round(enrichedGames.reduce((sum, g) => sum + (g.earnings || 0), 0) * 100) / 100;
  const averageRevenueOfGame =
    enrichedGames.length > 0
      ? Math.round((totalCatalogEarnings / enrichedGames.length) * 100) / 100
      : 0;

  return NextResponse.json({
    success: true,
    count: enrichedGames.length,
    averageRevenueOfGame,
    totalCatalogEarnings,
    games: enrichedGames,
    data: enrichedGames,
  });
}
