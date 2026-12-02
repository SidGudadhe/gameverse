import { NextRequest, NextResponse } from 'next/server';
import { extractAuth, resolvePortalContext, PortalContext } from '@/lib/security/middleware';
import { verifyToken } from '@/lib/auth';
import { gvDb } from '@/lib/database';

type LogoutScope = PortalContext | 'ALL';

function withNoStore(res: NextResponse): NextResponse {
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.headers.set('Pragma', 'no-cache');
  return res;
}

export async function POST(req: NextRequest) {
  let explicitPortal: string | undefined;
  try {
    const body = await req.json();
    if (body && typeof body.portal === 'string') {
      explicitPortal = body.portal.trim().toUpperCase();
    }
  } catch {}

  const queryPortal = req.nextUrl?.searchParams?.get('portal')?.trim().toUpperCase();
  const candidate = explicitPortal || queryPortal;
  const targetScope: LogoutScope =
    candidate === 'PLAYER' || candidate === 'DEVELOPER' || candidate === 'ADMIN' || candidate === 'ALL'
      ? candidate
      : resolvePortalContext(req);

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';

  // Resolve actor matching the logout scope (or fall back to extractAuth)
  let actor = extractAuth(req);
  if (targetScope === 'DEVELOPER') {
    const tok = req.cookies.get('gameverse_developer_session')?.value;
    actor = (tok && verifyToken(tok)) || actor;
  } else if (targetScope === 'ADMIN') {
    const tok = req.cookies.get('gameverse_admin_session')?.value;
    actor = (tok && verifyToken(tok)) || actor;
  } else if (targetScope === 'PLAYER') {
    const tok = req.cookies.get('gameverse_session')?.value;
    actor = (tok && verifyToken(tok)) || actor;
  }

  if (actor) {
    gvDb.logAudit({
      actorId: actor.userId,
      actorName: actor.name,
      action: 'USER_LOGOUT',
      targetType: 'USER',
      targetId: actor.userId,
      details: { portal: targetScope },
      ipAddress: ip,
    });
  }

  const response = NextResponse.json({
    success: true,
    portal: targetScope,
    message: 'Logged out successfully.',
  });

  if (targetScope === 'ALL') {
    response.cookies.delete('gameverse_session');
    response.cookies.delete('gameverse_developer_session');
    response.cookies.delete('gameverse_admin_session');
    return withNoStore(response);
  }

  const legacySession = req.cookies.get('gameverse_session')?.value;
  const legacyPayload = legacySession ? verifyToken(legacySession) : null;

  if (targetScope === 'DEVELOPER') {
    response.cookies.delete('gameverse_developer_session');
    if (legacyPayload?.role === 'DEVELOPER') {
      response.cookies.delete('gameverse_session');
    }
  } else if (targetScope === 'ADMIN') {
    response.cookies.delete('gameverse_admin_session');
    if (
      legacyPayload &&
      (legacyPayload.role === 'ADMIN' ||
        legacyPayload.role === 'SUPER_ADMIN' ||
        legacyPayload.role === 'MODERATOR' ||
        legacyPayload.role === 'FINANCE')
    ) {
      response.cookies.delete('gameverse_session');
    }
  } else {
    response.cookies.delete('gameverse_session');
  }

  return withNoStore(response);
}
