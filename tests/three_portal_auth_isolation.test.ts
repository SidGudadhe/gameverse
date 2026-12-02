import { describe, it, expect, beforeAll } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as loginRoute } from '../src/app/api/auth/login/route';
import { POST as signupRoute } from '../src/app/api/auth/signup/route';
import { POST as logoutRoute } from '../src/app/api/auth/logout/route';
import { POST as verify2FaRoute } from '../src/app/api/auth/2fa/verify/route';
import { GET as meRoute } from '../src/app/api/auth/me/route';
import { GET as adminDevelopersRoute } from '../src/app/api/admin/developers/route';
import { middleware } from '../src/middleware';
import { gvDb } from '../src/lib/database';
import { generateToken, hashPassword } from '../src/lib/auth';

describe('Three Separate Role Websites & Dedicated Auth Portals Isolation', () => {
  const testPassword = 'Password123!';
  const playerEmail = `isolated_player_${Date.now()}@gamer.com`;
  const devEmail = `isolated_dev_${Date.now()}@studio.com`;
  const adminEmail = `isolated_admin_${Date.now()}@gameverse.com`;

  beforeAll(async () => {
    const passwordHash = await hashPassword(testPassword);

    // Seed test player
    gvDb.createUser({
      email: playerEmail,
      name: 'Isolated Player',
      passwordHash,
      role: 'PLAYER',
    });

    // Seed test developer
    gvDb.createUser({
      email: devEmail,
      name: 'Isolated Developer',
      passwordHash,
      role: 'DEVELOPER',
    });

    // Seed test admin (without 2FA for direct login testing)
    gvDb.createUser({
      email: adminEmail,
      name: 'Isolated Admin',
      passwordHash,
      role: 'ADMIN',
      twoFactorEnabled: false,
    });
  });

  // =========================================================================
  // 1. PLAYER / GAMER PORTAL AUTH ISOLATION
  // =========================================================================
  it('1. should allow gamer signup on Player Portal and strictly force PLAYER role', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `new_gamer_${Date.now()}@test.com`,
        name: 'GamerX',
        password: testPassword,
        portal: 'PLAYER',
        role: 'ADMIN', // Tampering attempt: tries to claim ADMIN role from player portal
      }),
    });

    const res = await signupRoute(req);
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.user.role).toBe('PLAYER'); // Must be forced to PLAYER
  });

  it('2. should authenticate gamers on Player Portal, but return generic 401 for Developer accounts to prevent enumeration', async () => {
    // A. Gamer login on Player Portal -> SUCCESS
    const gamerReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: playerEmail,
        password: testPassword,
        portal: 'PLAYER',
      }),
    });
    const gamerRes = await loginRoute(gamerReq);
    const gamerData = await gamerRes.json();
    expect(gamerRes.status).toBe(200);
    expect(gamerData.user.role).toBe('PLAYER');

    // B. Developer login on Player Portal -> REJECTED with generic 401 (Zero account/role enumeration)
    const devReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: devEmail,
        password: testPassword,
        portal: 'PLAYER',
      }),
    });
    const devRes = await loginRoute(devReq);
    const devData = await devRes.json();
    expect(devRes.status).toBe(401);
    expect(devData.success).toBe(false);
    expect(devData.error).toBe('Invalid email or password.');
    expect(devData.portalMismatch).toBeUndefined();
  });

  it('3. should reject Admin accounts on Player Portal with generic 401 to prevent enumeration', async () => {
    const adminReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: adminEmail,
        password: testPassword,
        portal: 'PLAYER',
      }),
    });
    const adminRes = await loginRoute(adminReq);
    const adminData = await adminRes.json();

    expect(adminRes.status).toBe(401);
    expect(adminData.success).toBe(false);
    expect(adminData.error).toBe('Invalid email or password.');
    expect(adminData.portalMismatch).toBeUndefined();
  });

  // =========================================================================
  // 2. DEVELOPER STUDIO PORTAL AUTH ISOLATION
  // =========================================================================
  it('4. should register game creators on Developer Portal with DEVELOPER role', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `new_dev_${Date.now()}@studio.com`,
        name: 'Pixel Studio',
        password: testPassword,
        portal: 'DEVELOPER',
      }),
    });

    const res = await signupRoute(req);
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.user.role).toBe('DEVELOPER');
  });

  it('5. should authenticate developers on Developer Portal, but reject Player accounts', async () => {
    // A. Developer login on Developer Portal -> SUCCESS
    const devReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: devEmail,
        password: testPassword,
        portal: 'DEVELOPER',
      }),
    });
    const devRes = await loginRoute(devReq);
    const devData = await devRes.json();
    expect(devRes.status).toBe(200);
    expect(devData.user.role).toBe('DEVELOPER');

    // B. Player login on Developer Portal -> REJECTED with generic 401 (Zero account/role enumeration)
    const playerReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: playerEmail,
        password: testPassword,
        portal: 'DEVELOPER',
      }),
    });
    const playerRes = await loginRoute(playerReq);
    const playerData = await playerRes.json();
    expect(playerRes.status).toBe(401);
    expect(playerData.success).toBe(false);
    expect(playerData.error).toBe('Invalid email or password.');
    expect(playerData.portalMismatch).toBeUndefined();
  });

  // =========================================================================
  // 3. ADMIN OPERATIONS PORTAL AUTH ISOLATION
  // =========================================================================
  it('6. should reject admin registration without valid Admin Security Passkey', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `fake_admin_${Date.now()}@gameverse.com`,
        name: 'Fake Admin',
        password: testPassword,
        portal: 'ADMIN',
        adminSecurityKey: 'wrong-key-1234',
      }),
    });

    const res = await signupRoute(req);
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.success).toBe(false);
    expect(data.error).toContain('Admin Authorization Security Key');
  });

  it('7. should register admin staff on Admin Portal when valid Security Passkey is provided', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `staff_admin_${Date.now()}@gameverse.com`,
        name: 'Staff Operator',
        password: testPassword,
        portal: 'ADMIN',
        adminSecurityKey: 'gv-admin-ops-2026',
      }),
    });

    const res = await signupRoute(req);
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.user.role).toBe('ADMIN');
  });

  it('8. should authenticate admin on Admin Portal, but strictly block Players and Developers', async () => {
    // A. Admin login on Admin Portal -> SUCCESS
    const adminReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: adminEmail,
        password: testPassword,
        portal: 'ADMIN',
      }),
    });
    const adminRes = await loginRoute(adminReq);
    const adminData = await adminRes.json();
    expect(adminRes.status).toBe(200);
    expect(adminData.user.role).toBe('ADMIN');

    // B. Player login on Admin Portal -> REJECTED with generic 401
    const playerReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: playerEmail,
        password: testPassword,
        portal: 'ADMIN',
      }),
    });
    const playerRes = await loginRoute(playerReq);
    const playerData = await playerRes.json();
    expect(playerRes.status).toBe(401);
    expect(playerData.success).toBe(false);
    expect(playerData.error).toBe('Invalid email or password.');

    // C. Developer login on Admin Portal -> REJECTED with generic 401
    const devReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: devEmail,
        password: testPassword,
        portal: 'ADMIN',
      }),
    });
    const devRes = await loginRoute(devReq);
    const devData = await devRes.json();
    expect(devRes.status).toBe(401);
    expect(devData.success).toBe(false);
    expect(devData.error).toBe('Invalid email or password.');
  });

  // =========================================================================
  // 4. MIDDLEWARE SUBDOMAIN & ROUTE ISOLATION
  // =========================================================================
  it('9. should allow open access to /admin/auth/login and /developer/auth/login without redirecting to player login', async () => {
    // Unauthenticated request to /admin/auth/login
    const adminAuthReq = new NextRequest('http://localhost:3000/admin/auth/login');
    const adminAuthRes = await middleware(adminAuthReq);
    // Should NOT redirect (status should be 200 / next)
    expect(adminAuthRes.status).toBe(200);

    // Unauthenticated request to /developer/auth/login
    const devAuthReq = new NextRequest('http://localhost:3000/developer/auth/login');
    const devAuthRes = await middleware(devAuthReq);
    expect(devAuthRes.status).toBe(200);
  });

  it('10. should rewrite subdomain /auth/login to dedicated portal login', async () => {
    // Request to admin.gameverse.com/auth/login
    const adminSubReq = new NextRequest('http://admin.gameverse.com/auth/login', {
      headers: { host: 'admin.gameverse.com' },
    });
    const adminSubRes = await middleware(adminSubReq);
    const adminRewrite = adminSubRes.headers.get('x-middleware-rewrite');
    expect(adminRewrite).toContain('/admin/auth/login');

    // Request to studio.gameverse.com/auth/login
    const devSubReq = new NextRequest('http://studio.gameverse.com/auth/login', {
      headers: { host: 'studio.gameverse.com' },
    });
    const devSubRes = await middleware(devSubReq);
    const devRewrite = devSubRes.headers.get('x-middleware-rewrite');
    expect(devRewrite).toContain('/developer/auth/login');
  });

  // =========================================================================
  // 5. COEXISTING SESSIONS (/admin/developers extractAuth & Scoped Logout)
  // =========================================================================
  it('11. should resolve ADMIN cookie cleanly on /admin/developers & /api/admin/developers even when developer session cookie coexists', async () => {
    const adminUser = gvDb.findUserByEmail(adminEmail, 'ADMIN')!;
    const devUser = gvDb.findUserByEmail(devEmail, 'DEVELOPER')!;

    const adminToken = generateToken({
      userId: adminUser.id,
      email: adminUser.email,
      role: 'ADMIN',
      name: adminUser.name,
    });
    const devToken = generateToken({
      userId: devUser.id,
      email: devUser.email,
      role: 'DEVELOPER',
      name: devUser.name,
    });

    const mixedCookieHeader = `gameverse_developer_session=${devToken}; gameverse_admin_session=${adminToken}`;

    // Previously failed with 403 because referer "/admin/developers" matched substring "/developer"
    const devsRes = await adminDevelopersRoute(
      new NextRequest('http://localhost:3000/api/admin/developers', {
        headers: {
          cookie: mixedCookieHeader,
          referer: 'http://localhost:3000/admin/developers',
        },
      })
    );
    expect(devsRes.status).toBe(200);
    const devsData = await devsRes.json();
    expect(devsData.success).toBe(true);

    // Verify /api/auth/me?portal=ADMIN from /admin/developers returns ADMIN, not DEVELOPER
    const meAdminRes = await meRoute(
      new NextRequest('http://localhost:3000/api/auth/me?portal=ADMIN', {
        headers: {
          cookie: mixedCookieHeader,
          referer: 'http://localhost:3000/admin/developers',
        },
      })
    );
    expect(meAdminRes.status).toBe(200);
    expect((await meAdminRes.json()).user.role).toBe('ADMIN');

    // Verify /api/auth/me?portal=DEVELOPER from /developer returns DEVELOPER simultaneously
    const meDevRes = await meRoute(
      new NextRequest('http://localhost:3000/api/auth/me?portal=DEVELOPER', {
        headers: {
          cookie: mixedCookieHeader,
          referer: 'http://localhost:3000/developer',
        },
      })
    );
    expect(meDevRes.status).toBe(200);
    expect((await meDevRes.json()).user.role).toBe('DEVELOPER');
  });

  it('12. should set and clear session cookies scoped per portal (login, 2fa/verify, and logout never overwrite/delete other portals)', async () => {
    const devLoginRes = await loginRoute(
      new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: devEmail,
          password: testPassword,
          portal: 'DEVELOPER',
        }),
      })
    );
    expect(devLoginRes.status).toBe(200);
    expect(devLoginRes.cookies.get('gameverse_developer_session')).toBeDefined();
    expect(devLoginRes.cookies.get('gameverse_session')).toBeUndefined();
    expect(devLoginRes.cookies.get('gameverse_admin_session')).toBeUndefined();

    // Admin 2FA verification should set gameverse_admin_session without overwriting gameverse_session
    const adminUser = gvDb.findUserByEmail(adminEmail, 'ADMIN')!;
    const tempToken = generateToken({
      userId: adminUser.id,
      email: adminUser.email,
      role: 'ADMIN',
      name: adminUser.name,
    });
    const twoFaRes = await verify2FaRoute(
      new NextRequest('http://localhost:3000/api/auth/2fa/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tempToken, code: '123456' }),
      })
    );
    expect(twoFaRes.status).toBe(200);
    expect(twoFaRes.cookies.get('gameverse_admin_session')).toBeDefined();
    expect(twoFaRes.cookies.get('gameverse_developer_session')).toBeUndefined();
    expect(twoFaRes.cookies.get('gameverse_session')).toBeUndefined();

    // Scoped Developer logout clears ONLY gameverse_developer_session
    const devLogoutRes = await logoutRoute(
      new NextRequest('http://localhost:3000/api/auth/logout?portal=DEVELOPER', {
        method: 'POST',
      })
    );
    const devLogoutCookies = devLogoutRes.headers.get('set-cookie') || '';
    expect(devLogoutCookies).toContain('gameverse_developer_session=;');
    expect(devLogoutCookies).not.toContain('gameverse_admin_session=;');
    expect(devLogoutCookies).not.toContain('gameverse_session=;');

    // Scoped Admin logout clears ONLY gameverse_admin_session
    const admLogoutRes = await logoutRoute(
      new NextRequest('http://localhost:3000/api/auth/logout?portal=ADMIN', {
        method: 'POST',
      })
    );
    const admLogoutCookies = admLogoutRes.headers.get('set-cookie') || '';
    expect(admLogoutCookies).toContain('gameverse_admin_session=;');
    expect(admLogoutCookies).not.toContain('gameverse_developer_session=;');
    expect(admLogoutCookies).not.toContain('gameverse_session=;');
  });

  it('13. should never expose ADMIN or DEVELOPER session on Player /api/auth/me?portal=PLAYER', async () => {
    const adminUser = gvDb.findUserByEmail(adminEmail, 'ADMIN')!;
    const adminToken = generateToken({
      userId: adminUser.id,
      email: adminUser.email,
      role: 'ADMIN',
      name: adminUser.name,
    });

    const playerMeRes = await meRoute(
      new NextRequest('http://localhost:3000/api/auth/me?portal=PLAYER', {
        headers: {
          cookie: `gameverse_session=${adminToken}`,
        },
      })
    );
    expect(playerMeRes.status).toBe(401);
  });
});
