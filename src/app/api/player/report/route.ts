import { NextRequest, NextResponse } from 'next/server';
import { gvDb } from '@/lib/database';
import { checkRateLimit, extractAuth } from '@/lib/security/middleware';
import { sanitizePlainText } from '@/lib/community';

export async function POST(req: NextRequest) {
  try {
    const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1';
    const rate = checkRateLimit(`player_report:${ipAddress}`, 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many report submissions. Please try again later.' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { error: 'Invalid JSON request payload' },
        { status: 400 }
      );
    }

    const { gameId, gameSlug, reason, details } = body as Record<string, any>;

    if ((!gameId || typeof gameId !== 'string') && (!gameSlug || typeof gameSlug !== 'string')) {
      return NextResponse.json(
        { error: 'Missing game identifier' },
        { status: 400 }
      );
    }

    const cleanReason = sanitizePlainText(reason, 100);
    if (!cleanReason) {
      return NextResponse.json(
        { error: 'Report reason is required' },
        { status: 400 }
      );
    }

    const cleanDetails = typeof details === 'string' ? sanitizePlainText(details, 1000) : '';
    const game =
      (typeof gameId === 'string' && gameId.trim() ? gvDb.getGameById(gameId.trim()) : undefined) ||
      (typeof gameSlug === 'string' && gameSlug.trim() ? gvDb.getGameBySlug(gameSlug.trim()) : undefined);

    if (!game || game.status !== 'PUBLISHED') {
      return NextResponse.json(
        { error: 'Game not found' },
        { status: 404 }
      );
    }

    const reporter = extractAuth(req);

    // Log the audit event
    gvDb.logAudit({
      actorId: reporter?.userId || 'usr-anonymous-player',
      actorName: reporter?.name || 'Player',
      actorRole: reporter?.role || 'PLAYER',
      action: 'GAME_REPORTED',
      targetType: 'GAME',
      targetId: game.id,
      details: {
        gameTitle: game.title,
        gameSlug: game.slug,
        reason: cleanReason,
        details: cleanDetails,
        reportedAt: new Date().toISOString(),
      },
      ipAddress,
    });

    // File a technical support ticket so admin/developer can track it
    try {
      gvDb.createSupportTicket({
        creatorId: game.developerId,
        subject: `Player Bug Report: ${game.title} - ${cleanReason}`,
        category: 'TECHNICAL',
        message: `Reason: ${cleanReason}\nDetails: ${cleanDetails || 'None provided'}\nGame Slug: ${game.slug}\nReported on: ${new Date().toISOString()}`,
      });
    } catch {
      // Non-blocking
    }

    return NextResponse.json({
      success: true,
      message: 'Report received successfully',
    });
  } catch (error: any) {
    console.error('Failed to submit game report:', error);
    return NextResponse.json(
      { error: 'Internal server error while processing report' },
      { status: 500 }
    );
  }
}
