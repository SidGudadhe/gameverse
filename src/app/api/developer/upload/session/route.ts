import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import { checkRateLimit, requireRole } from '@/lib/security/middleware';
import { isSafePathSegment } from '@/lib/security';
import { gvDb } from '@/lib/database';
import { gameverseStorage } from '@/lib/storage';
import { UPLOAD_SECURITY_LIMITS } from '@/lib/storage/scanner';

export async function POST(req: NextRequest) {
  try {
    // 1. Role Authorization (Developer or Admin)
    const { user, errorResponse } = requireRole(req, 'DEVELOPER');
    if (errorResponse) return errorResponse;
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });

    const rate = checkRateLimit(`dev_upload_session:${user.userId}`, 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many upload sessions initialized. Please wait a minute.' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON request payload.' },
        { status: 400 }
      );
    }
    const { gameId, fileName, fileSizeBytes, versionNumber } = body as Record<string, any>;

    if (!fileName || typeof fileName !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Missing or invalid fileName.' },
        { status: 400 }
      );
    }

    const cleanExt = path.extname(fileName).toLowerCase();
    if (cleanExt !== '.zip') {
      return NextResponse.json(
        { success: false, error: 'Only .zip archive packages are permitted for game builds.' },
        { status: 400 }
      );
    }

    const size = Number(fileSizeBytes) || 0;
    const maxAllowed = gameverseStorage.getConfig().maxUploadSizeBytes || UPLOAD_SECURITY_LIMITS.MAX_ZIP_SIZE_BYTES;
    if (size > maxAllowed) {
      return NextResponse.json(
        {
          success: false,
          error: `File size exceeds the platform upload limit of ${(maxAllowed / 1024 / 1024).toFixed(0)} MB.`,
        },
        { status: 413 }
      );
    }

    const isAdmin = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';
    // Target game ownership verification (if existing game)
    if (gameId !== undefined && gameId !== null && String(gameId).trim() !== '') {
      if (!isSafePathSegment(gameId)) {
        return NextResponse.json(
          { success: false, error: 'Invalid gameId format.' },
          { status: 400 }
        );
      }
      const existingGame = gvDb.getGameById(gameId) || gvDb.getGameBySlug(gameId);
      if (existingGame && existingGame.developerId !== user.userId && !isAdmin) {
        return NextResponse.json(
          { success: false, error: 'You do not have permission to upload builds for this game.' },
          { status: 403 }
        );
      }
    }

    const targetGameId =
      typeof gameId === 'string' && gameId.trim() ? gameId.trim() : `game-new-${Date.now()}`;
    const rawVer = typeof versionNumber === 'string' ? versionNumber : '1.0.0';
    const safeVersion = rawVer.trim().replace(/[^a-zA-Z0-9._-]/g, '') || '1.0.0';
    const cleanFileName = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const storageKey = `games/${targetGameId}/uploads/${Date.now()}_${cleanFileName}`;

    // Generate Presigned Upload URL (direct to Cloudflare R2 / S3 / Local isolated driver)
    const presigned = await gameverseStorage.createPresignedUploadUrl({
      key: storageKey,
      contentType: 'application/zip',
      maxSizeBytes: maxAllowed,
      expiresInSeconds: 900, // 15 minutes
    });

    // Create session record in database
    const session = gvDb.createUploadSession({
      gameId: targetGameId,
      developerId: user.userId,
      fileName: cleanFileName,
      fileSizeBytes: size,
      status: 'INITIALIZED',
      uploadUrl: presigned.uploadUrl,
      storageKey: presigned.storageKey,
      expiresAt: presigned.expiresAt,
    });

    return NextResponse.json(
      {
        success: true,
        session,
        uploadUrl: presigned.uploadUrl,
        storageKey: presigned.storageKey,
        expiresAt: presigned.expiresAt,
        headers: presigned.headers,
        maxUploadSizeBytes: maxAllowed,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { success: false, error: 'Upload session creation failed.' },
      { status: 500 }
    );
  }
}
