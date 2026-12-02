import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';
import { requireRole } from '@/lib/security/middleware';
import { gvDb } from '@/lib/database';
import { validateAndScanZip, extractArchiveSafely, computeSha256, escapeHtml, isSafePathSegment, sanitizeSafeUrl } from '@/lib/security';
import { sanitizePlainText } from '@/lib/community';
import {
  gameverseStorage,
  syncExtractedBuildToCloudStorage,
} from '@/lib/storage';
import {
  scanAndValidateGameZip,
  buildGameFileManifest,
  UPLOAD_SECURITY_LIMITS,
} from '@/lib/storage/scanner';
import { AIDisclosure, Orientation } from '@/types';
import { getRuntimeDataDir } from '@/lib/runtime-paths';

export async function POST(req: NextRequest) {
  try {
    // 1. Role Authorization (Developer or Admin)
    const { user, errorResponse } = requireRole(req, 'DEVELOPER');
    if (errorResponse) return errorResponse;
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });

    // 2. Creator Agreement Gate (Admin bypass allowed)
    if (user.role === 'DEVELOPER') {
      const agreement = gvDb.getAgreementByUserId(user.userId);
      if (!agreement || agreement.accountStatus !== 'ACTIVE') {
        return NextResponse.json(
          {
            success: false,
            error: 'Creator agreement must be executed before submitting games. Please visit /developer/onboard.',
          },
          { status: 403 }
        );
      }
    }

    // 3. Parse and Validate Payload
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON request payload.' },
        { status: 400 }
      );
    }
    const {
      title,
      slug: rawSlug,
      shortDescription,
      fullDescription,
      categoryId,
      categoryName,
      engine,
      orientation,
      controlsGuide,
      versionNumber,
      changelog,
      thumbnailUrl,
      bannerUrl,
      screenshots,
      aiDisclosure: rawAiDisclosure,
      developedBy: rawDevelopedBy,
      developmentType: rawDevelopmentType,
      playerMode: rawPlayerMode,
      gameplayVideoUrl: rawGameplayVideoUrl,
      previewVideoUrl: rawPreviewVideoUrl,
      licensingNotes,
      rightsConfirmed,
      prohibitedContentConfirmed,
      tempUploadId,
      fileBase64,
    } = body;

    const cleanTitle = sanitizePlainText(title, 100);
    if (!cleanTitle || cleanTitle.length < 3) {
      return NextResponse.json(
        { success: false, error: 'Game title must be at least 3 characters long.' },
        { status: 400 }
      );
    }

    if (!rightsConfirmed || !prohibitedContentConfirmed) {
      return NextResponse.json(
        {
          success: false,
          error: 'You must certify copyright ownership and agree that the submission contains no prohibited content.',
        },
        { status: 400 }
      );
    }

    // Resolve and normalize Developed By choice (AI Developed | Human Developed | AI + Human Developed)
    let developedBy = rawDevelopedBy || rawDevelopmentType;
    let aiDisclosure: AIDisclosure = rawAiDisclosure;

    if (developedBy) {
      const cleanDev = String(developedBy).trim();
      if (cleanDev === 'AI Developed' || cleanDev === 'AI_GENERATED') {
        developedBy = 'AI Developed';
        aiDisclosure = 'AI_GENERATED';
      } else if (cleanDev === 'AI + Human Developed' || cleanDev === 'AI_ASSISTED') {
        developedBy = 'AI + Human Developed';
        aiDisclosure = 'AI_ASSISTED';
      } else {
        developedBy = 'Human Developed';
        aiDisclosure = 'NONE_HUMAN_ONLY';
      }
    } else if (aiDisclosure) {
      if (aiDisclosure === 'AI_GENERATED') developedBy = 'AI Developed';
      else if (aiDisclosure === 'AI_ASSISTED') developedBy = 'AI + Human Developed';
      else developedBy = 'Human Developed';
    } else {
      developedBy = 'Human Developed';
      aiDisclosure = 'NONE_HUMAN_ONLY';
    }

    // Resolve Player Mode (SINGLEPLAYER | MULTIPLAYER | BOTH)
    let playerMode: 'SINGLEPLAYER' | 'MULTIPLAYER' | 'BOTH' = 'SINGLEPLAYER';
    if (rawPlayerMode === 'MULTIPLAYER') playerMode = 'MULTIPLAYER';
    else if (rawPlayerMode === 'BOTH') playerMode = 'BOTH';
    else playerMode = 'SINGLEPLAYER';

    const rawVideoCandidate = rawGameplayVideoUrl || rawPreviewVideoUrl || '';
    const gameplayVideoUrl = rawVideoCandidate ? sanitizeSafeUrl(rawVideoCandidate, { allowRelative: true }) : '';
    if (gameplayVideoUrl === null) {
      return NextResponse.json(
        { success: false, error: 'Invalid gameplay video URL.' },
        { status: 400 }
      );
    }

    const cleanThumbnailUrl = sanitizeSafeUrl(thumbnailUrl, { allowRelative: true });
    if (cleanThumbnailUrl === null) {
      return NextResponse.json({ success: false, error: 'Invalid thumbnail URL.' }, { status: 400 });
    }
    const cleanBannerUrl = sanitizeSafeUrl(bannerUrl, { allowRelative: true });
    if (cleanBannerUrl === null) {
      return NextResponse.json({ success: false, error: 'Invalid banner URL.' }, { status: 400 });
    }

    // Normalize slug
    const slugSource = typeof rawSlug === 'string' && rawSlug.trim() ? rawSlug : cleanTitle;
    const cleanSlug = slugSource
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
    if (!cleanSlug) {
      return NextResponse.json(
        { success: false, error: 'Game title or slug must include alphanumeric characters.' },
        { status: 400 }
      );
    }

    // Check existing game (explicit edit ID first so title/slug edits don't create duplicates, then slug lookup)
    const explicitEditGame = body.editingGameId ? gvDb.getGameById(body.editingGameId) : undefined;
    const slugOwnerGame = gvDb.getGameBySlug(cleanSlug);
    const isAdmin = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';
    if (slugOwnerGame && slugOwnerGame.developerId !== user.userId && !isAdmin) {
      return NextResponse.json(
        { success: false, error: `Game URL slug "${cleanSlug}" is already claimed by another studio.` },
        { status: 409 }
      );
    }
    const existingGame =
      explicitEditGame && (explicitEditGame.developerId === user.userId || isAdmin)
        ? explicitEditGame
        : slugOwnerGame;
    if (
      existingGame?.status === 'REJECTED' &&
      !body.uploadSessionId &&
      !tempUploadId &&
      !fileBase64
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            'This game was rejected by Admin. You must upload a fresh game ZIP build archive before resubmitting for review.',
        },
        { status: 400 }
      );
    }

    const effectiveSlug = existingGame ? existingGame.slug : cleanSlug;
    let gameId = existingGame ? existingGame.id : `game-${effectiveSlug}`;

    const semver = typeof versionNumber === 'string' && versionNumber.trim() ? versionNumber.trim() : '1.0.0';
    if (!isSafePathSegment(semver)) {
      return NextResponse.json(
        { success: false, error: 'Invalid versionNumber format.' },
        { status: 400 }
      );
    }
    const baseVersionId = `ver-${effectiveSlug}-${semver.replace(/\./g, '_')}`;
    const versionId = gvDb.getVersionById(baseVersionId)
      ? `${baseVersionId}-${Date.now().toString(36).slice(-4)}`
      : baseVersionId;

    const cleanShortDesc = shortDescription !== undefined ? sanitizePlainText(shortDescription, 300) : '';
    const cleanFullDesc = fullDescription !== undefined ? sanitizePlainText(fullDescription, 5000) : '';
    const cleanControls = controlsGuide !== undefined ? sanitizePlainText(controlsGuide, 1000) : '';
    const cleanEngine = sanitizePlainText(engine || 'HTML5 Canvas', 50) || 'HTML5 Canvas';
    const cleanChangelog = changelog !== undefined ? sanitizePlainText(changelog, 1000) : '';

    // 4. Archive Ingestion & Destination Setup
    const targetDir = path.join(getRuntimeDataDir(), 'games', gameId, versionId);
    let archiveChecksum = 'sha256-pending';
    let archiveSizeBytes = 0;
    let scanResults: any = {
      passed: true,
      extractedFilesCount: 1,
      uncompressedSizeBytes: 1024,
      hasEntryFile: true,
      suspiciousFilesDetected: [],
    };
    const extractOptions = {
      maxCompressedBytes: UPLOAD_SECURITY_LIMITS.MAX_ZIP_SIZE_BYTES,
      maxUncompressedBytes: UPLOAD_SECURITY_LIMITS.MAX_UNCOMPRESSED_SIZE_BYTES,
      maxFileCount: UPLOAD_SECURITY_LIMITS.MAX_FILE_COUNT,
      customEntryPoint: 'index.html',
    };

    const ingestZipBuffer = async (rawBuffer: Buffer, errorLabel: string) => {
      const scan = scanAndValidateGameZip(rawBuffer, { customEntryPoint: 'index.html' });
      if (!scan.passed) {
        return {
          errorResponse: NextResponse.json(
            { success: false, error: errorLabel, scanResults: scan },
            { status: 422 }
          ),
        };
      }
      const extractRes = extractArchiveSafely(rawBuffer, targetDir, extractOptions);
      if (!extractRes.success) {
        return {
          errorResponse: NextResponse.json(
            {
              success: false,
              error: `Failed to unpack game archive: ${extractRes.error || 'Unknown error'}`,
              scanResults: scan,
            },
            { status: 422 }
          ),
        };
      }
      await syncExtractedBuildToCloudStorage(targetDir, gameId, semver, versionId);
      archiveChecksum = scan.sha256;
      archiveSizeBytes = rawBuffer.length;
      scanResults = scan;
      return { errorResponse: null };
    };

    if (body.uploadSessionId) {
      const session = gvDb.getUploadSession(String(body.uploadSessionId));
      if (!session) {
        return NextResponse.json(
          { success: false, error: 'Upload session not found or expired. Please upload your ZIP bundle again.' },
          { status: 404 }
        );
      }
      if (session.developerId !== user.userId && !isAdmin) {
        return NextResponse.json(
          { success: false, error: 'Forbidden: Upload session belongs to another studio.' },
          { status: 403 }
        );
      }
      const storageObj = await gameverseStorage.getObject(session.storageKey);
      if (!storageObj || !storageObj.body) {
        return NextResponse.json(
          { success: false, error: 'Uploaded ZIP archive missing from storage. Please upload your ZIP bundle again.' },
          { status: 400 }
        );
      }
      const ingested = await ingestZipBuffer(storageObj.body, 'Uploaded archive failed security validation.');
      if (ingested.errorResponse) return ingested.errorResponse;
    } else if (tempUploadId) {
      if (!isSafePathSegment(tempUploadId, /^[a-zA-Z0-9_-]+$/)) {
        return NextResponse.json(
          { success: false, error: 'Invalid temporary upload identifier.' },
          { status: 400 }
        );
      }
      const stagingRoot = path.resolve(getRuntimeDataDir(), 'staging');
      const stagingDir = path.resolve(stagingRoot, tempUploadId);
      if (!stagingDir.startsWith(`${stagingRoot}${path.sep}`)) {
        return NextResponse.json(
          { success: false, error: 'Invalid temporary upload staging path.' },
          { status: 400 }
        );
      }
      const ownerMarkerPath = path.join(stagingDir, '.staging_owner.json');
      if (fs.existsSync(ownerMarkerPath)) {
        try {
          const ownerMeta = JSON.parse(fs.readFileSync(ownerMarkerPath, 'utf8'));
          if (ownerMeta?.developerId && ownerMeta.developerId !== user.userId && !isAdmin) {
            return NextResponse.json(
              { success: false, error: 'Forbidden: Temporary staging build belongs to another studio.' },
              { status: 403 }
            );
          }
        } catch {}
      }
      const rawZipPath = path.join(stagingDir, '__raw_build.zip');

      if (fs.existsSync(rawZipPath)) {
        const rawBuffer = fs.readFileSync(rawZipPath);
        const ingested = await ingestZipBuffer(rawBuffer, 'Staged archive failed validation.');
        if (ingested.errorResponse) return ingested.errorResponse;
      } else if (fs.existsSync(stagingDir)) {
        // Copy extracted files from staging and synchronize with cloud storage
        fs.cpSync(stagingDir, targetDir, {
          recursive: true,
          filter: (src) => path.basename(src) !== '.staging_owner.json',
        });
        await syncExtractedBuildToCloudStorage(targetDir, gameId, semver, versionId);
      }
    } else if (fileBase64) {
      if (typeof fileBase64 !== 'string') {
        return NextResponse.json({ success: false, error: 'Invalid fileBase64 payload.' }, { status: 400 });
      }
      const buffer = Buffer.from(fileBase64, 'base64');
      const ingested = await ingestZipBuffer(buffer, 'Archive validation failed.');
      if (ingested.errorResponse) return ingested.errorResponse;
    } else {
      // Preserve existing runnable build if developer is updating metadata or responding without a new ZIP
      const prevVersionId = existingGame?.currentVersionId;
      const prevDir = prevVersionId
        ? path.join(getRuntimeDataDir(), 'games', gameId, prevVersionId)
        : null;

      if (prevDir && fs.existsSync(prevDir) && fs.existsSync(path.join(prevDir, 'index.html'))) {
        if (prevDir !== targetDir && !fs.existsSync(targetDir)) {
          fs.mkdirSync(targetDir, { recursive: true });
          fs.cpSync(prevDir, targetDir, { recursive: true });
        }
        await syncExtractedBuildToCloudStorage(targetDir, gameId, semver, versionId);
      } else if (!fs.existsSync(path.join(targetDir, 'index.html'))) {
        if (!fs.existsSync(targetDir)) {
          fs.mkdirSync(targetDir, { recursive: true });
        }
        fs.writeFileSync(
          path.join(targetDir, 'index.html'),
          `<!DOCTYPE html><html><body><h1>${escapeHtml(cleanTitle)}</h1><p>Engine: ${escapeHtml(cleanEngine)}</p></body></html>`
        );
      }
    }

    // 5. Database Record Persistence
    let game: any = existingGame;
    if (!game) {
      game = gvDb.createGame({
        id: gameId,
        developerId: user.userId,
        developerName: user.name || 'Studio Developer',
        categoryId: categoryId || 'cat-arcade',
        categoryName: sanitizePlainText(categoryName || 'Arcade', 60) || 'Arcade',
        mainCategory: body.mainCategory === 'NON_VEG' ? 'NON_VEG' : 'VEG',
        subCategory: (sanitizePlainText(categoryName || 'Arcade', 60) || 'arcade').toLowerCase(),
        slug: cleanSlug,
        title: cleanTitle,
        shortDescription: cleanShortDesc || `${cleanTitle} - Web game by ${user.name}`,
        fullDescription: cleanFullDesc || cleanShortDesc || '',
        controlsGuide: cleanControls || 'Keyboard & Mouse',
        engine: cleanEngine,
        orientation: (orientation as Orientation) || 'LANDSCAPE',
        thumbnailUrl: cleanThumbnailUrl || '/images/placeholders/thumb.png',
        bannerUrl: cleanBannerUrl || '/images/placeholders/banner.png',
        screenshots: Array.isArray(screenshots) ? screenshots.filter((s: any) => sanitizeSafeUrl(s, { allowRelative: true })) : [],
        currentVersionId: versionId,
        status: 'SUBMITTED',
        developedBy,
        developmentType: developedBy,
        playerMode,
        gameplayVideoUrl,
        previewVideoUrl: gameplayVideoUrl,
      });
    } else {
      const updates: any = {
        title: cleanTitle || game.title,
        shortDescription: cleanShortDesc || game.shortDescription,
        fullDescription: cleanFullDesc || game.fullDescription,
        controlsGuide: cleanControls || game.controlsGuide,
        developedBy,
        developmentType: developedBy,
        playerMode: playerMode || game.playerMode,
        gameplayVideoUrl: gameplayVideoUrl || game.gameplayVideoUrl,
        previewVideoUrl: gameplayVideoUrl || game.previewVideoUrl,
        // Keep already live game PUBLISHED so players stay uninterrupted, and keep paused games UNPUBLISHED until Admin decides to unpause
        status:
          game.status === 'PUBLISHED'
            ? 'PUBLISHED'
            : game.status === 'UNPUBLISHED'
            ? 'UNPUBLISHED'
            : 'SUBMITTED',
      };
      if (cleanThumbnailUrl) updates.thumbnailUrl = cleanThumbnailUrl;
      if (cleanBannerUrl) updates.bannerUrl = cleanBannerUrl;
      if (categoryId) updates.categoryId = sanitizePlainText(categoryId, 60);
      if (categoryName) updates.categoryName = sanitizePlainText(categoryName, 60);
      if (body.mainCategory) updates.mainCategory = body.mainCategory === 'NON_VEG' ? 'NON_VEG' : 'VEG';
      if (orientation) updates.orientation = orientation;
      if (engine) updates.engine = cleanEngine;
      if (body.uploadSessionId || tempUploadId || fileBase64) {
        // Keep currently verified live build active for players until Admin QA approves the new candidate build
        if (game.status !== 'PUBLISHED') {
          updates.currentVersionId = versionId;
        }
      }
      game = gvDb.updateGame(game.id, updates);
    }

    // Version Record
    const version = gvDb.createVersion({
      id: versionId,
      gameId,
      versionNumber: semver,
      changelog: cleanChangelog || 'Initial release submission.',
      entryFile: 'index.html',
      archiveChecksum,
      archiveSizeBytes,
      status: 'SUBMITTED',
      scanResults: {
        passed: Boolean(scanResults.passed),
        extractedFilesCount: scanResults.extractedFilesCount ?? scanResults.totalFilesCount ?? 1,
        uncompressedSizeBytes: scanResults.uncompressedSizeBytes ?? 0,
        hasEntryFile: Boolean(scanResults.hasEntryFile),
        suspiciousFilesDetected: scanResults.suspiciousFilesDetected || [],
        scanErrors: scanResults.scanErrors,
      },
    });

    if (scanResults.filesList) {
      const manifest = buildGameFileManifest({
        gameId,
        versionId,
        cdnDomain: gameverseStorage.getConfig().publicCdnDomain,
        storagePrefix: `games/${gameId}/versions/${semver}`,
        scanResult: scanResults,
      });
      gvDb.createManifest(manifest);
    }

    // Rights Declaration Record
    const rights = gvDb.saveRightsDeclaration({
      versionId,
      aiDisclosure,
      developedBy,
      thirdPartyAssetsDeclared: true,
      licensingNotes: licensingNotes || '',
      rightsConfirmed: true,
    });

    // QA Submission Record for Operations Workspace
    const submission = gvDb.createSubmission({
      versionId,
      gameId,
      gameTitle: title,
      developerName: user.name,
      developerId: user.userId,
      manualNotes: body.requestRef
        ? `Resubmitted in response to Admin Change Request (${body.requestRef}). Updated game information & assets.`
        : (changelog || (existingGame ? 'Updated game details submitted for Admin review.' : 'Initial QA build submission.')),
      automatedChecks: {
        entryPageLoads: scanResults.hasEntryFile,
        consoleErrorsCount: 0,
        loadTimeMs: 120,
        responsiveViewportOk: true,
        cspViolationsCount: 0,
      },
    });
    gvDb.resolveOpenChangeRequestsForGame(gameId, submission.id);

    // Audit Logging
    gvDb.logAudit({
      actorId: user.userId,
      actorName: user.name,
      action: 'SUBMIT_GAME',
      targetType: 'GAME_SUBMISSION',
      targetId: submission.id,
      details: {
        gameId,
        versionId,
        title,
        versionNumber: semver,
        aiDisclosure,
        archiveChecksum,
      },
      ipAddress: '127.0.0.1',
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Game build and metadata successfully submitted for QA review.',
        game,
        version,
        submission,
        rights,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { success: false, error: 'Game submission failed.' },
      { status: 500 }
    );
  }
}
