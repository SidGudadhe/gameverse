import { NextRequest, NextResponse } from 'next/server';
import { gvDb } from '../../../../lib/database';
import { AdFormat } from '../../../../types';
import { calculateAdRevenue, AD_CONFIG } from '../../../../lib/ads';
import { detectBot, hashIpAddress } from '../../../../lib/analytics';
import { checkRateLimit, extractAuth } from '../../../../lib/security/middleware';
import { validateReferralAttribution } from '../../../../lib/referrals';

export async function POST(req: NextRequest) {
  try {
    const rawIp = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1';
    const ipHash = hashIpAddress(rawIp);

    const rate = checkRateLimit(`ad_impression:${ipHash}`, 90, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Ad impression rate limit exceeded.' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { error: 'Invalid JSON request payload' },
        { status: 400 }
      );
    }

    const {
      gameId,
      sessionToken,
      format,
      durationSeconds = 0,
      completed = true,
      clicked = false,
      referralToken,
    } = body as Record<string, any>;

    if (!gameId || typeof gameId !== 'string' || !sessionToken || typeof sessionToken !== 'string' || !format || typeof format !== 'string') {
      return NextResponse.json(
        { error: 'Missing required fields: gameId, sessionToken, and format are required' },
        { status: 400 }
      );
    }

    if (!['PREROLL', 'INTERSTITIAL', 'REWARDED', 'BONUS_REWARD', 'BANNER', 'NATIVE', 'DISPLAY', 'SPONSORED_LISTING'].includes(format)) {
      return NextResponse.json(
        { error: 'Invalid ad format. Must be a valid platform ad format' },
        { status: 400 }
      );
    }

    // Verify game exists and is published
    const game = gvDb.findGameById(gameId);
    if (!game || game.status !== 'PUBLISHED') {
      return NextResponse.json({ error: 'Game not found' }, { status: 404 });
    }

    // Prevent impression replay flooding per session + format
    const recent = gvDb.getRecentAdImpression(sessionToken, format as AdFormat);
    if (recent) {
      if (format === 'PREROLL') {
        return NextResponse.json(
          { error: 'Duplicate preroll ad impression rejected for this session.' },
          { status: 429 }
        );
      }
      const elapsedSec = Math.floor((Date.now() - new Date(recent.createdAt).getTime()) / 1000);
      if (elapsedSec < AD_CONFIG.REWARDED_COOLDOWN_SECONDS) {
        return NextResponse.json(
          { error: 'Ad impression cooldown active for this session.' },
          { status: 429 }
        );
      }
    }

    const creatorId = game.developerId;

    // Detect IVT / Bots
    const userAgent = req.headers.get('user-agent');
    const { isBot } = detectBot(userAgent);

    const parsedDuration = typeof durationSeconds === 'number' ? durationSeconds : Number(durationSeconds);
    const safeDuration = Number.isFinite(parsedDuration) ? Math.max(0, Math.min(3600, parsedDuration)) : 0;

    // Validate completion criteria: duration must be >= MIN_VIEW_DURATION_SECONDS (3s)
    const isDurationValid = safeDuration >= AD_CONFIG.MIN_VIEW_DURATION_SECONDS;
    const isCompleted = Boolean(completed) && isDurationValid;

    // Check referral attribution with anti-self-referral validation
    const authUser = extractAuth(req);
    let isReferral = false;
    let verifiedReferralToken: string | undefined;
    if (typeof referralToken === 'string' && referralToken.trim()) {
      const refLink = gvDb.getReferralLinkByToken(referralToken.trim());
      if (refLink && refLink.creatorId === creatorId && refLink.gameId === game.id) {
        const attrCheck = validateReferralAttribution({
          referralToken: refLink.token,
          creatorId,
          playerId: authUser?.userId,
          ipHash,
        });
        if (attrCheck.isValid) {
          isReferral = true;
          verifiedReferralToken = refLink.token;
        }
      }
    }

    // Calculate revenue split
    const isNonBillable = isBot || !isCompleted;
    const revenue = calculateAdRevenue(format as AdFormat, isReferral, isNonBillable);

    // Persist impression in database
    const impression = gvDb.createAdImpression({
      gameId: game.id,
      creatorId,
      sessionToken,
      format: format as AdFormat,
      durationSeconds: safeDuration,
      completed: isCompleted,
      clicked: Boolean(clicked),
      isIvt: isBot,
      grossRevenue: revenue.grossRevenue,
      networkDeduction: revenue.networkDeduction,
      netRevenue: revenue.netRevenue,
      creatorShareRate: revenue.creatorShareRate,
      creatorShareAmount: revenue.creatorShareAmount,
      referralToken: verifiedReferralToken,
    });

    return NextResponse.json({
      success: true,
      impression,
      billable: !isNonBillable,
      metrics: {
        format,
        durationSeconds: safeDuration,
        completed: isCompleted,
        isIvt: isBot,
        creatorShareAmount: revenue.creatorShareAmount,
      },
    });
  } catch (error: any) {
    console.error('Error recording ad impression:', error);
    return NextResponse.json(
      { error: 'Internal server error recording ad impression' },
      { status: 500 }
    );
  }
}
