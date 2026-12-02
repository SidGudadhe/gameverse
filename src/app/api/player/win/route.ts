import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, requireAuth } from '../../../../lib/security/middleware';
import { gvDb } from '../../../../lib/database';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = requireAuth(req);
    if (errorResponse) return errorResponse;

    const totalWins = gvDb.getPlayerTotalWins(user!.userId, 5);
    const allWins = gvDb.getPlayerGameWins(user!.userId);

    return NextResponse.json(
      {
        success: true,
        totalWins,
        totalWinnings: totalWins,
        minPlayMinutesRequired: 5,
        wins: allWins,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Error fetching player game wins:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = requireAuth(req);
    if (errorResponse) return errorResponse;

    const rate = checkRateLimit(`player_win:${user!.userId}`, 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Too many win submission requests.' }, { status: 429 });
    }

    const userAgent = req.headers.get('user-agent') || '';
    const rawIp = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1';

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }
    const { gameId, sessionToken, playSeconds = 0, score } = body as Record<string, any>;

    if (!gameId || typeof gameId !== 'string' || !gameId.trim() || gameId.length > 128) {
      return NextResponse.json({ error: 'Valid gameId string is required.' }, { status: 400 });
    }

    const cleanId = gameId.trim();
    const game = gvDb.getGameById(cleanId) || gvDb.getGameBySlug(cleanId);
    if (!game || game.status !== 'PUBLISHED') {
      return NextResponse.json({ error: 'Game not found.' }, { status: 404 });
    }

    const validScore = typeof score === 'number' && Number.isFinite(score) && score >= 0 ? score : undefined;
    const validPlaySeconds = typeof playSeconds === 'number' && Number.isFinite(playSeconds) && playSeconds >= 0 ? playSeconds : 0;

    // Enterprise Backend Anti-Cheat & Anti-Bot Verification
    const verification = gvDb.verifyAndRecordSessionWin({
      userId: user!.userId,
      gameId: game.id,
      sessionToken: typeof sessionToken === 'string' ? sessionToken : undefined,
      score: validScore,
      userAgent,
      ip: rawIp,
      playSeconds: validPlaySeconds,
    });

    if (!verification.success) {
      let status = 400;
      if (
        verification.code === 'BOT_DETECTED' ||
        verification.code === 'IVT_DETECTED' ||
        verification.code === 'PLAYER_MISMATCH' ||
        verification.code === 'TIME_WARP'
      ) {
        status = 403;
      } else if (verification.code === 'REPLAY_CLAIM') {
        status = 409;
      } else if (verification.code === 'WIN_COOLDOWN') {
        status = 429;
      }

      return NextResponse.json(
        {
          error: verification.error || 'Win verification failed.',
          code: verification.code,
          isQualified: false,
          totalWins: verification.totalWins,
          totalWinnings: verification.totalWins,
        },
        { status }
      );
    }

    return NextResponse.json({
      success: true,
      isQualified: verification.isQualified,
      message: verification.message,
      win: verification.win,
      totalWins: verification.totalWins,
      totalWinnings: verification.totalWins,
      verifiedActiveSeconds: verification.activeSeconds,
    });
  } catch (err: any) {
    console.error('Error recording game win:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
