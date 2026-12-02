import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/security/middleware';
import { gvDb } from '../../../../lib/database';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = requireAuth(req);
    if (errorResponse) return errorResponse;

    const favoriteGames = gvDb.getFavoriteGames(user!.userId);
    const favorites = gvDb.getFavoritesByUser(user!.userId);

    return NextResponse.json({
      success: true,
      favorites,
      games: favoriteGames,
      count: favoriteGames.length,
    });
  } catch (err: any) {
    console.error('Error fetching favorites:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = requireAuth(req);
    if (errorResponse) return errorResponse;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }
    const { gameId } = body as { gameId?: unknown };

    if (!gameId || typeof gameId !== 'string' || !gameId.trim() || gameId.length > 128) {
      return NextResponse.json({ error: 'Valid gameId string is required.' }, { status: 400 });
    }

    const cleanId = gameId.trim();
    const game = gvDb.getGameById(cleanId) || gvDb.getGameBySlug(cleanId);
    if (!game || game.status !== 'PUBLISHED') {
      return NextResponse.json({ error: 'Game not found.' }, { status: 404 });
    }

    const favorite = gvDb.addFavorite(user!.userId, game.id);

    return NextResponse.json({
      success: true,
      favorited: true,
      favorite,
      gameId: game.id,
    });
  } catch (err: any) {
    console.error('Error adding favorite:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
