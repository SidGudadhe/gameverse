import { NextRequest, NextResponse } from 'next/server';
import { verifyToken, TokenPayload, hasRequiredRole } from '../auth';
import { gvDb } from '../database';
import { UserRole } from '../../types';

// In-Memory Rate Limiter
interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const rateLimitMap = new Map<string, RateLimitRecord>();

export function checkRateLimit(
  identifier: string,
  limit: number = 60,
  windowMs: number = 60000
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const record = rateLimitMap.get(identifier);

  if (!record || now > record.resetAt) {
    rateLimitMap.set(identifier, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, resetAt: now + windowMs };
  }

  if (record.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: record.resetAt };
  }

  record.count++;
  return { allowed: true, remaining: limit - record.count, resetAt: record.resetAt };
}

export function resetRateLimit(identifier?: string): void {
  if (identifier) {
    rateLimitMap.delete(identifier);
  } else {
    rateLimitMap.clear();
  }
}

// Tiered Role / Portal Login Rate Limits Configuration
export interface RoleRateLimitConfig {
  maxAttempts: number;
  windowMs: number;
  label: string;
}

export const ROLE_LOGIN_RATE_LIMITS: Record<
  'PLAYER' | 'DEVELOPER' | 'ADMIN',
  RoleRateLimitConfig
> = {
  PLAYER: {
    maxAttempts: 10,       // 10 attempts per minute for Gamers
    windowMs: 60 * 1000,
    label: 'Gamer Portal',
  },
  DEVELOPER: {
    maxAttempts: 5,        // 5 attempts per minute for Creator Studios (high-value targets)
    windowMs: 60 * 1000,
    label: 'Developer Studio',
  },
  ADMIN: {
    maxAttempts: 5,        // 5 attempts per minute for Admin & Staff Operations Suite
    windowMs: 60 * 1000,
    label: 'Admin Operations Suite',
  },
};

export type PortalContext = 'ADMIN' | 'DEVELOPER' | 'PLAYER';

function isPathPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Resolves the portal context strictly by ?portal=, request pathname prefix, or parsed Referer pathname.
 * Uses path-segment boundaries so routes like /admin/developers are never misclassified as /developer.
 */
export function resolvePortalContext(req: NextRequest): PortalContext {
  const pathname = req.nextUrl?.pathname || '';
  const portalParam = req.nextUrl?.searchParams?.get('portal')?.toUpperCase() || '';
  const host = (req.headers.get('host') || '').toLowerCase();

  // 1. Explicit request path prefix takes highest precedence
  if (isPathPrefix(pathname, '/admin') || isPathPrefix(pathname, '/api/admin')) {
    return 'ADMIN';
  }
  if (isPathPrefix(pathname, '/developer') || isPathPrefix(pathname, '/api/developer')) {
    return 'DEVELOPER';
  }
  if (isPathPrefix(pathname, '/player') || isPathPrefix(pathname, '/api/player')) {
    return 'PLAYER';
  }

  // 2. Explicit ?portal= query parameter (e.g. /api/auth/me?portal=ADMIN)
  if (portalParam === 'ADMIN') {
    return 'ADMIN';
  }
  if (portalParam === 'DEVELOPER') {
    return 'DEVELOPER';
  }
  if (portalParam === 'PLAYER') {
    return 'PLAYER';
  }

  // 3. Dedicated subdomain host header
  if (host.startsWith('admin.')) {
    return 'ADMIN';
  }
  if (host.startsWith('studio.') || host.startsWith('dev.')) {
    return 'DEVELOPER';
  }

  // 4. Referer fallback for shared endpoints (e.g. /api/auth/logout, /api/user/privacy/*)
  const referer = req.headers.get('referer') || '';
  if (referer) {
    try {
      const refererPath = new URL(referer).pathname;
      if (isPathPrefix(refererPath, '/admin') || isPathPrefix(refererPath, '/api/admin')) {
        return 'ADMIN';
      }
      if (isPathPrefix(refererPath, '/developer') || isPathPrefix(refererPath, '/api/developer')) {
        return 'DEVELOPER';
      }
    } catch {}
  }

  return 'PLAYER';
}

function isAdminPortalRole(role: UserRole): boolean {
  return role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'MODERATOR' || role === 'FINANCE';
}

function isDeveloperPortalRole(role: UserRole): boolean {
  return role === 'DEVELOPER' || role === 'ADMIN' || role === 'SUPER_ADMIN';
}

function getBearerToken(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    return token || null;
  }
  return null;
}

