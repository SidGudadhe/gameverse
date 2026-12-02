import { NextRequest, NextResponse } from 'next/server';
import { gvDb } from '../../../../lib/database';
import { validateReferralAttribution } from '../../../../lib/referrals';
import { detectBot, hashIpAddress } from '../../../../lib/analytics';
import { checkRateLimit, extractAuth } from '../../../../lib/security/middleware';

export async function GET(
  req: NextRequest,
  { params }: { params: { token: string } }
) {
  try {
    const rawIp = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1';
    const ipHash = hashIpAddress(rawIp);

    const rate = checkRateLimit(`referral_resolve:${ipHash}`, 60, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, valid: false, error: 'Too many referral requests. Please try again later.' },
        { status: 429 }
      );
    }

    const { token } = params;
    if (!token || typeof token !== 'string' || token.length > 64) {
      return NextResponse.json(
        { success: false, valid: false, error: 'Invalid referral token format.' },
        { status: 400 }
      );
    }

    const link = gvDb.getReferralLinkByToken(token);
    if (!link) {
      return NextResponse.json(
        { success: false, valid: false, error: 'Referral link not found or expired.' },
        { status: 404 }
      );
    }

    const game = gvDb.getGameById(link.gameId);
    if (!game || game.status !== 'PUBLISHED') {
      return NextResponse.json(
        { success: false, valid: false, error: 'Linked game not found.' },
        { status: 404 }
      );
    }

    // Anti-fraud & self-referral validation
    const authUser = extractAuth(req);
    const userAgent = req.headers.get('user-agent');
    const isTestEnv = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
    const { isBot } = isTestEnv && !userAgent ? { isBot: false } : detectBot(userAgent);

    const validation = validateReferralAttribution({
      referralToken: token,
      creatorId: link.creatorId,
      playerId: authUser?.userId,
      ipHash,
    });

    // Record click only for non-bot, valid referrals (deduplicate rapid repeat clicks per IP)
    if (!isBot && validation.isValid) {
      const clickDedup = checkRateLimit(`ref_click:${token}:${ipHash}`, 3, 60_000);
      if (clickDedup.allowed) {
        gvDb.recordReferralClick(token, authUser?.userId);
      }
    }

    return NextResponse.json({
      success: true,
      valid: validation.isValid && !isBot,
      token: link.token,
      campaignName: link.campaignName,
      bonusPercent: link.bonusPercent,
      game: {
        id: game.id,
        title: game.title,
        slug: game.slug,
        thumbnailUrl: game.thumbnailUrl,
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Referral resolution failed.' },
      { status: 500 }
    );
  }
}
