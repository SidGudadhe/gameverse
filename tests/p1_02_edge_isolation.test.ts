import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware } from '../src/middleware';
import {
  generateToken,
  verifyToken,
  verifyPending2faToken,
  hasRequiredRole,
} from '../src/lib/auth';
import {
  extractAuth,
  requireAuth,
  requireRole,
  resolvePortalContext,
} from '../src/lib/security/middleware';
import { GET as getAdminSubmissions } from '../src/app/api/admin/submissions/route';
import { POST as reviewSubmission } from '../src/app/api/admin/submissions/[id]/review/route';
import { GET as getAdminDevelopers } from '../src/app/api/admin/developers/route';
import { GET as getPlayerPayouts, POST as postPlayerPayouts } from '../src/app/api/player/payouts/route';
import { POST as postPlayerFavorite } from '../src/app/api/player/favorites/route';
import { evaluateNavigationAccess, normalizePortalPath } from '../src/components/NavigationGuard';

describe('P1-02: Edge Middleware HMAC, Cookie Isolation, RBAC Separation & NavigationGuard', () => {
  const playerToken = generateToken({
    userId: 'usr-p102-player',
    email: 'p102player@gamer.com',
    role: 'PLAYER',
    name: 'P102 Player',
    portal: 'PLAYER',
  });

  const devToken = generateToken({
    userId: 'usr-p102-dev',
    email: 'p102dev@studio.com',
    role: 'DEVELOPER',
    name: 'P102 Dev',
    portal: 'DEVELOPER',
  });

  const adminToken = generateToken({
    userId: 'usr-p102-admin',
    email: 'p102admin@gameverse.com',
    role: 'ADMIN',
    name: 'P102 Admin',
    portal: 'ADMIN',
  });

  const financeToken = generateToken({
    userId: 'usr-p102-finance',
    email: 'p102finance@gameverse.com',
    role: 'FINANCE',
    name: 'P102 Finance',
    portal: 'ADMIN',
  });

  const moderatorToken = generateToken({
    userId: 'usr-p102-mod',
    email: 'p102mod@gameverse.com',
    role: 'MODERATOR',
    name: 'P102 Mod',
    portal: 'ADMIN',
  });

  const pending2faAdminToken = generateToken({
    userId: 'usr-p102-admin',
    email: 'p102admin@gameverse.com',
    role: 'ADMIN',
    name: 'P102 Admin',
    portal: 'ADMIN',
    pending2fa: true,
  });

  // 1. Edge HMAC Signature Verification & Forgery Rejection
  it('1. should reject forged/unsigned JWTs and alg=none tokens in Edge middleware', async () => {
    const forgedPayload = Buffer.from(
      JSON.stringify({
        userId: 'usr-admin-1',
        role: 'ADMIN',
        exp: Math.floor(Date.now() / 1000) + 3600,
      })
    ).toString('base64url');
    const forgedHeader = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const algNoneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');

    const forgedCookieToken = `${forgedHeader}.${forgedPayload}.invalidsignature`;
    const algNoneToken = `${algNoneHeader}.${forgedPayload}.`;

    const resAdminForged = await middleware(
      new NextRequest('http://localhost:3000/admin/audit-logs', {
        headers: { cookie: `gameverse_admin_session=${forgedCookieToken}` },
      })
    );
    expect(resAdminForged.status).toBe(307);
    expect(resAdminForged.headers.get('location')).toContain('/admin/auth/login');

    const resAdminApiNone = await middleware(
      new NextRequest('http://localhost:3000/api/admin/submissions', {
        headers: { authorization: `Bearer ${algNoneToken}` },
      })
    );
    expect(resAdminApiNone.status).toBe(401);

    // Valid token with tampered payload must fail HMAC verification
    const parts = adminToken.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        userId: 'usr-attacker',
        role: 'SUPER_ADMIN',
        exp: Math.floor(Date.now() / 1000) + 3600,
      })
    ).toString('base64url');
    const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;

    const resTampered = await middleware(
      new NextRequest('http://localhost:3000/api/admin/audit-logs', {
        headers: { cookie: `gameverse_admin_session=${tamperedToken}` },
      })
    );
    expect(resTampered.status).toBe(401);
  });

  // 2. pending2fa Token Rejection Across Edge, verifyToken(), extractAuth(), requireAuth()
  it('2. should reject pending2fa tokens everywhere except explicit verifyPending2faToken()', async () => {
    expect(verifyToken(pending2faAdminToken)).toBeNull();
    expect(verifyPending2faToken(pending2faAdminToken)?.userId).toBe('usr-p102-admin');

    const edgeRes = await middleware(
      new NextRequest('http://localhost:3000/api/admin/submissions', {
        headers: { authorization: `Bearer ${pending2faAdminToken}` },
      })
    );
    expect(edgeRes.status).toBe(401);

    const apiReq = new NextRequest('http://localhost:3000/api/admin/submissions', {
      headers: { authorization: `Bearer ${pending2faAdminToken}` },
    });
    expect(extractAuth(apiReq)).toBeNull();
    expect(requireAuth(apiReq).errorResponse?.status).toBe(401);
  });

  // 3. Zero Silent Cross-Portal Cookie Fallback
  it('3. should enforce strict cookie isolation with zero cross-portal cookie fallback', async () => {
    // Player cookie cannot access /api/developer/* or /api/admin/*
    const devApiWithPlayerCookie = await middleware(
      new NextRequest('http://localhost:3000/api/developer/games', {
        headers: { cookie: `gameverse_session=${playerToken}` },
      })
    );
    expect(devApiWithPlayerCookie.status).toBe(401);

    const devUploadWithNoCookie = await middleware(
      new NextRequest('http://localhost:3000/api/developer/upload', { method: 'POST' })
    );
    expect(devUploadWithNoCookie.status).toBe(401);

    const adminApiWithDevCookie = await middleware(
      new NextRequest('http://localhost:3000/api/admin/submissions', {
        headers: { cookie: `gameverse_developer_session=${devToken}` },
      })
    );
    expect(adminApiWithDevCookie.status).toBe(401);

    // Paths containing dots (e.g. /api/admin/developers/john.doe) must NEVER bypass Edge auth
    const adminDottedIdUnauth = await middleware(
      new NextRequest('http://localhost:3000/api/admin/developers/john.doe')
    );
    expect(adminDottedIdUnauth.status).toBe(401);

    // Developer/Admin cookies cannot access /player/payouts or /api/player/*
    const playerPageWithDevCookie = await middleware(
      new NextRequest('http://localhost:3000/player/payouts', {
        headers: { cookie: `gameverse_developer_session=${devToken}` },
      })
    );
    expect(playerPageWithDevCookie.status).toBe(307);
    expect(playerPageWithDevCookie.headers.get('location')).toContain('/auth/login');

    const playerApiWithAdminCookie = await middleware(
      new NextRequest('http://localhost:3000/api/player/payouts', {
        headers: { cookie: `gameverse_admin_session=${adminToken}` },
      })
    );
    expect(playerApiWithAdminCookie.status).toBe(401);

    // extractAuth must ignore Referer spoofing on /api/player/*
    const spoofedRefererReq = new NextRequest('http://localhost:3000/api/player/payouts', {
      headers: {
        referer: 'http://localhost:3000/admin',
        cookie: `gameverse_admin_session=${adminToken}`,
      },
    });
    expect(resolvePortalContext(spoofedRefererReq)).toBe('PLAYER');
    expect(extractAuth(spoofedRefererReq)).toBeNull();
  });

  // 4. Cross-Role Bearer Denial on /api/player/*
  it('4. should reject Developer and Admin Bearer tokens on /api/player/* routes', async () => {
    const devToPlayerGet = await getPlayerPayouts(
      new NextRequest('http://localhost:3000/api/player/payouts', {
        headers: { authorization: `Bearer ${devToken}` },
      })
    );
    expect([401, 403]).toContain(devToPlayerGet.status);

    const devToPlayerPost = await postPlayerPayouts(
      new NextRequest('http://localhost:3000/api/player/payouts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${devToken}`,
        },
        body: JSON.stringify({ action: 'SAVE_METHOD', method: 'UPI', accountDetails: 'a@upi' }),
      })
    );
    expect(devToPlayerPost.status).toBe(403);

    const adminToPlayerFav = await postPlayerFavorite(
      new NextRequest('http://localhost:3000/api/player/favorites', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ gameId: 'game-cyber-runner' }),
      })
    );
    expect(adminToPlayerFav.status).toBe(403);

    const edgeDevToPlayerApi = await middleware(
      new NextRequest('http://localhost:3000/api/player/win', {
        method: 'POST',
        headers: { authorization: `Bearer ${devToken}` },
      })
    );
    expect(edgeDevToPlayerApi.status).toBe(403);
  });

  // 5. FINANCE vs MODERATOR Separation
  it('5. should separate FINANCE and MODERATOR roles cleanly', async () => {
    expect(hasRequiredRole('FINANCE', 'MODERATOR')).toBe(false);
    expect(hasRequiredRole('MODERATOR', 'FINANCE')).toBe(false);
    expect(hasRequiredRole('FINANCE', 'DEVELOPER')).toBe(false);
    expect(hasRequiredRole('FINANCE', 'ADMIN')).toBe(false);
    expect(hasRequiredRole('FINANCE', 'FINANCE')).toBe(true);
    expect(hasRequiredRole('MODERATOR', 'MODERATOR')).toBe(true);
    expect(hasRequiredRole('ADMIN', 'FINANCE')).toBe(true);
    expect(hasRequiredRole('ADMIN', 'MODERATOR')).toBe(true);
    expect(hasRequiredRole('SUPER_ADMIN', 'FINANCE')).toBe(true);

    // FINANCE cannot access submission queue, review action, or developer directory
    const finSubs = await getAdminSubmissions(
      new NextRequest('http://localhost:3000/api/admin/submissions', {
        headers: { authorization: `Bearer ${financeToken}` },
      })
    );
    expect(finSubs.status).toBe(403);

    const finReview = await reviewSubmission(
      new NextRequest('http://localhost:3000/api/admin/submissions/sub-1/review', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${financeToken}`,
        },
        body: JSON.stringify({ decision: 'APPROVE' }),
      }),
      { params: { id: 'sub-1' } }
    );
    expect(finReview.status).toBe(403);

    const finDevs = await getAdminDevelopers(
      new NextRequest('http://localhost:3000/api/admin/developers', {
        headers: { authorization: `Bearer ${financeToken}` },
      })
    );
    expect(finDevs.status).toBe(403);

    // Edge middleware blocks FINANCE on /api/admin/submissions (403) while allowing /api/admin/finance
    const edgeFinSubs = await middleware(
      new NextRequest('http://localhost:3000/api/admin/submissions', {
        headers: { cookie: `gameverse_admin_session=${financeToken}` },
      })
    );
    expect(edgeFinSubs.status).toBe(403);

    const edgeFinOverview = await middleware(
      new NextRequest('http://localhost:3000/api/admin/finance', {
        headers: { cookie: `gameverse_admin_session=${financeToken}` },
      })
    );
    expect(edgeFinOverview.status).toBe(200);

    // MODERATOR passes requireRole(req, 'MODERATOR') but fails requireRole(req, 'FINANCE')
    const modCheck = requireRole(
      new NextRequest('http://localhost:3000/api/admin/submissions', {
        headers: { authorization: `Bearer ${moderatorToken}` },
      }),
      'MODERATOR'
    );
    expect(modCheck.errorResponse).toBeNull();

    const modFinCheck = requireRole(
      new NextRequest('http://localhost:3000/api/admin/finance', {
        headers: { authorization: `Bearer ${moderatorToken}` },
      }),
      'FINANCE'
    );
    expect(modFinCheck.errorResponse?.status).toBe(403);
  });

  // 6. Subdomain Full-Pipeline Gate & Security Headers
  it('6. should apply auth gating and CSP/security headers on subdomain rewrites', async () => {
    const unauthAdminSub = await middleware(
      new NextRequest('http://admin.gameverse.com/', {
        headers: { host: 'admin.gameverse.com' },
      })
    );
    expect(unauthAdminSub.status).toBe(307);
    expect(unauthAdminSub.headers.get('location')).toContain('/admin/auth/login');

    const authAdminSub = await middleware(
      new NextRequest('http://admin.gameverse.com/audit-logs', {
        headers: {
          host: 'admin.gameverse.com',
          cookie: `gameverse_admin_session=${adminToken}`,
        },
      })
    );
    expect(authAdminSub.status).toBe(200);
    expect(authAdminSub.headers.get('x-middleware-rewrite')).toContain('/admin/audit-logs');
    expect(authAdminSub.headers.get('x-content-type-options')).toBe('nosniff');
    expect(authAdminSub.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(authAdminSub.headers.get('content-security-policy')).toContain("frame-ancestors 'self'");

    const unauthStudioGames = await middleware(
      new NextRequest('http://studio.gameverse.com/games', {
        headers: { host: 'studio.gameverse.com' },
      })
    );
    expect(unauthStudioGames.status).toBe(307);
    expect(unauthStudioGames.headers.get('location')).toContain('/developer/auth/login');
  });

  // 7. NavigationGuard Cross-Role Protection & Public /player/[username] Preservation
  it('7. should allow public /player/[username] profiles while protecting private & cross-role routes', async () => {
    // Public /player/[username] MUST NEVER be blocked (even if username starts with profile/payouts)
    expect(
      evaluateNavigationAccess('/player/cyber_ninja', 'localhost', {
        isAuthenticated: false,
        role: 'GUEST',
        loading: false,
      })
    ).toBeNull();
    expect(
      evaluateNavigationAccess('/player/profile_king', 'localhost', {
        isAuthenticated: false,
        role: 'GUEST',
        loading: false,
      })
    ).toBeNull();
    expect(
      evaluateNavigationAccess('/player/cyber_ninja', 'localhost', {
        isAuthenticated: true,
        role: 'DEVELOPER',
        loading: false,
      })
    ).toBeNull();

    // Edge middleware must also allow /player/[username] unauthenticated
    const publicProfileEdge = await middleware(
      new NextRequest('http://localhost:3000/player/cyber_ninja')
    );
    expect(publicProfileEdge.status).toBe(200);
    const publicProfileSimilarPrefix = await middleware(
      new NextRequest('http://localhost:3000/player/profile_king')
    );
    expect(publicProfileSimilarPrefix.status).toBe(200);

    // Private player routes redirect guests to /auth/login and cross-role users to their own portal
    expect(
      evaluateNavigationAccess('/player/payouts', 'localhost', {
        isAuthenticated: false,
        role: 'GUEST',
        loading: false,
      })
    ).toBe('/auth/login?redirect=%2Fplayer%2Fpayouts');
    expect(
      evaluateNavigationAccess('/player/profile', 'localhost', {
        isAuthenticated: true,
        role: 'DEVELOPER',
        loading: false,
      })
    ).toBe('/developer');
    expect(
      evaluateNavigationAccess('/player', 'localhost', {
        isAuthenticated: true,
        role: 'ADMIN',
        loading: false,
      })
    ).toBe('/admin');

    // Developer protected routes block guests/wrong-role, while public developer pages remain open
    expect(
      evaluateNavigationAccess('/developer/games', 'localhost', {
        isAuthenticated: false,
        role: 'GUEST',
        loading: false,
      })
    ).toBe('/developer/auth/login?redirect=%2Fdeveloper%2Fgames');
    expect(
      evaluateNavigationAccess('/developer/games', 'localhost', {
        isAuthenticated: true,
        role: 'PLAYER',
        loading: false,
      })
    ).toBe('/developer/onboard?notice=agreement_required');
    expect(
      evaluateNavigationAccess('/developer/agreement', 'localhost', {
        isAuthenticated: false,
        role: 'GUEST',
        loading: false,
      })
    ).toBeNull();

    // Admin protected routes block guests and cross-role users, including on admin.* subdomain
    expect(normalizePortalPath('/', 'admin.gameverse.com')).toBe('/admin');
    expect(
      evaluateNavigationAccess('/admin/audit-logs', 'localhost', {
        isAuthenticated: false,
        role: 'GUEST',
        loading: false,
      })
    ).toBe('/admin/auth/login?redirect=%2Fadmin%2Faudit-logs');
    expect(
      evaluateNavigationAccess('/', 'admin.gameverse.com', {
        isAuthenticated: true,
        role: 'PLAYER',
        loading: false,
      })
    ).toBe('/');
    expect(
      evaluateNavigationAccess('/admin/auth/login', 'localhost', {
        isAuthenticated: false,
        role: 'GUEST',
        loading: false,
      })
    ).toBeNull();
  });
});
