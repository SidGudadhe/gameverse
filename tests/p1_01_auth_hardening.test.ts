import { describe, it, expect, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { POST as googleRoute } from '../src/app/api/auth/google/route';
import { GET as googleCallbackRoute } from '../src/app/api/auth/google/callback/route';
import { GET as googlePopupRoute } from '../src/app/api/auth/google/popup/route';
import { GET as deviceSyncRoute } from '../src/app/api/auth/google/device-sync/route';
import { POST as loginRoute } from '../src/app/api/auth/login/route';
import { POST as verify2faRoute } from '../src/app/api/auth/2fa/verify/route';
import { POST as signupRoute } from '../src/app/api/auth/signup/route';
import { POST as forgotPasswordRoute } from '../src/app/api/auth/forgot-password/route';
import { POST as resetPasswordRoute } from '../src/app/api/auth/reset-password/route';
import { POST as verifyEmailRoute } from '../src/app/api/auth/verify-email/route';
import { GET as meRoute } from '../src/app/api/auth/me/route';
import { POST as logoutRoute } from '../src/app/api/auth/logout/route';
import { gvDb } from '../src/lib/database';
import { generateToken, hashPassword, verifyPassword, verifyToken } from '../src/lib/auth';

const envRecord = process.env as Record<string, string | undefined>;
const origNodeEnv = envRecord.NODE_ENV;
const origVitest = envRecord.VITEST;
const origAdminInvite = envRecord.ADMIN_INVITE_KEY;
const origJwtSecret = envRecord.JWT_SECRET;

afterEach(() => {
  envRecord.NODE_ENV = origNodeEnv;
  if (origVitest === undefined) delete envRecord.VITEST;
  else envRecord.VITEST = origVitest;
  if (origAdminInvite === undefined) delete envRecord.ADMIN_INVITE_KEY;
  else envRecord.ADMIN_INVITE_KEY = origAdminInvite;
  if (origJwtSecret === undefined) delete envRecord.JWT_SECRET;
  else envRecord.JWT_SECRET = origJwtSecret;
});

function computeTotp(base32Secret: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of base32Secret.toUpperCase().replace(/[\s=]+/g, '')) {
    bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  const counter = Math.floor(Date.now() / 1000 / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', Buffer.from(bytes)).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return (binary % 1_000_000).toString().padStart(6, '0');
}

describe('P1-01 Authentication & OAuth Security Hardening', () => {
  it('1. blocks passwordless /api/auth/google login in production and blocks ADMIN + silent PLAYER->DEVELOPER upgrade', async () => {
    // Production mode rejects raw email without ID token
    envRecord.NODE_ENV = 'production';
    delete envRecord.VITEST;
    const prodRes = await googleRoute(
      new NextRequest('http://localhost:3000/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.1.0.1' },
        body: JSON.stringify({ email: 'victim@gameverse.com', portal: 'PLAYER' }),
      })
    );
    expect(prodRes.status).toBe(401);

    // Restore test env and verify ADMIN portal is blocked (403)
    envRecord.NODE_ENV = origNodeEnv;
    envRecord.VITEST = origVitest;
    const adminBlocked = await googleRoute(
      new NextRequest('http://localhost:3000/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.1.0.2' },
        body: JSON.stringify({ email: 'admin@gameverse.com', portal: 'ADMIN' }),
      })
    );
    expect(adminBlocked.status).toBe(403);

    // Silent PLAYER -> DEVELOPER escalation via Google SSO is blocked (403)
    const ts = Date.now();
    const sharedEmail = `escalate_guard_${ts}@example.com`;
    gvDb.createUser({
      email: sharedEmail,
      name: 'Player Only',
      passwordHash: await hashPassword('Password123!'),
      role: 'PLAYER',
    });

    const escRes = await googleRoute(
      new NextRequest('http://localhost:3000/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.1.0.3' },
        body: JSON.stringify({ email: sharedEmail, portal: 'DEVELOPER' }),
      })
    );
    expect(escRes.status).toBe(403);
    expect(gvDb.findUserByEmailAndRole(sharedEmail, 'DEVELOPER')).toBeUndefined();
  });

  it('2. escapes reflected XSS in Google OAuth callback HTML and removes local git/OS leak from popup & device-sync', async () => {
    const xssPayload = '</script><script>alert(1)</script>';
    const cbRes = await googleCallbackRoute(
      new NextRequest(`http://localhost:3000/api/auth/google/callback?error=${encodeURIComponent(xssPayload)}`)
    );
    expect(cbRes.status).toBe(400);
    const html = await cbRes.text();
    expect(html).not.toContain('</script><script>alert(1)</script>');
    expect(html).toContain('&lt;&#x2F;script&gt;');

    const popupSrc = fs.readFileSync(
      path.join(process.cwd(), 'src', 'app', 'api', 'auth', 'google', 'popup', 'route.ts'),
      'utf8'
    );
    const syncSrc = fs.readFileSync(
      path.join(process.cwd(), 'src', 'app', 'api', 'auth', 'google', 'device-sync', 'route.ts'),
      'utf8'
    );
    expect(popupSrc).not.toContain('child_process');
    expect(popupSrc).not.toContain('execSync');
    expect(syncSrc).not.toContain('child_process');
    expect(syncSrc).not.toContain('execSync');
    expect(syncSrc).not.toContain('os.userInfo');
    expect(popupSrc).not.toContain('/legal/terms');
    expect(popupSrc).not.toContain('/legal/privacy');

    const popupRes = await googlePopupRoute(new NextRequest('http://localhost:3000/api/auth/google/popup'));
    expect(popupRes.status).toBe(200);
    const popupHtml = await popupRes.text();
    expect(popupHtml).toContain('href="/terms"');
    expect(popupHtml).toContain('href="/privacy"');

    envRecord.NODE_ENV = 'production';
    delete envRecord.VITEST;
    const prodSync = await deviceSyncRoute(new NextRequest('http://localhost:3000/api/auth/google/device-sync'));
    const prodSyncData = await prodSync.json();
    expect(prodSyncData.deviceAccounts).toEqual([]);
  });

  it('3. marks admin pre-2FA tempToken with pending2fa=true and enforces RFC 6238 TOTP in production', async () => {
    const ts = Date.now();
    const adminEmail = `totp_admin_${ts}@gameverse.com`;
    const secret = 'JBSWY3DPEHPK3PXP';
    envRecord.JWT_SECRET = 'test-production-jwt-secret-2026';

    const adminUser = gvDb.createUser({
      email: adminEmail,
      name: 'TOTP Admin',
      passwordHash: await hashPassword('AdminPass123!'),
      role: 'ADMIN',
      twoFactorEnabled: true,
    });
    gvDb.updateUser(adminUser.id, { twoFactorSecret: secret });

    const loginRes = await loginRoute(
      new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.2.0.1' },
        body: JSON.stringify({ email: adminEmail, password: 'AdminPass123!', portal: 'ADMIN' }),
      })
    );
    expect(loginRes.status).toBe(200);
    const loginData = await loginRes.json();
    expect(loginData.requires2FA).toBe(true);
    expect(verifyToken(loginData.tempToken)).toBeNull(); // Must be rejected as full session token!

    // Switch to production runtime: hardcoded 123456 MUST fail, valid TOTP MUST succeed
    envRecord.NODE_ENV = 'production';
    delete envRecord.VITEST;

    const bad2fa = await verify2faRoute(
      new NextRequest('http://localhost:3000/api/auth/2fa/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.2.0.2' },
        body: JSON.stringify({ tempToken: loginData.tempToken, code: '123456' }),
      })
    );
    expect(bad2fa.status).toBe(401);

    const realCode = computeTotp(secret);
    const good2fa = await verify2faRoute(
      new NextRequest('http://localhost:3000/api/auth/2fa/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.2.0.3' },
        body: JSON.stringify({ tempToken: loginData.tempToken, code: realCode }),
      })
    );
    expect(good2fa.status).toBe(200);
    const good2faData = await good2fa.json();
    expect(good2faData.user.id).toBe(adminUser.id);
    const decodedFull = verifyToken(good2faData.token);
    expect(decodedFull?.portal).toBe('ADMIN');
    expect(decodedFull?.pending2fa).toBeUndefined();
  });

  it('4. fails closed on admin signup without ADMIN_INVITE_KEY in production and omits verificationToken', async () => {
    envRecord.NODE_ENV = 'production';
    envRecord.JWT_SECRET = 'test-production-jwt-secret-2026';
    delete envRecord.VITEST;
    delete envRecord.ADMIN_INVITE_KEY;

    const adminSignupFail = await signupRoute(
      new NextRequest('http://localhost:3000/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.3.0.1' },
        body: JSON.stringify({
          email: `prod_admin_${Date.now()}@gameverse.com`,
          name: 'Blocked Admin',
          password: 'Password123!',
          portal: 'ADMIN',
          adminSecurityKey: 'gv-admin-ops-2026',
        }),
      })
    );
    expect(adminSignupFail.status).toBe(403);

    const playerSignupProd = await signupRoute(
      new NextRequest('http://localhost:3000/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.3.0.2' },
        body: JSON.stringify({
          email: `prod_player_${Date.now()}@gameverse.com`,
          name: 'Prod Player',
          password: 'Password123!',
          portal: 'PLAYER',
        }),
      })
    );
    expect(playerSignupProd.status).toBe(201);
    const playerData = await playerSignupProd.json();
    expect(playerData.verificationToken).toBeUndefined();
  });

  it('5. isolates forgot/reset password per portal, prevents email enumeration, accepts UI password key, and enforces single-use verify-email', async () => {
    const ts = Date.now();
    const sharedEmail = `dual_reset_${ts}@example.com`;
    const playerPass = 'PlayerOriginal123!';
    const devPass = 'DevOriginal123!';

    const pUser = gvDb.createUser({
      email: sharedEmail,
      name: 'Dual Player',
      passwordHash: await hashPassword(playerPass),
      role: 'PLAYER',
      emailVerified: false,
    });
    const dUser = gvDb.createUser({
      email: sharedEmail,
      name: 'Dual Dev',
      passwordHash: await hashPassword(devPass),
      role: 'DEVELOPER',
      emailVerified: false,
    });

    // Identical message for existing vs non-existing account (prevents enumeration)
    const missingForgot = await forgotPasswordRoute(
      new NextRequest('http://localhost:3000/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.4.0.1' },
        body: JSON.stringify({ email: `nonexistent_${ts}@example.com`, portal: 'PLAYER' }),
      })
    );
    const missingJson = await missingForgot.json();

    const playerForgot = await forgotPasswordRoute(
      new NextRequest('http://localhost:3000/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.4.0.2' },
        body: JSON.stringify({ email: sharedEmail, portal: 'PLAYER' }),
      })
    );
    const playerForgotJson = await playerForgot.json();
    expect(playerForgotJson.message).toBe(missingJson.message);
    expect(playerForgotJson.resetToken).toBeDefined();

    // Resetting player password using `password` key must change PLAYER only, NOT DEVELOPER
    const resetRes = await resetPasswordRoute(
      new NextRequest('http://localhost:3000/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.4.0.3' },
        body: JSON.stringify({ token: playerForgotJson.resetToken, password: 'PlayerNewPass123!' }),
      })
    );
    expect(resetRes.status).toBe(200);
    expect(await verifyPassword('PlayerNewPass123!', gvDb.findUserById(pUser.id)!.passwordHash)).toBe(true);
    expect(await verifyPassword(devPass, gvDb.findUserById(dUser.id)!.passwordHash)).toBe(true);

    // Email verification token is strictly single-use
    const evt = gvDb.createEmailVerificationToken(pUser.id);
    const ver1 = await verifyEmailRoute(
      new NextRequest('http://localhost:3000/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.4.0.4' },
        body: JSON.stringify({ token: evt.token }),
      })
    );
    expect(ver1.status).toBe(200);
    const ver2 = await verifyEmailRoute(
      new NextRequest('http://localhost:3000/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.4.0.5' },
        body: JSON.stringify({ token: evt.token }),
      })
    );
    expect(ver2.status).toBe(400);

    // /api/auth/me blocks cross-role token without swapping even when another account shares email
    const playerToken = generateToken({
      userId: pUser.id,
      email: sharedEmail,
      role: 'PLAYER',
      name: pUser.name,
    });
    const meDevBlocked = await meRoute(
      new NextRequest('http://localhost:3000/api/auth/me?portal=DEVELOPER', {
        headers: { Authorization: `Bearer ${playerToken}` },
      })
    );
    expect(meDevBlocked.status).toBe(403);

    // /api/auth/logout sets Cache-Control: no-store and scopes cookie removal cleanly
    const logoutRes = await logoutRoute(
      new NextRequest('http://localhost:3000/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ portal: 'DEVELOPER' }),
      })
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get('cache-control')).toContain('no-store');
    expect(logoutRes.headers.get('set-cookie') || '').toContain('gameverse_developer_session=;');
  });
});
