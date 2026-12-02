import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/security/middleware';
import { sanitizeSafeUrl } from '@/lib/security';
import { sanitizePlainText } from '@/lib/community';
import { gvDb } from '@/lib/database';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { user, errorResponse } = requireRole(req, 'DEVELOPER');
    if (errorResponse) return errorResponse;
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });

    const game = gvDb.getGameById(params.id) || gvDb.getGameBySlug(params.id);
    if (!game) {
      return NextResponse.json({ success: false, error: 'Game not found.' }, { status: 404 });
    }

    if (game.developerId !== user.userId && user.role !== 'ADMIN') {
      return NextResponse.json({ success: false, error: 'Access denied.' }, { status: 403 });
    }

    const versions = gvDb.getVersionsByGameId(game.id);
    const storageMetrics = gvDb.getStorageMetrics(game.id);

    return NextResponse.json({
      success: true,
      game,
      versionsCount: versions.length,
      currentVersion: versions.find((v) => v.id === game.currentVersionId) || null,
      storageMetrics,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to fetch game.' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { user, errorResponse } = requireRole(req, 'DEVELOPER');
    if (errorResponse) return errorResponse;
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });

    const game = gvDb.getGameById(params.id) || gvDb.getGameBySlug(params.id);
    if (!game) {
      return NextResponse.json({ success: false, error: 'Game not found.' }, { status: 404 });
    }

    if (game.developerId !== user.userId && user.role !== 'ADMIN') {
      return NextResponse.json({ success: false, error: 'Access denied.' }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
    }

    const {
      title,
      shortDescription,
      fullDescription,
      controlsGuide,
      orientation,
      thumbnailUrl,
      bannerUrl,
      categoryId,
      categoryName,
    } = body as Record<string, any>;

    const updates: Partial<typeof game> = {};
    if (title !== undefined) {
      const cleanTitle = sanitizePlainText(title, 100);
      if (cleanTitle.length < 3) {
        return NextResponse.json({ success: false, error: 'Title must be at least 3 characters.' }, { status: 400 });
      }
      updates.title = cleanTitle;
    }
    if (shortDescription !== undefined) {
      updates.shortDescription = sanitizePlainText(shortDescription, 300);
    }
    if (fullDescription !== undefined) {
      updates.fullDescription = sanitizePlainText(fullDescription, 5000);
    }
    if (controlsGuide !== undefined) {
      updates.controlsGuide = sanitizePlainText(controlsGuide, 1000);
    }
    if (orientation !== undefined) {
      if (!['LANDSCAPE', 'PORTRAIT', 'RESPONSIVE'].includes(orientation)) {
        return NextResponse.json({ success: false, error: 'Invalid orientation value.' }, { status: 400 });
      }
      updates.orientation = orientation;
    }
    if (thumbnailUrl !== undefined) {
      const cleanThumb = sanitizeSafeUrl(thumbnailUrl, { allowRelative: true });
      if (cleanThumb === null) {
        return NextResponse.json({ success: false, error: 'Invalid thumbnail URL.' }, { status: 400 });
      }
      if (cleanThumb) updates.thumbnailUrl = cleanThumb;
    }
    if (bannerUrl !== undefined) {
      const cleanBanner = sanitizeSafeUrl(bannerUrl, { allowRelative: true });
      if (cleanBanner === null) {
        return NextResponse.json({ success: false, error: 'Invalid banner URL.' }, { status: 400 });
      }
      if (cleanBanner) updates.bannerUrl = cleanBanner;
    }
    if (categoryId !== undefined && typeof categoryId === 'string') {
      updates.categoryId = sanitizePlainText(categoryId, 60);
    }
    if (categoryName !== undefined && typeof categoryName === 'string') {
      updates.categoryName = sanitizePlainText(categoryName, 60);
    }
    if (body.mainCategory !== undefined) {
      if (body.mainCategory !== 'VEG' && body.mainCategory !== 'NON_VEG') {
        return NextResponse.json({ success: false, error: 'Invalid mainCategory value.' }, { status: 400 });
      }
      updates.mainCategory = body.mainCategory;
    }
    if (body.subCategory !== undefined && typeof body.subCategory === 'string') {
      updates.subCategory = sanitizePlainText(body.subCategory, 60);
    }
    if (body.playerMode !== undefined) {
      if (!['SINGLEPLAYER', 'MULTIPLAYER', 'BOTH'].includes(body.playerMode)) {
        return NextResponse.json({ success: false, error: 'Invalid playerMode value.' }, { status: 400 });
      }
      updates.playerMode = body.playerMode;
    }
    if (body.gameplayVideoUrl !== undefined) {
      const cleanVideo = sanitizeSafeUrl(body.gameplayVideoUrl, { allowRelative: true });
      if (cleanVideo === null) {
        return NextResponse.json({ success: false, error: 'Invalid gameplay video URL.' }, { status: 400 });
      }
      updates.gameplayVideoUrl = cleanVideo;
      updates.previewVideoUrl = cleanVideo;
    }
    if (body.developedBy && ['AI Developed', 'Human Developed', 'AI + Human Developed'].includes(body.developedBy)) {
      updates.developedBy = body.developedBy;
      updates.developmentType = body.developedBy;
    }

    const updated = gvDb.updateGame(game.id, updates);

    // Audit log
    gvDb.logAudit({
      actorId: user.userId,
      actorName: user.name,
      action: 'UPDATE_GAME_SETTINGS',
      targetType: 'GAME',
      targetId: game.id,
      details: { updates },
      ipAddress: '127.0.0.1',
    });

    return NextResponse.json({
      success: true,
      message: 'Game settings updated successfully.',
      game: updated,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to update settings.' },
      { status: 500 }
    );
  }
}
