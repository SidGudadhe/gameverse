import { NextRequest, NextResponse } from 'next/server';
import { gvDb } from '../../../../lib/database';
import { detectBot, hashIpAddress, validateHeartbeat, isEligibleForMonetization } from '../../../../lib/analytics';
import { checkRateLimit, extractAuth } from '../../../../lib/security/middleware';

const IS_TEST_ENV =
  process.env.VITEST === 'true' ||
  process.env.NODE_ENV === 'test' ||
  Boolean(process.env.VITEST_WORKER_ID);

export async function POST(req: NextRequest) {
  try {
    const rawIp = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1';
    const ipHash = hashIpAddress(rawIp);

    const rate = checkRateLimit(`telemetry_ping:${ipHash}`, 120, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Telemetry rate limit exceeded.' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { error: 'Invalid JSON payload.' },
        { status: 400 }
      );
    }

    const {
      gameId,
      sessionToken,
      eventType = 'HEARTBEAT',
      activeSeconds = 0,
      playerId,
      referralToken,
      deviceType = 'DESKTOP',
    } = body as Record<string, any>;

    if (!gameId || typeof gameId !== 'string' || !sessionToken || typeof sessionToken !== 'string') {
      return NextResponse.json(
        { error: 'Missing required parameters: gameId and sessionToken are mandatory strings.' },
        { status: 400 }
      );
    }

    const game = gvDb.getGameById(gameId);
    if (!game) {
      return NextResponse.json({ error: 'Game not found.' }, { status: 404 });
    }
    if (game.status !== 'PUBLISHED') {
      return NextResponse.json({ error: 'Game is not published.' }, { status: 403 });
    }

    // Never allow authenticated or unauthenticated prod callers to spoof another user's playerId
    const auth = extractAuth(req);
    const effectivePlayerId =
      auth?.userId || (IS_TEST_ENV && typeof playerId === 'string' && playerId.trim() ? playerId.trim() : undefined);

    const userAgent = req.headers.get('user-agent') || '';
    const parsedActive = typeof activeSeconds === 'number' ? activeSeconds : Number(activeSeconds);
    const safeActiveSeconds =
      Number.isFinite(parsedActive) && parsedActive >= 0 ? Math.min(parsedActive, 86400) : 0;

    // 1. Bot & Invalid Traffic (IVT) Heuristic Check
    const botCheck = detectBot(userAgent);
    let isIvt = botCheck.isBot;
    let ivtReason = botCheck.reason;

    // 2. Fetch or initialize session
    let session = gvDb.getSessionByToken(sessionToken);

    // Check heartbeat progression anomaly if session already active
    if (session && !isIvt) {
      if (session.gameId !== game.id) {
        isIvt = true;
        ivtReason = 'Session game mismatch detected';
      } else {
        const heartbeatCheck = validateHeartbeat(session.activeSeconds, parsedActive, 60);
        if (!heartbeatCheck.isValid) {
          isIvt = true;
          ivtReason = heartbeatCheck.reason;
        }
      }
    }

    const safeDevice: 'DESKTOP' | 'MOBILE' | 'TABLET' =
      deviceType === 'MOBILE' || deviceType === 'TABLET' ? deviceType : 'DESKTOP';
    const prevActiveSeconds = session ? session.activeSeconds : 0;

    // 3. Process Event Action
    if (eventType === 'SESSION_START' || !session) {
      session = gvDb.createSession({
        gameId: game.id,
        sessionToken,
        playerId: effectivePlayerId,
        ipHash,
        deviceType: safeDevice,
        referralToken: typeof referralToken === 'string' ? referralToken : undefined,
        isIvt,
        ivtReason,
      });

      gvDb.recordAnalyticsEvent({
        sessionId: session.id,
        gameId: game.id,
        eventType: 'SESSION_START',
        activeSeconds: 0,
        metadata: { userAgent, deviceType: safeDevice, referralToken },
      });
    } else if (auth?.userId && !session.playerId) {
      // Bind authenticated caller cleanly to session if created anonymously before state sync
      session.playerId = auth.userId;
    }

    if (eventType === 'HEARTBEAT' || eventType === 'SESSION_PAUSE' || eventType === 'SESSION_RESUME') {
      if (eventType === 'SESSION_PAUSE') {
        session = gvDb.pauseSession(sessionToken);
      } else if (eventType === 'SESSION_RESUME') {
        session = gvDb.resumeSession(sessionToken);
      }

      session = gvDb.updateSessionHeartbeat(sessionToken, safeActiveSeconds, isIvt, ivtReason);

      if (session) {
        gvDb.recordAnalyticsEvent({
          sessionId: session.id,
          gameId: game.id,
          eventType,
          activeSeconds: session.activeSeconds,
          metadata: { timestamp: new Date().toISOString() },
        });

        const deltaSeconds = Math.max(0, session.activeSeconds - prevActiveSeconds);
        const ownerId = session.playerId || effectivePlayerId;
        if (ownerId && deltaSeconds > 0 && !session.isIvt) {
          gvDb.recordPlayHistory(ownerId, game.id, deltaSeconds);
        }
      }
    }

    if (eventType === 'SESSION_END') {
      if (isIvt) {
        gvDb.updateSessionHeartbeat(sessionToken, prevActiveSeconds, true, ivtReason);
      }
      session = gvDb.endSession(sessionToken, isIvt ? prevActiveSeconds : safeActiveSeconds);

      if (session) {
        gvDb.recordAnalyticsEvent({
          sessionId: session.id,
          gameId: game.id,
          eventType: 'SESSION_END',
          activeSeconds: session.activeSeconds,
          metadata: { finalDuration: session.activeSeconds },
        });

        const deltaSeconds = Math.max(0, session.activeSeconds - prevActiveSeconds);
        const ownerId = session.playerId || effectivePlayerId;
        if (ownerId && deltaSeconds > 0 && !session.isIvt) {
          gvDb.recordPlayHistory(ownerId, game.id, deltaSeconds);
        }
      }
    }

    if (!session) {
      return NextResponse.json({ error: 'Failed to record session telemetry.' }, { status: 500 });
    }

    const monetizable = isEligibleForMonetization(session.activeSeconds, session.isIvt);

    return NextResponse.json({
      success: true,
      session: {
        id: session.id,
        sessionToken: session.sessionToken,
        gameId: session.gameId,
        activeSeconds: session.activeSeconds,
        isIvt: session.isIvt,
        ivtReason: session.ivtReason,
      },
      isMonetizable: monetizable,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Telemetry ingestion failed.' },
      { status: 500 }
    );
  }
}
