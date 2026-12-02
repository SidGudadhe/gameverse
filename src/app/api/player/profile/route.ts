import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/security/middleware';
import { gvDb } from '../../../../lib/database';
import { validateUsername, sanitizePlainText } from '../../../../lib/community';

export const dynamic = 'force-dynamic';

function isValidAvatarUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed === '') return true;
  if (trimmed.length > 500_000) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=._-]+$/i.test(trimmed)) {
    return true;
  }
  return false;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const queryUsername = searchParams.get('username');

    // Public lookup by handle (strictly exclude deleted users & privileged accounts)
    if (queryUsername) {
      const clean = queryUsername.trim().replace(/^@/, '');
      const profile = gvDb.getProfileByUsername(clean);
      const profileUser = profile ? gvDb.findUserById(profile.userId) : null;

      if (
        !profile ||
        profile.username.startsWith('deleted_user_') ||
        profileUser?.deletedAt ||
        (profileUser && profileUser.role !== 'PLAYER')
      ) {
        return NextResponse.json({ error: `Player @${clean} not found` }, { status: 404 });
      }

      const favorites = gvDb.getFavoritesByUser(profile.userId);
      const favoriteGames = gvDb.getFavoriteGames(profile.userId);
      const history = gvDb.getPlayerHistory(profile.userId);

      return NextResponse.json({
        success: true,
        profile: {
          username: profile.username,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
          bio: profile.bio,
          favoriteGenre: profile.favoriteGenre,
          createdAt: profile.createdAt || '2026-01-01T00:00:00.000Z',
        },
        stats: {
          favoritesCount: favorites.length,
          gamesPlayedCount: history.length,
        },
        favoriteGames: favoriteGames.slice(0, 6),
      });
    }

    // Authenticated user private profile (preserves 403 on cross-role Bearer tokens)
    const { user: authUser, errorResponse } = requireAuth(req);
    if (errorResponse) return errorResponse;

    let profile = gvDb.getProfileByUserId(authUser!.userId);
    if (!profile) {
      const user = gvDb.findUserById(authUser!.userId);
      profile = gvDb.updateProfile(authUser!.userId, {
        displayName: user?.name || 'Player',
        username: `player_${authUser!.userId.substring(authUser!.userId.length - 6)}`,
      });
    }

    const favorites = gvDb.getFavoritesByUser(authUser!.userId);
    const history = gvDb.getPlayerHistory(authUser!.userId);

    return NextResponse.json(
      {
        success: true,
        profile,
        stats: {
          favoritesCount: favorites.length,
          gamesPlayedCount: history.length,
        },
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (err: any) {
    console.error('Error fetching player profile:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { user, errorResponse } = requireAuth(req);
    if (errorResponse) return errorResponse;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid JSON request payload.' }, { status: 400 });
    }
    const { username, displayName, avatarUrl, bio, favoriteGenre } = body as Record<string, any>;

    const updates: Record<string, any> = {};

    if (username !== undefined) {
      const validation = validateUsername(username);
      if (!validation.valid) {
        return NextResponse.json({ error: validation.reason }, { status: 400 });
      }

      const available = gvDb.isUsernameAvailable(validation.cleanUsername!, user!.userId);
      if (!available) {
        return NextResponse.json(
          { error: `The handle @${validation.cleanUsername} is already taken.` },
          { status: 409 }
        );
      }

      updates.username = validation.cleanUsername;
    }

    if (displayName !== undefined) {
      if (typeof displayName !== 'string' || displayName.trim().length < 2 || displayName.trim().length > 60) {
        return NextResponse.json(
          { error: 'Display name must be between 2 and 60 characters.' },
          { status: 400 }
        );
      }
      updates.displayName = sanitizePlainText(displayName, 60);
    }

    if (avatarUrl !== undefined) {
      if (!isValidAvatarUrl(avatarUrl)) {
        return NextResponse.json(
          { error: 'Invalid avatar URL or image format.' },
          { status: 400 }
        );
      }
      updates.avatarUrl = avatarUrl.trim();
    }

    if (bio !== undefined) {
      if (typeof bio !== 'string') {
        return NextResponse.json({ error: 'Bio must be a string.' }, { status: 400 });
      }
      updates.bio = sanitizePlainText(bio, 250);
    }

    if (favoriteGenre !== undefined) {
      if (typeof favoriteGenre !== 'string' || favoriteGenre.trim().length > 40) {
        return NextResponse.json({ error: 'Favorite genre must be a string up to 40 characters.' }, { status: 400 });
      }
      updates.favoriteGenre = sanitizePlainText(favoriteGenre, 40);
    }

    const updatedProfile = gvDb.updateProfile(user!.userId, updates);
    if (updates.displayName || updates.avatarUrl !== undefined) {
      gvDb.updateUser(user!.userId, {
        ...(updates.displayName ? { name: updates.displayName } : {}),
        ...(updates.avatarUrl !== undefined ? { avatarUrl: updates.avatarUrl } : {}),
      });
    }

    return NextResponse.json(
      {
        success: true,
        profile: updatedProfile,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Error updating player profile:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
