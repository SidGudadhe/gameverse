import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, requireAuth } from '@/lib/security/middleware';
import { gvDb } from '@/lib/database';
import { hasUnsafeHtmlOrScheme, sanitizePlainText } from '@/lib/community';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    // Strictly require gamer authentication! Anonymous guests cannot submit game requests without an account.
    const { user, errorResponse } = requireAuth(req);
    if (errorResponse) {
      if (errorResponse.status === 403) {
        return errorResponse;
      }
      return NextResponse.json(
        {
          success: false,
          error: 'Authentication required: You must have an account to request new game titles. Please sign in or register.',
        },
        { status: 401 }
      );
    }

    const rate = checkRateLimit(`game_req:${user!.userId}`, 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many game requests. Please try again in a minute.' },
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

    const rawInput = (body as any).title !== undefined ? (body as any).title : (body as any).query;
    if (rawInput !== undefined && typeof rawInput !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Game title must be a valid string.' },
        { status: 400 }
      );
    }
    if (typeof rawInput === 'string' && hasUnsafeHtmlOrScheme(rawInput)) {
      return NextResponse.json(
        { success: false, error: 'Game title contains invalid characters.' },
        { status: 400 }
      );
    }
    const title = sanitizePlainText(rawInput || '', 150);

    if (!title) {
      return NextResponse.json(
        { success: false, error: 'Game title is required to submit a request.' },
        { status: 400 }
      );
    }

    if (title.length < 2) {
      return NextResponse.json(
        { success: false, error: 'Game title must be at least 2 characters.' },
        { status: 400 }
      );
    }

    const recorded = gvDb.recordGameRequest({
      userId: user!.userId,
      title,
      userName: user!.name,
      userEmail: user!.email,
    });

    return NextResponse.json({
      success: true,
      message: `Your request for "${title}" has been submitted successfully!`,
      request: recorded,
    });
  } catch (err: any) {
    console.error('Error recording game request:', err);
    return NextResponse.json(
      { success: false, error: 'Internal server error processing title request' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = requireAuth(req);
    if (errorResponse) {
      if (errorResponse.status === 403) {
        return errorResponse;
      }
      return NextResponse.json(
        { success: false, error: 'Authentication required' },
        { status: 401 }
      );
    }

    const requests = gvDb.getGameRequests(user!.userId);
    return NextResponse.json({
      success: true,
      requests,
    });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch game requests' }, { status: 500 });
  }
}
