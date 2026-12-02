import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { gvDb } from '@/lib/database';
import { verifyToken } from '@/lib/auth';
import { checkRateLimit } from '@/lib/security/middleware';

export const dynamic = 'force-dynamic';

const PRIVATE_NOINDEX_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'X-Robots-Tag': 'noindex, nofollow',
};

function isBlockedFromTesting(gameStatus?: string, subStatus?: string, versionStatus?: string): boolean {
  return (
    gameStatus === 'REJECTED' ||
    gameStatus === 'QUARANTINED' ||
    gameStatus === 'SUSPENDED' ||
    gameStatus === 'UNPUBLISHED' ||
    subStatus === 'REJECTED' ||
    subStatus === 'QUARANTINED' ||
    subStatus === 'SUPERSEDED' ||
    versionStatus === 'QUARANTINED'
  );
}

function resolveAuthenticatedUserKey(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization');
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const candidateTokens = [
    bearerToken,
    req.cookies.get('gameverse_session')?.value,
    req.cookies.get('gameverse_admin_session')?.value,
    req.cookies.get('gameverse_developer_session')?.value,
  ].filter(Boolean) as string[];

  for (const tok of candidateTokens) {
    try {
      const decoded = verifyToken(tok);
      if (decoded?.userId) {
        return `user:${decoded.userId}`;
      }
    } catch {
      // Try next token
    }
  }
  return null;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { token: string } }
) {
  try {
    const submission = gvDb.getSubmissionByPlayTestToken(params.token);
    if (!submission) {
      return NextResponse.json(
        { success: false, error: 'Game testing link is invalid or has expired.' },
        { status: 404 }
      );
    }

    const game = gvDb.getGameById(submission.gameId);
    const version = gvDb.getVersionById(submission.versionId);
    if (!game || !version) {
      return NextResponse.json(
        { success: false, error: 'Game build files could not be located.' },
        { status: 404 }
      );
    }

    if (isBlockedFromTesting(game.status, submission.status, version.status)) {
      return NextResponse.json(
        {
          success: false,
          error:
            'This build has been rejected, quarantined, or superseded and is no longer available for play-testing.',
        },
        { status: 403, headers: PRIVATE_NOINDEX_HEADERS }
      );
    }

    const res = NextResponse.json(
      {
        success: true,
        testBuild: {
          token: submission.playTestToken,
          submissionId: submission.id,
          submissionStatus: submission.status,
          gameId: game.id,
          gameTitle: game.title,
          developerName: game.developerName || submission.developerName,
          categoryName: game.categoryName,
          engine: game.engine,
          orientation: game.orientation,
          controlsGuide: game.controlsGuide,
          shortDescription: game.shortDescription,
          versionId: version.id,
          versionNumber: version.versionNumber,
          gameStatus: game.status,
          sandboxUrl: `/sandbox/${game.id}/${version.id}`,
          testedUsersCount: submission.testedUserIds?.length || 0,
          testPlaysCount: submission.testPlaysCount || 0,
        },
      },
      { headers: PRIVATE_NOINDEX_HEADERS }
    );
    res.cookies.set('gameverse_playtest', submission.playTestToken || params.token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 7200,
    });
    return res;
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to load testing build.' },
      { status: 500, headers: PRIVATE_NOINDEX_HEADERS }
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: { token: string } }
) {
  try {
    const rawIp = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1';
    const rate = checkRateLimit(`play_test:${rawIp}:${params.token}`, 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many play-test tracking requests.' },
        { status: 429, headers: PRIVATE_NOINDEX_HEADERS }
      );
    }

    const submission = gvDb.getSubmissionByPlayTestToken(params.token);
    if (!submission) {
      return NextResponse.json(
        { success: false, error: 'Game testing link is invalid or has expired.' },
        { status: 404, headers: PRIVATE_NOINDEX_HEADERS }
      );
    }

    const game = gvDb.getGameById(submission.gameId);
    const version = gvDb.getVersionById(submission.versionId);
    if (!game || !version) {
      return NextResponse.json(
        { success: false, error: 'Game build files could not be located.' },
        { status: 404, headers: PRIVATE_NOINDEX_HEADERS }
      );
    }

    if (isBlockedFromTesting(game.status, submission.status, version.status)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Testing is disabled because this build was rejected, quarantined, or superseded.',
        },
        { status: 403, headers: PRIVATE_NOINDEX_HEADERS }
      );
    }

    const body = await req.json().catch(() => ({}));
    const cookieVisitor = req.cookies.get('gv_tester_id')?.value;
    const rawVisitorId =
      typeof body?.visitorId === 'string' && /^[a-zA-Z0-9_-]{6,64}$/.test(body.visitorId)
        ? body.visitorId
        : cookieVisitor && /^[a-zA-Z0-9_-]{6,64}$/.test(cookieVisitor)
        ? cookieVisitor
        : `t_${crypto.randomBytes(8).toString('hex')}`;

    const authUserKey = resolveAuthenticatedUserKey(req);
    const testerKey = authUserKey || `guest:${rawVisitorId}`;

    const recorded = gvDb.recordPlayTestVisit(params.token, testerKey);
    if (!recorded) {
      return NextResponse.json(
        { success: false, error: 'Unable to record play-test session.' },
        { status: 404, headers: PRIVATE_NOINDEX_HEADERS }
      );
    }

    const res = NextResponse.json(
      {
        success: true,
        countedNewTester: recorded.countedNewTester,
        testedUsersCount: recorded.submission.testedUserIds?.length || 0,
        testPlaysCount: recorded.submission.testPlaysCount || 0,
        visitorId: rawVisitorId,
      },
      { headers: PRIVATE_NOINDEX_HEADERS }
    );

    if (!cookieVisitor || cookieVisitor !== rawVisitorId) {
      res.cookies.set('gv_tester_id', rawVisitorId, {
        httpOnly: false,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 30,
      });
    }

    return res;
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to record test play.' },
      { status: 500, headers: PRIVATE_NOINDEX_HEADERS }
    );
  }
}