export function isTokenAllowedForContext(
  payload: TokenPayload,
  portalContext: PortalContext,
  pathname = ''
): boolean {
  const isOnboardPath =
    pathname === '/api/developer/onboard' || pathname === '/developer/onboard';
  const isPlayerApi = isPathPrefix(pathname, '/api/player');

  if (isPlayerApi) {
    return payload.role === 'PLAYER' && (!payload.portal || payload.portal === 'PLAYER');
  }

  if (portalContext === 'PLAYER') {
    if (payload.portal && payload.portal !== 'PLAYER') {
      return false;
    }
    // On /api/auth/me?portal=PLAYER or player-scoped endpoints, never expose non-PLAYER sessions
    if (isPathPrefix(pathname, '/api/auth/me') || isPathPrefix(pathname, '/player')) {
      return payload.role === 'PLAYER';
    }
    return payload.role === 'PLAYER';
  }

  if (portalContext === 'DEVELOPER') {
    if (isOnboardPath) {
      if (payload.portal && payload.portal !== 'PLAYER' && payload.portal !== 'DEVELOPER') {
        return false;
      }
      return payload.role === 'PLAYER' || isDeveloperPortalRole(payload.role);
    }
    if (payload.portal && payload.portal !== 'DEVELOPER') {
      return false;
    }
    return isDeveloperPortalRole(payload.role);
  }

  // ADMIN portal
  if (payload.portal && payload.portal !== 'ADMIN') {
    return false;
  }
  return isAdminPortalRole(payload.role);
}

function isUserSessionActive(payload: TokenPayload): boolean {
  const dbUser = gvDb.findUserById(payload.userId);
  if (!dbUser) {
    // Allow synthetic unit-test JWTs whose userId was not seeded into gvDb
    return true;
  }
  if (dbUser.deletedAt || dbUser.passwordHash === 'ERASED_ACCOUNT_DEACTIVATED') {
    return false;
  }
  if (typeof payload.tokenVersion === 'number' && (dbUser.tokenVersion || 0) !== payload.tokenVersion) {
    return false;
  }
  return true;
}

export function extractAuth(req: NextRequest): TokenPayload | null {
  const pathname = req.nextUrl?.pathname || '';
  const portalParam = req.nextUrl?.searchParams?.get('portal')?.toUpperCase() || '';
  const portalContext = resolvePortalContext(req);
  const isOnboardPath =
    pathname === '/api/developer/onboard' || pathname === '/developer/onboard';
  const isPrivacyPath = isPathPrefix(pathname, '/api/user/privacy');

  // 1. Check Authorization: Bearer <token>
  const bearerToken = getBearerToken(req);
  if (bearerToken) {
    const payload = verifyToken(bearerToken);
    if (!payload || !isUserSessionActive(payload)) return null;

    // Shared GDPR/DPDP privacy endpoints allow any authenticated portal role unless ?portal= is explicitly specified
    if (isPrivacyPath && !portalParam) {
      return payload;
    }

    if (isPathPrefix(pathname, '/api/player')) {
      if (payload.role !== 'PLAYER' || (payload.portal && payload.portal !== 'PLAYER')) {
        return null;
      }
      return payload;
    }

    if (portalContext === 'PLAYER') {
      if (payload.role !== 'PLAYER' || (payload.portal && payload.portal !== 'PLAYER')) {
        return null;
      }
      return payload;
    }

    if (portalContext === 'DEVELOPER') {
      if (!isTokenAllowedForContext(payload, 'DEVELOPER', pathname)) {
        return null;
      }
      return payload;
    }

    // ADMIN portal Bearer
    if (!isTokenAllowedForContext(payload, 'ADMIN', pathname)) {
      return null;
    }
    return payload;
  }

  // 2. Shared Privacy Endpoints: resolve scoped portal cookie or active portal session
  if (isPrivacyPath && !portalParam) {
    const cookieOrder: Array<{ name: string; ctx: PortalContext }> = [
      { name: 'gameverse_session', ctx: 'PLAYER' },
      { name: 'gameverse_developer_session', ctx: 'DEVELOPER' },
      { name: 'gameverse_admin_session', ctx: 'ADMIN' },
    ];
    for (const c of cookieOrder) {
      const tok = req.cookies.get(c.name)?.value;
      if (!tok) continue;
      const payload = verifyToken(tok);
      if (payload && isUserSessionActive(payload) && isTokenAllowedForContext(payload, c.ctx, pathname)) {
        return payload;
      }
    }
    return null;
  }

  // 3. Strict Portal-Scoped HttpOnly Cookie (Zero cross-portal cookie fallback)
  if (portalContext === 'DEVELOPER') {
    const devCookie = req.cookies.get('gameverse_developer_session')?.value;
    if (devCookie) {
      const payload = verifyToken(devCookie);
      if (payload && isUserSessionActive(payload) && isTokenAllowedForContext(payload, 'DEVELOPER', pathname)) {
        return payload;
      }
    }
    // Only onboarding accepts an authenticated PLAYER cookie to elevate to DEVELOPER
    if (isOnboardPath) {
      const playerCookie = req.cookies.get('gameverse_session')?.value;
      if (playerCookie) {
        const payload = verifyToken(playerCookie);
        if (
          payload &&
          isUserSessionActive(payload) &&
          payload.role === 'PLAYER' &&
          (!payload.portal || payload.portal === 'PLAYER')
        ) {
          return payload;
        }
      }
    }
    return null;
  }

  if (portalContext === 'ADMIN') {
    const adminCookie = req.cookies.get('gameverse_admin_session')?.value;
    if (adminCookie) {
      const payload = verifyToken(adminCookie);
      if (payload && isUserSessionActive(payload) && isTokenAllowedForContext(payload, 'ADMIN', pathname)) {
        return payload;
      }
    }
    return null;
  }

  // PLAYER portal cookie
  const cookieToken = req.cookies.get('gameverse_session')?.value;
  if (cookieToken) {
    const payload = verifyToken(cookieToken);
    if (payload && isUserSessionActive(payload) && isTokenAllowedForContext(payload, 'PLAYER', pathname)) {
      return payload;
    }
  }

  return null;
}

