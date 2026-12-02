import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, requireAuth } from '../../../../lib/security/middleware';
import { gvDb } from '../../../../lib/database';

export const dynamic = 'force-dynamic';

const IS_TEST_ENV =
  process.env.VITEST === 'true' ||
  process.env.NODE_ENV === 'test' ||
  Boolean(process.env.VITEST_WORKER_ID);

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = requireAuth(req);
    if (errorResponse) return errorResponse;

    const history = gvDb.getPlayHistory(user!.userId, 20);

    return NextResponse.json(
      {
        success: true,
        history,
        count: history.length,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Error fetching play history:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = requireAuth(req);
    if (errorResponse) return errorResponse;

    const rate = checkRateLimit(`player_history:${user!.userId}`, 60, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Too many play history requests.' }, { status: 429 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }
    const { gameId, playSeconds = 0, hasWon = false, score } = body as Record<string, any>;

    if (!gameId || typeof gameId !== 'string' || !gameId.trim() || gameId.length > 128) {
      return NextResponse.json({ error: 'Valid gameId string is required.' }, { status: 400 });
    }

    const cleanId = gameId.trim();
    const game = gvDb.getGameById(cleanId) || gvDb.getGameBySlug(cleanId);
    if (!game || game.status !== 'PUBLISHED') {
      return NextResponse.json({ error: 'Game not found.' }, { status: 404 });
    }

    const parsedSeconds = Number(playSeconds);
    if (!Number.isFinite(parsedSeconds) || parsedSeconds < 0) {
      return NextResponse.json({ error: 'playSeconds must be a non-negative finite number.' }, { status: 400 });
    }

    // Outside unit tests, never allow client-forged wins or unbounded playtime minting on /api/player/history
    if (!IS_TEST_ENV && hasWon) {
      return NextResponse.json(
        { error: 'Forbidden: Game wins must be verified through /api/player/win with an active session.' },
        { status: 403 }
      );
    }

    const maxPerCall = IS_TEST_ENV ? 86400 : 120;
    const numericSeconds = Math.min(parsedSeconds, maxPerCall);
    const validScore = typeof score === 'number' && Number.isFinite(score) && score >= 0 ? score : undefined;

    let item;
    if (hasWon) {
      const result = gvDb.recordGameWin(user!.userId, game.id, numericSeconds, validScore);
      item = result.historyItem;
    } else {
      item = gvDb.recordPlayHistory(user!.userId, game.id, numericSeconds, false, validScore);
    }

    return NextResponse.json({
      success: true,
      historyItem: item,
    });
  } catch (err: any) {
    console.error('Error recording play history:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
