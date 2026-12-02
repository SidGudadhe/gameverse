import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/security/middleware';
import { gvDb } from '@/lib/database';

export async function POST(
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

    const isAdmin = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';
    if (game.developerId !== user.userId && !isAdmin) {
      return NextResponse.json({ success: false, error: 'Access denied.' }, { status: 403 });
    }

    if (['SUSPENDED', 'QUARANTINED', 'REJECTED'].includes(game.status) && !isAdmin) {
      return NextResponse.json(
        { success: false, error: `Cannot self-publish a game in ${game.status} state.` },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
    }
    const { versionId } = body as Record<string, any>;

    if (!versionId || typeof versionId !== 'string') {
      return NextResponse.json({ success: false, error: 'Missing target versionId.' }, { status: 400 });
    }

    const targetVersion = gvDb.getVersionById(versionId);
    if (!targetVersion || targetVersion.gameId !== game.id) {
      return NextResponse.json({ success: false, error: 'Specified version does not exist for this game.' }, { status: 404 });
    }

    // Verify version is eligible for publishing (Approved or Admin bypass)
    if (targetVersion.status !== 'APPROVED' && targetVersion.status !== 'PUBLISHED' && user.role !== 'ADMIN') {
      return NextResponse.json(
        {
          success: false,
          error: `Version cannot be published until QA review is complete (current status: ${targetVersion.status}).`,
        },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const previousVersionId = game.currentVersionId;

    // Atomic version pointer switch
    gvDb.updateVersion(targetVersion.id, {
      status: 'PUBLISHED',
      publishedAt: targetVersion.publishedAt || now,
    });

    const updatedGame = gvDb.updateGame(game.id, {
      status: 'PUBLISHED',
      currentVersionId: targetVersion.id,
      publishedAt: game.publishedAt || now,
      updatedAt: now,
    });

    // Audit log
    gvDb.logAudit({
      actorId: user.userId,
      actorName: user.name,
      action: 'PUBLISH_GAME_VERSION',
      targetType: 'GAME',
      targetId: game.id,
      details: {
        gameId: game.id,
        previousVersionId,
        newVersionId: targetVersion.id,
        versionNumber: targetVersion.versionNumber,
      },
      ipAddress: '127.0.0.1',
    });

    return NextResponse.json({
      success: true,
      message: `Version ${targetVersion.versionNumber} is now atomically active on GameVerse!`,
      game: updatedGame,
      version: targetVersion,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Publishing failed.' },
      { status: 500 }
    );
  }
}
