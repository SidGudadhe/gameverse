import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '../../../../lib/security/middleware';
import { gvDb } from '../../../../lib/database';
import { generateReferralToken, generateSocialShareLinks } from '../../../../lib/referrals';

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = requireRole(req, 'DEVELOPER');
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(req.url);
    const gameIdFilter = searchParams.get('gameId');

    const devGames = gvDb.getGames({ developerId: user!.userId });
    const devGameIds = new Set(devGames.map((g) => g.id));

    if (gameIdFilter && !devGameIds.has(gameIdFilter)) {
      return NextResponse.json({ error: 'Forbidden: Game not owned.' }, { status: 403 });
    }

    let links = gvDb.getReferralLinksByCreator(user!.userId);
    if (gameIdFilter) {
      links = links.filter((l) => l.gameId === gameIdFilter);
    }

    // Attach game title and share URLs to each link
    const enriched = links.map((l) => {
      const game = devGames.find((g) => g.id === l.gameId);
      const shareUrls = game
        ? generateSocialShareLinks(game.title, game.slug, l.token)
        : null;

      return {
        ...l,
        gameTitle: game?.title || 'Unknown Game',
        gameSlug: game?.slug || '',
        shareUrls,
      };
    });

    return NextResponse.json({
      success: true,
      count: enriched.length,
      data: enriched,
    });
  } catch {
    return NextResponse.json(
      { error: 'Failed to fetch referral campaigns.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = requireRole(req, 'DEVELOPER');
    if (errorResponse) return errorResponse;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
    }
    const { gameId, campaignName = 'Promotion Campaign', bonusPercent = 20 } = body as Record<string, any>;

    if (!gameId || typeof gameId !== 'string') {
      return NextResponse.json({ error: 'gameId is required.' }, { status: 400 });
    }

    // Check game ownership (tenant isolation) & published status
    const game = gvDb.getGameById(gameId);
    if (!game || game.developerId !== user!.userId) {
      return NextResponse.json(
        { error: 'Forbidden: You do not own this game.' },
        { status: 403 }
      );
    }
    if (game.status !== 'PUBLISHED') {
      return NextResponse.json(
        { error: 'Referral campaigns can only be created for published games.' },
        { status: 400 }
      );
    }

    const safeCampaignName =
      typeof campaignName === 'string' && campaignName.trim()
        ? campaignName.trim().replace(/[<>]/g, '').slice(0, 80)
        : 'Promotion Campaign';
    const rawBonus = typeof bonusPercent === 'number' && Number.isFinite(bonusPercent) ? bonusPercent : 20;
    const safeBonusPercent = Math.max(0, Math.min(20, rawBonus));

    const token = generateReferralToken(game.slug);

    const link = gvDb.createReferralLink({
      gameId,
      creatorId: user!.userId,
      campaignName: safeCampaignName,
      bonusPercent: safeBonusPercent,
      customToken: token,
    });

    const shareUrls = generateSocialShareLinks(game.title, game.slug, link.token);

    return NextResponse.json({
      success: true,
      link: {
        ...link,
        gameTitle: game.title,
        gameSlug: game.slug,
        shareUrls,
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Failed to create referral campaign.' },
      { status: 500 }
    );
  }
}
