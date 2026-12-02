import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '../../../../lib/security/middleware';
import { gvDb } from '../../../../lib/database';
import { getCreatorPayoutSummary } from '../../../../lib/ledger';
import { isInGameAdFormat } from '../../../../lib/ads';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = requireRole(req, 'DEVELOPER');
    if (errorResponse) return errorResponse;

    const creatorId = user!.userId;
    const summary = getCreatorPayoutSummary(creatorId);
    const records = gvDb.getFinancialRecords({ creatorId });
    const settings = gvDb.getDeveloperSettings(creatorId);
    const games = gvDb.getGames({ developerId: creatorId });
    const impressions = gvDb
      .getAdImpressions({ creatorId })
      .filter((imp) => !imp.isIvt && imp.completed && isInGameAdFormat(imp.format));

    const now = new Date();
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    // Filter revenue-generating / non-rejected records for accurate timeframe totals (zero fake fallbacks)
    const activeRevenueRecords = records.filter(
      (r) => r.status !== 'REJECT' && r.status !== 'REJECTED'
    );
    const sumSince = (since: Date) =>
      Math.round(
        activeRevenueRecords
          .filter((r) => new Date((r as any).periodEnd || r.createdAt || now) >= since)
          .reduce((acc, r) => acc + (r.creatorShare || 0), 0) * 100
      ) / 100;

    // Live impression-level breakdown (50% profit share of net in-game ad revenue)
    const impressionGross = Math.round(impressions.reduce((s, i) => s + (i.grossRevenue || 0), 0) * 100) / 100;
    const impressionNet = Math.round(impressions.reduce((s, i) => s + (i.netRevenue || 0), 0) * 100) / 100;
    const impressionDeductions = Math.round((impressionGross - impressionNet) * 100) / 100;
    const impressionCreatorShare = Math.round(impressionNet * 0.5 * 100) / 100;

    const isPayoutOrWithdrawalEntry = (r: (typeof activeRevenueRecords)[number]) =>
      r.recordType === 'WITHDRAWAL' || Boolean(r.payoutReference);

    const ledgerTotals = activeRevenueRecords.reduce(
      (acc, r) => {
        if (isPayoutOrWithdrawalEntry(r)) {
          // Withdrawal/disbursement entries store only the disbursed 50% creatorShare;
          // reconstruct the underlying 100% net pool and 10% network fee so summary totals stay balanced.
          const share = r.creatorShare || 0;
          const underlyingNet = Math.round(share * 2 * 100) / 100;
          const underlyingGross = Math.round((underlyingNet / 0.9) * 100) / 100;
          const underlyingDeductions = Math.round((underlyingGross - underlyingNet) * 100) / 100;
          return {
            gross: acc.gross + underlyingGross,
            deductions: acc.deductions + underlyingDeductions,
            net: acc.net + underlyingNet,
          };
        }
        return {
          gross: acc.gross + (r.grossRevenue || 0),
          deductions: acc.deductions + (r.deductions || 0),
          net: acc.net + (r.netRevenue || 0),
        };
      },
      { gross: 0, deductions: 0, net: 0 }
    );

    const ledgerGross = Math.round(ledgerTotals.gross * 100) / 100;
    const ledgerDeductions = Math.round(ledgerTotals.deductions * 100) / 100;
    const ledgerNet = Math.round(ledgerTotals.net * 100) / 100;
    const ledgerCreatorShare = Math.round((summary.lifetimeEarnings + summary.estimatedBalance) * 100) / 100;

    // Format-level breakdown strictly from real in-game ad impressions + active ledger share
    const byFormat = {
      REWARDED: impressions.filter((i) => i.format === 'REWARDED' || i.format === 'BONUS_REWARD').length,
      PREROLL_INTERSTITIAL: impressions.filter((i) => i.format === 'PREROLL' || i.format === 'INTERSTITIAL').length,
      BANNER: impressions.filter((i) => i.format === 'BANNER').length,
    };

    const perGameStats = games.map((g) => {
      const gameRecs = activeRevenueRecords.filter((r) => r.gameId === g.id);
      const gameImps = impressions.filter((i) => i.gameId === g.id);
      const gameGross =
        gameRecs.length > 0
          ? gameRecs.reduce((s, r) => s + (r.grossRevenue || 0), 0)
          : gameImps.reduce((s, i) => s + (i.grossRevenue || 0), 0);
      const gameNet =
        gameRecs.length > 0
          ? gameRecs.reduce((s, r) => s + (r.netRevenue || 0), 0)
          : gameImps.reduce((s, i) => s + (i.netRevenue || 0), 0);
      const gameShare =
        gameRecs.length > 0
          ? gameRecs.reduce((s, r) => s + (r.creatorShare || 0), 0)
          : gameNet * 0.5;
      return {
        gameId: g.id,
        title: g.title,
        status: g.status,
        impressions: gameImps.length,
        grossRevenue: Math.round(gameGross * 100) / 100,
        netRevenue: Math.round(gameNet * 100) / 100,
        creatorProfit50Pct: Math.round(gameShare * 100) / 100,
      };
    });

    return NextResponse.json({
      success: true,
      currency: settings.currency || 'INR',
      shareRatePercent: 50,
      summary,
      timeframeRevenue: {
        day: sumSince(oneDayAgo),
        month: sumSince(thirtyDaysAgo),
        year: sumSince(startOfYear),
        total: Math.round((summary.lifetimeEarnings + summary.estimatedBalance) * 100) / 100,
      },
      inGameAdStats: {
        grossRevenue: ledgerGross || impressionGross,
        platformDeductions: ledgerDeductions || impressionDeductions,
        netAdRevenue: ledgerNet || impressionNet,
        developerShare: ledgerCreatorShare || impressionCreatorShare,
        verifiedImpressions: impressions.length,
        byFormat,
      },
      perGameStats,
      records,
      settings,
    });
  } catch (err: any) {
    console.error('Error fetching creator payouts:', err);
    return NextResponse.json(
      { error: 'Failed to fetch payouts.' },
      { status: 500 }
    );
  }
}
