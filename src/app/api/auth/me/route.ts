import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, resolvePortalContext, isTokenAllowedForContext } from '@/lib/security/middleware';
import { gvDb } from '@/lib/database';

export const dynamic = 'force-dynamic';

function withNoStore(res: NextResponse): NextResponse {
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.headers.set('Pragma', 'no-cache');
  res.headers.set('Expires', '0');
  return res;
}

export async function GET(req: NextRequest) {
  const { user, errorResponse } = requireAuth(req);
  if (errorResponse) return withNoStore(errorResponse);

  const portalContext = resolvePortalContext(req);
  const dbUser = gvDb.findUserById(user!.userId);

  if (!dbUser) {
    return withNoStore(
      NextResponse.json({ success: false, error: 'User not found.' }, { status: 404 })
    );
  }

  // Enforce strict live DB role check matching the requested portal (never cross-swap accounts)
  const dbRoleMatchesPortal = isTokenAllowedForContext(
    { userId: dbUser.id, email: dbUser.email, role: dbUser.role, name: dbUser.name, portal: user!.portal },
    portalContext,
    req.nextUrl?.pathname || '/api/auth/me'
  );

  if (!dbRoleMatchesPortal) {
    return withNoStore(
      NextResponse.json(
        { success: false, error: `Unauthorized: ${portalContext} portal session required.` },
        { status: 401 }
      )
    );
  }

  return withNoStore(
    NextResponse.json({
      success: true,
      user: {
        id: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        role: dbUser.role,
        emailVerified: dbUser.emailVerified,
        twoFactorEnabled: dbUser.twoFactorEnabled,
      },
    })
  );
}
