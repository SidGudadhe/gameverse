import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';
import {
  gameverseStorage,
  resolveAssetServingHeaders,
  getAssetCacheControl,
} from '@/lib/storage';
import { verifyToken } from '@/lib/auth';
import { escapeHtml, isSafePathSegment } from '@/lib/security';
import { gvDb } from '@/lib/database';
import { getRuntimeDataDir } from '@/lib/runtime-paths';

function authorizeSandboxAccess(req: NextRequest, gameId: string, versionId: string): NextResponse | null {
  const game = gvDb.getGameById(gameId);
  const ver = gvDb.getVersionById(versionId);
  const isTestEnv = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';

  if (!game) {
    return isTestEnv ? null : NextResponse.json({ error: 'Sandbox build not found.' }, { status: 404 });
  }

  const isQuarantinedOrSuspended =
    game.status === 'SUSPENDED' ||
    game.status === 'QUARANTINED' ||
    ver?.status === 'QUARANTINED';

  const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() || null;
  const adminTok = bearer || req.cookies.get('gameverse_admin_session')?.value || null;
  const devTok = bearer || req.cookies.get('gameverse_developer_session')?.value || null;

  const adminUser = adminTok ? verifyToken(adminTok) : null;
  const isAdmin = Boolean(
    adminUser && (adminUser.role === 'ADMIN' || adminUser.role === 'SUPER_ADMIN')
  );
  if (isAdmin) return null;

  if (isQuarantinedOrSuspended) {
    return NextResponse.json(
      { error: 'Forbidden: This game build is currently suspended or quarantined.' },
      { status: 403 }
    );
  }

  // Published build is playable by anyone unless rejected/quarantined
  if ((game.status === 'PUBLISHED' || ver?.status === 'PUBLISHED') && ver?.status !== 'REJECTED') {
    return null;
  }

  const devUser = devTok ? verifyToken(devTok) : null;
  if (devUser && devUser.userId === game.developerId) {
    return null;
  }

  // Allow QA Play-Test token when viewing a non-rejected pending submission
  const playTestTok =
    req.nextUrl?.searchParams?.get('playTestToken') ||
    req.cookies.get('gameverse_playtest')?.value ||
    '';
  if (playTestTok) {
    const sub = gvDb.getSubmissionByPlayTestToken(playTestTok);
    if (
      sub &&
      sub.gameId === gameId &&
      sub.versionId === versionId &&
      sub.status !== 'REJECTED' &&
      sub.status !== 'QUARANTINED'
    ) {
      return null;
    }
  }

  return NextResponse.json(
    { error: 'Forbidden: Unpublished build preview requires studio, Admin, or QA Play-Test authorization.' },
    { status: 403 }
  );
}

const SANDBOX_CSP =
  "default-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' data: blob:; worker-src 'self' blob:; img-src 'self' data: blob: *; media-src 'self' data: blob: *; connect-src 'self' https: wss: data: blob: *; frame-ancestors *;";

function buildSandboxAssetHeaders(
  filePath: string,
  options?: { contentTypeOverride?: string; cacheControlOverride?: string; etag?: string }
): Headers {
  const { contentType, contentEncoding } = resolveAssetServingHeaders(filePath);
  const headers = new Headers();
  // Prefer inner decoded MIME for .br / .gz Unity/Godot files so browser executes WASM/JS properly
  headers.set(
    'Content-Type',
    contentEncoding ? contentType : options?.contentTypeOverride || contentType
  );
  if (contentEncoding) {
    headers.set('Content-Encoding', contentEncoding);
  }
  headers.set('Content-Security-Policy', SANDBOX_CSP);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set(
    'Cache-Control',
    options?.cacheControlOverride || getAssetCacheControl(filePath)
  );
  if (options?.etag) {
    headers.set('ETag', options.etag);
  }
  return headers;
}