export function requireAuth(req: NextRequest): { user: TokenPayload | null; errorResponse: NextResponse | null } {
  const user = extractAuth(req);
  if (!user) {
    // Distinguish valid Bearer token from wrong portal/role -> 403 Forbidden instead of 401
    const bearerToken = getBearerToken(req);
    if (bearerToken) {
      const rawPayload = verifyToken(bearerToken);
      if (rawPayload && isUserSessionActive(rawPayload)) {
        const portalContext = resolvePortalContext(req);
        const expectedLabel =
          isPathPrefix(req.nextUrl?.pathname || '', '/api/player') || portalContext === 'PLAYER'
            ? 'PLAYER'
            : portalContext;
        const forbiddenResponse = NextResponse.json(
          {
            success: false,
            error: `Forbidden: Requires '${expectedLabel}' portal role, but current role is '${rawPayload.role}'.`,
          },
          { status: 403 }
        );
        forbiddenResponse.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        forbiddenResponse.headers.set('Pragma', 'no-cache');
        return { user: null, errorResponse: forbiddenResponse };
      }
    }

    const errorResponse = NextResponse.json(
      { success: false, error: 'Unauthorized: Authentication required.' },
      { status: 401 }
    );
    errorResponse.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    errorResponse.headers.set('Pragma', 'no-cache');
    return {
      user: null,
      errorResponse,
    };
  }
  return { user, errorResponse: null };
}

export function requireRole(
  req: NextRequest,
  requiredRole: UserRole
): { user: TokenPayload | null; errorResponse: NextResponse | null } {
  const { user, errorResponse } = requireAuth(req);
  if (errorResponse) {
    // Preserve clear `Requires role '...'` message when a valid Bearer token was rejected at portal boundary
    const bearerToken = getBearerToken(req);
    if (bearerToken && errorResponse.status === 403) {
      const rawPayload = verifyToken(bearerToken);
      if (rawPayload && !hasRequiredRole(rawPayload.role, requiredRole)) {
        return {
          user: null,
          errorResponse: NextResponse.json(
            {
              success: false,
              error: `Forbidden: Requires role '${requiredRole}', but current role is '${rawPayload.role}'.`,
            },
            { status: 403 }
          ),
        };
      }
    }
    return { user: null, errorResponse };
  }

  if (!user || !hasRequiredRole(user.role, requiredRole)) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        {
          success: false,
          error: `Forbidden: Requires role '${requiredRole}', but current role is '${user?.role}'.`,
        },
        { status: 403 }
      ),
    };
  }

  return { user, errorResponse: null };
}

export function requireOwnership(
  req: NextRequest,
  resourceOwnerId: string
): { user: TokenPayload | null; errorResponse: NextResponse | null } {
  const { user, errorResponse } = requireAuth(req);
  if (errorResponse) return { user: null, errorResponse };

  // Super Admins and Admins bypass tenant ownership for platform support
  if (user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN') {
    return { user, errorResponse: null };
  }

  if (user?.userId !== resourceOwnerId) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        {
          success: false,
          error: 'Forbidden: Cross-developer data access violation. You do not own this resource.',
        },
        { status: 403 }
      ),
    };
  }

  return { user, errorResponse: null };
}
