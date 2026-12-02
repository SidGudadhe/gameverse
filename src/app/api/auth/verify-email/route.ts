import { NextRequest, NextResponse } from 'next/server';
import { gvDb } from '@/lib/database';
import { checkRateLimit } from '@/lib/security/middleware';

function withNoStore(res: NextResponse): NextResponse {
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.headers.set('Pragma', 'no-cache');
  return res;
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';
  const rateLimit = checkRateLimit(`verify_email_ip_${ip}`, 15, 60000);
  if (!rateLimit.allowed) {
    const retryAfter = Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { success: false, error: 'Too many verification attempts. Please try again later.', retryAfter },
      { status: 429 }
    );
    res.headers.set('Retry-After', retryAfter.toString());
    return withNoStore(res);
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return withNoStore(
      NextResponse.json({ success: false, error: 'Invalid JSON request payload.' }, { status: 400 })
    );
  }

  try {
    const rawToken = body?.token;
    if (typeof rawToken !== 'string' || !rawToken.trim()) {
      return withNoStore(
        NextResponse.json({ success: false, error: 'Verification token is required.' }, { status: 400 })
      );
    }

    const verifiedUser = gvDb.verifyEmailToken(rawToken.trim());
    if (!verifiedUser) {
      return withNoStore(
        NextResponse.json(
          { success: false, error: 'Invalid or expired email verification token.' },
          { status: 400 }
        )
      );
    }

    gvDb.logAudit({
      actorId: verifiedUser.id,
      actorName: verifiedUser.name,
      action: 'EMAIL_VERIFIED',
      targetType: 'USER',
      targetId: verifiedUser.id,
      details: {},
      ipAddress: ip,
    });

    return withNoStore(
      NextResponse.json({
        success: true,
        message: 'Email address successfully verified.',
        user: {
          id: verifiedUser.id,
          email: verifiedUser.email,
          emailVerified: true,
        },
      })
    );
  } catch {
    return withNoStore(
      NextResponse.json(
        { success: false, error: 'Email verification failed due to an unexpected error.' },
        { status: 500 }
      )
    );
  }
}
