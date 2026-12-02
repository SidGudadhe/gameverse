import { NextRequest, NextResponse } from 'next/server';
import { gvDb } from '@/lib/database';
import { hashPassword } from '@/lib/auth';
import { checkRateLimit } from '@/lib/security/middleware';

function withNoStore(res: NextResponse): NextResponse {
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.headers.set('Pragma', 'no-cache');
  return res;
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';
  const rateLimit = checkRateLimit(`reset_password_ip_${ip}`, 10, 60000);
  if (!rateLimit.allowed) {
    const retryAfter = Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { success: false, error: 'Too many password reset attempts. Please try again later.', retryAfter },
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
    // Support both `newPassword` (API & tests) and `password` (Developer reset UI form)
    const rawPassword =
      typeof body?.newPassword === 'string' && body.newPassword
        ? body.newPassword
        : body?.password;

    if (typeof rawToken !== 'string' || !rawToken.trim() || typeof rawPassword !== 'string' || !rawPassword) {
      return withNoStore(
        NextResponse.json(
          { success: false, error: 'Token and newPassword are required.' },
          { status: 400 }
        )
      );
    }

    if (rawPassword.length < 8) {
      return withNoStore(
        NextResponse.json(
          { success: false, error: 'New password must be at least 8 characters long.' },
          { status: 400 }
        )
      );
    }

    const cleanToken = rawToken.trim();
    const newHash = await hashPassword(rawPassword);
    const success = gvDb.usePasswordResetToken(cleanToken, newHash);

    if (!success) {
      return withNoStore(
        NextResponse.json(
          { success: false, error: 'Invalid, used, or expired password reset token.' },
          { status: 400 }
        )
      );
    }

    return withNoStore(
      NextResponse.json({
        success: true,
        message: 'Password successfully updated. You may now log in with your new credentials.',
      })
    );
  } catch {
    return withNoStore(
      NextResponse.json(
        { success: false, error: 'Failed to reset password due to an unexpected error.' },
        { status: 500 }
      )
    );
  }
}
