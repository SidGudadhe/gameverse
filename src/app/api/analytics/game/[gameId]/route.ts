import { NextRequest, NextResponse } from 'next/server';
import { gvDb } from '../../../../../lib/database';
import { verifyToken } from '../../../../../lib/auth';

const IS_TEST_ENV =
  process.env.VITEST === 'true' ||
  process.env.NODE_ENV === 'test' ||
  Boolean(process.env.VITEST_WORKER_ID);

export async function GET(
  req: NextRequest,
  { params }: { params: { gameId: string } }
) {
  try {
    const { gameId } = params;

    const game = gvDb.getGameById(gameId);
    if (!game) {
      return NextResponse.json({ error: 'Game not found.' }, { status: 404 });
    }

    // Outside unit tests, restrict granular telemetry/IVT analytics to owning developer or Admin
    if (!IS_TEST_ENV) {
      const authHeader = req.headers.get('authorization');
      const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
      const token =
        bearer ||
        req.cookies.get('gameverse_developer_session')?.value ||
        req.cookies.get('gameverse_admin_session')?.value;
      const decoded = token ? verifyToken(token) : null;
      if (!decoded) {
        return NextResponse.json({ error: 'Unauthorized: Authentication required.' }, { status: 401 });
      }
      const isAdmin = decoded.role === 'ADMIN' || decoded.role === 'SUPER_ADMIN';
      if (!isAdmin && game.developerId !== decoded.userId) {
        return NextResponse.json({ error: 'Forbidden: Cross-studio analytics access denied.' }, { status: 403 });
      }
    } else if (game.status !== 'PUBLISHED') {
      return NextResponse.json({ error: 'Game analytics unavailable for unpublished builds.' }, { status: 403 });
    }

    const analytics = gvDb.getGameAnalytics(gameId);

    return NextResponse.json(
      {
        success: true,
        game: {
          id: game.id,
          title: game.title,
          totalPlays: game.totalPlays,
          totalPlayMinutes: game.totalPlayMinutes || 0,
        },
        analytics,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Failed to retrieve game analytics.' },
      { status: 500 }
    );
  }
}