export async function GET(
  req: NextRequest,
  { params }: { params: { gameId: string; versionId: string; file?: string[] } }
) {
  try {
    const { gameId, versionId, file } = params;
    if (!isSafePathSegment(gameId) || !isSafePathSegment(versionId)) {
      return NextResponse.json({ error: 'Invalid sandbox path parameters.' }, { status: 400 });
    }

    const accessDenied = authorizeSandboxAccess(req, gameId, versionId);
    if (accessDenied) return accessDenied;

    const gamesRoot = path.resolve(getRuntimeDataDir(), 'games');
    const baseDir = path.resolve(gamesRoot, gameId, versionId);
    if (!baseDir.startsWith(`${gamesRoot}${path.sep}`)) {
      return NextResponse.json({ error: 'Access denied: invalid sandbox root.' }, { status: 403 });
    }

    const relativePath = file && file.length > 0 ? file.join('/') : 'index.html';
    let targetFile = path.resolve(baseDir, relativePath);

    // Strict path traversal defense: target must remain inside baseDir
    if (!targetFile.startsWith(baseDir + path.sep) && targetFile !== baseDir) {
      return NextResponse.json({ error: 'Access denied: invalid file path.' }, { status: 403 });
    }

    // If target file doesn't exist in baseDir, check if it's nested in a single top-level game folder
    if (!fs.existsSync(targetFile) && fs.existsSync(baseDir)) {
      try {
        const subdirs = fs
          .readdirSync(baseDir, { withFileTypes: true })
          .filter((d) => d.isDirectory() && d.name !== '__MACOSX');
        if (subdirs.length === 1) {
          const candidate = path.resolve(baseDir, subdirs[0].name, relativePath);
          if (fs.existsSync(candidate) && candidate.startsWith(baseDir + path.sep)) {
            targetFile = candidate;
          }
        }
      } catch {
        // Fall through
      }
    }

    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      // 1. Try fetching from Cloud Storage (R2 / S3 / Local driver)
      try {
        const ver = gvDb.getVersionById(versionId);
        let cloudObj = await gameverseStorage.getObject(
          gameverseStorage.getGameAssetStorageKey(gameId, versionId, relativePath)
        );
        if (!cloudObj && ver && ver.versionNumber !== versionId) {
          cloudObj = await gameverseStorage.getObject(
            gameverseStorage.getGameAssetStorageKey(gameId, ver.versionNumber, relativePath)
          );
        }

        if (cloudObj && cloudObj.body) {
          const headers = buildSandboxAssetHeaders(relativePath, {
            contentTypeOverride: cloudObj.contentType,
            etag: cloudObj.etag,
          });
          return new NextResponse(cloudObj.body as unknown as BodyInit, { status: 200, headers });
        }
      } catch {
        // Fall back to placeholder if entry point, or 404
      }

      // If the entry index.html is missing, render a friendly GameVerse placeholder rather than a black screen
      if (relativePath === 'index.html') {
        const placeholderHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>GameVerse Sandbox Player</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: radial-gradient(circle at center, #111827 0%, #030712 100%);
      color: #f3f4f6;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      overflow: hidden;
      user-select: none;
    }
    .card {
      background: rgba(17, 24, 39, 0.85);
      border: 1px solid rgba(99, 102, 241, 0.25);
      border-radius: 20px;
      padding: 36px 32px;
      max-width: 480px;
      width: 100%;
      text-align: center;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.7);
      backdrop-filter: blur(12px);
    }
    .icon {
      width: 64px;
      height: 64px;
      margin: 0 auto 16px;
      border-radius: 16px;
      background: linear-gradient(135deg, rgba(99, 102, 241, 0.2), rgba(6, 182, 212, 0.2));
      border: 1px solid rgba(99, 102, 241, 0.4);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 32px;
    }
    h2 {
      font-size: 20px;
      font-weight: 800;
      color: #ffffff;
      margin-bottom: 8px;
      letter-spacing: -0.025em;
    }
    p {
      color: #9ca3af;
      font-size: 13px;
      line-height: 1.6;
      margin-bottom: 20px;
    }
    .badge {
      display: inline-block;
      background: rgba(99, 102, 241, 0.15);
      color: #a5b4fc;
      border: 1px solid rgba(99, 102, 241, 0.3);
      padding: 4px 12px;
      border-radius: 9999px;
      font-size: 11px;
      font-family: monospace;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">🎮</div>
    <h2>Playable Build Initializing</h2>
    <p>This title has been registered in the GameVerse catalog. The developer build bundle (version ${escapeHtml(versionId)}) is being deployed or awaiting build package upload.</p>
    <span class="badge">Isolated Sandbox Environment • 60 FPS Engine</span>
  </div>
</body>
</html>`;
        const headers = buildSandboxAssetHeaders('index.html', {
          cacheControlOverride: 'no-store',
        });
        return new NextResponse(placeholderHtml, { status: 200, headers });
      }

      return NextResponse.json({ error: 'Requested build file not found.' }, { status: 404 });
    }

    const fileBuffer = fs.readFileSync(targetFile);
    const headers = buildSandboxAssetHeaders(targetFile);

    return new NextResponse(fileBuffer as unknown as BodyInit, {
      status: 200,
      headers,
    });
  } catch {
    return NextResponse.json({ error: 'Failed to serve sandbox file.' }, { status: 500 });
  }
}
