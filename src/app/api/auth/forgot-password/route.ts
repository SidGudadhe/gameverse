import { NextRequest, NextResponse } from 'next/server';
import { gvDb } from '@/lib/database';
import { checkRateLimit, resolvePortalContext } from '@/lib/security/middleware';

const GENERIC_SUCCESS_MESSAGE =
  'If an account exists with this email, a password reset link has been dispatched.';

function withNoStore(res: NextResponse): NextResponse {
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.headers.set('Pragma', 'no-cache');
  return res;
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';
  const ipLimit = checkRateLimit(`forgot_password_ip_${ip}`, 10, 60000);
  if (!ipLimit.allowed) {
    const retryAfter = Math.max(1, Math.ceil((ipLimit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { success: false, error: 'Too many password reset requests. Please try again later.', retryAfter },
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
    const rawEmail = body?.email;
    if (typeof rawEmail !== 'string' || !rawEmail.trim()) {
      return withNoStore(
        NextResponse.json({ success: false, error: 'Email address is required.' }, { status: 400 })
      );
    }

    const cleanEmail = rawEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return withNoStore(
        NextResponse.json({ success: false, error: 'Please provide a valid email address.' }, { status: 400 })
      );
    }

    const rawPortal = typeof body?.portal === 'string' ? body.portal.toUpperCase() : '';
    const portal: 'PLAYER' | 'DEVELOPER' | 'ADMIN' =
      rawPortal === 'PLAYER' || rawPortal === 'DEVELOPER' || rawPortal === 'ADMIN'
        ? rawPortal
        : resolvePortalContext(req);

    const emailLimit = checkRateLimit(`forgot_password_email_${portal}_${cleanEmail}`, 5, 60000);
    if (!emailLimit.allowed) {
      const retryAfter = Math.max(1, Math.ceil((emailLimit.resetAt - Date.now()) / 1000));
      const res = NextResponse.json(
        { success: false, error: 'Too many password reset requests. Please try again later.', retryAfter },
        { status: 429 }
      );
      res.headers.set('Retry-After', retryAfter.toString());
      return withNoStore(res);
    }

    let user = undefined;
    if (portal === 'PLAYER' || portal === 'DEVELOPER') {
      user = gvDb.findUserByEmailAndRole(cleanEmail, portal);
    } else {
      user = gvDb.state.users.find(
        (u) =>
          u.email.trim().toLowerCase() === cleanEmail &&
          (u.role === 'ADMIN' ||
            u.role === 'SUPER_ADMIN' ||
            u.role === 'MODERATOR' ||
            u.role === 'FINANCE')
      );
    }

    // Identical response body whether the account exists or not (prevents account enumeration)
    if (!user) {
      return withNoStore(
        NextResponse.json({
          success: true,
          message: GENERIC_SUCCESS_MESSAGE,
        })
      );
    }

    const resetToken = gvDb.createPasswordResetToken(cleanEmail, portal);
    const isTestEnv = process.env.NODE_ENV === 'test' || process.env.VITEST === 'true';

    gvDb.logAudit({
      actorId: user.id,
      actorName: user.name,
      action: 'PASSWORD_RESET_REQUESTED',
      targetType: 'USER',
      targetId: user.id,
      details: { portal },
      ipAddress: ip,
    });

    return withNoStore(
      NextResponse.json({
        success: true,
        message: GENERIC_SUCCESS_MESSAGE,
        ...(isTestEnv ? { resetToken: resetToken.token } : {}),
      })
    );
  } catch {
    return withNoStore(
      NextResponse.json(
        { success: false, error: 'Password reset request failed due to an unexpected error.' },
        { status: 500 }
      )
    );
  }
}
