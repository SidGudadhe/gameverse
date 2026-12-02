import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, requireRole } from '@/lib/security/middleware';
import { sanitizePlainText } from '@/lib/community';
import { claimBetaInvitation, verifyBetaInvitation } from '@/lib/beta';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = requireRole(req, 'DEVELOPER');
    if (errorResponse) return errorResponse;

    const rate = checkRateLimit(`dev_beta_claim:${user!.userId}`, 15, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many beta verification attempts. Please wait a minute.' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
    }
    const token = sanitizePlainText((body as any).token, 64);

    if (!token) {
      return NextResponse.json(
        { success: false, error: 'Beta invitation code is required.' },
        { status: 400 }
      );
    }

    const result = claimBetaInvitation(token, user!.userId);
    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Private Beta Access verified and claimed successfully!',
      studioName: result.studioName,
      status: 'VERIFIED_BETA_CREATOR',
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to claim beta code.' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = requireRole(req, 'DEVELOPER');
    if (errorResponse) return errorResponse;

    const rate = checkRateLimit(`dev_beta_verify:${user!.userId}`, 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many beta check requests.' },
        { status: 429 }
      );
    }

    const url = new URL(req.url);
    const token = sanitizePlainText(url.searchParams.get('token') || '', 64);

    if (!token) {
      return NextResponse.json(
        { success: false, error: 'Query parameter "token" is required.' },
        { status: 400 }
      );
    }

    const check = verifyBetaInvitation(token);
    return NextResponse.json(check);
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to verify code.' },
      { status: 500 }
    );
  }
}
