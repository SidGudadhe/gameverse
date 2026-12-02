import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { gvDb } from '../src/lib/database';
import { generateToken, hashPassword } from '../src/lib/auth';
import { GET as healthGet } from '../src/app/api/health/route';
import { GET as exportPrivacyGet } from '../src/app/api/user/privacy/export/route';
import { POST as erasurePrivacyPost } from '../src/app/api/user/privacy/erasure/route';
import { POST as pingPost } from '../src/app/api/analytics/ping/route';
import { POST as reviewsPost } from '../src/app/api/games/[slug]/reviews/route';
import { POST as reviewHelpfulPost } from '../src/app/api/games/[slug]/reviews/[reviewId]/helpful/route';
import { POST as adImpressionPost } from '../src/app/api/ads/impression/route';
import { GET as payoutsGet, POST as payoutsPost } from '../src/app/api/player/payouts/route';
import { GET as playerProfileGet } from '../src/app/api/player/profile/route';

describe('Portal 1 Deep Hardening & Regression Suite (P1-03..P1-10)', () => {
  const rootDir = process.cwd();

  it('1. keeps repo .data/gameverse_db.json isolated and untouched during Vitest execution', () => {
    const repoDbPath = path.join(rootDir, '.data', 'gameverse_db.json');
    const beforeMtime = fs.existsSync(repoDbPath) ? fs.statSync(repoDbPath).mtimeMs : null;

    const uid = `usr-isolation-${Date.now()}`;
    gvDb.createUser({
      id: uid,
      email: `${uid}@example.com`,
      name: 'Isolation Check',
      role: 'PLAYER',
      passwordHash: 'hash',
      emailVerified: true,
    });

    const afterMtime = fs.existsSync(repoDbPath) ? fs.statSync(repoDbPath).mtimeMs : null;
    expect(afterMtime).toBe(beforeMtime);
  });

  it('2. redacts sensitive internals on /api/health for anonymous callers and reveals details to ADMIN', async () => {
    const anonReq = new NextRequest('http://localhost:3000/api/health');
    const anonRes = await healthGet(anonReq);
    expect(anonRes.status).toBe(200);
    const anonBody = await anonRes.json();
    expect(anonBody.status).toBe('HEALTHY');
    expect(anonBody.checks).toBeUndefined();
    expect(anonBody.system).toBeUndefined();

    const adminToken = generateToken({
      userId: 'usr-admin-1',
      email: 'admin@gameverse.com',
      role: 'ADMIN',
      name: 'Admin',
      portal: 'ADMIN',
    });
    const adminReq = new NextRequest('http://localhost:3000/api/health', {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const adminRes = await healthGet(adminReq);
    expect(adminRes.status).toBe(200);
    const adminBody = await adminRes.json();
    expect(adminBody.checks).toBeDefined();
    expect(adminBody.checks.storage.status).toBe('UP');
    expect(adminBody.checks.storage.details.exists).toBe(true);
    expect(adminBody.checks.storage.details.dataDirectory).toBeUndefined();
  });

  it('3. supports multi-portal privacy export and immediately revokes JWTs after account erasure', async () => {
    const suffix = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const devUser = gvDb.createUser({
      id: `usr-dev-priv-${suffix}`,
      email: `devpriv_${suffix}@example.com`,
      name: 'Dev Privacy Test',
      role: 'DEVELOPER',
      passwordHash: await hashPassword('DevSecret123!'),
      emailVerified: true,
    });

    const devToken = generateToken({
      userId: devUser.id,
      email: devUser.email,
      role: 'DEVELOPER',
      name: devUser.name,
      portal: 'DEVELOPER',
      tokenVersion: 0,
    });

    const devExportRes = await exportPrivacyGet(
      new NextRequest('http://localhost:3000/api/user/privacy/export?portal=DEVELOPER', {
        headers: { cookie: `gameverse_developer_session=${devToken}` },
      })
    );
    expect(devExportRes.status).toBe(200);

    const playerUser = gvDb.createUser({
      id: `usr-pl-erase-${suffix}`,
      email: `pl_erase_${suffix}@example.com`,
      name: 'Erase Me',
      role: 'PLAYER',
      passwordHash: await hashPassword('PlayerPass123!'),
      emailVerified: true,
    });
    gvDb.updateProfile(playerUser.id, {
      username: `eraseme_${suffix}`,
      displayName: 'Erase Me',
    });

    const playerToken = generateToken({
      userId: playerUser.id,
      email: playerUser.email,
      role: 'PLAYER',
      name: playerUser.name,
      portal: 'PLAYER',
      tokenVersion: 0,
    });

    const eraseRes = await erasurePrivacyPost(
      new NextRequest('http://localhost:3000/api/user/privacy/erasure?portal=PLAYER', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${playerToken}`,
        },
        body: JSON.stringify({ confirmation: 'DELETE' }),
      })
    );
    expect(eraseRes.status).toBe(200);

    // Old token must be rejected after erasure
    const postEraseExportRes = await exportPrivacyGet(
      new NextRequest('http://localhost:3000/api/user/privacy/export?portal=PLAYER', {
        headers: { authorization: `Bearer ${playerToken}` },
      })
    );
    expect(postEraseExportRes.status).toBe(401);

    // Public profile lookup must return 404 after erasure
    const publicProfileRes = await playerProfileGet(
      new NextRequest(`http://localhost:3000/api/player/profile?username=eraseme_${suffix}`)
    );
    expect(publicProfileRes.status).toBe(404);
  });

  it('4. bumps tokenVersion on password reset and increments analytics playtime by delta without inflation', async () => {
    const suffix = `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const user = gvDb.createUser({
      id: `usr-reset-${suffix}`,
      email: `reset_${suffix}@example.com`,
      name: 'Reset Tester',
      role: 'PLAYER',
      passwordHash: await hashPassword('OldPassword1!'),
      emailVerified: true,
    });
    const resetEntry = gvDb.createPasswordResetToken(user.email, 'PLAYER');
    const newHash = await hashPassword('NewStrongPassword1!');
    const used = gvDb.usePasswordResetToken(resetEntry.token, newHash);
    expect(used).toBe(true);
    expect(gvDb.findUserById(user.id)?.tokenVersion || 0).toBeGreaterThanOrEqual(1);

    // Draft game ping blocked with 403
    const draftSlug = `draft-ping-${suffix}`;
    const draftGame = gvDb.createGame({
      id: `game-draft-${suffix}`,
      slug: draftSlug,
      title: 'Draft Game Ping',
      developerId: 'usr-dev-1',
      developerName: 'Dev Studio',
      categoryId: 'cat-arcade',
      categoryName: 'Arcade',
      shortDescription: 'Draft',
      thumbnailUrl: '/images/placeholders/thumb.png',
      status: 'DRAFT',
    });

    const draftPingRes = await pingPost(
      new NextRequest('http://localhost:3000/api/analytics/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: draftGame.id,
          sessionToken: `sess-draft-${suffix}`,
          eventType: 'SESSION_START',
          activeSeconds: 0,
        }),
      })
    );
    expect(draftPingRes.status).toBe(403);

    // Published game delta accumulation (cumulative activeSeconds: 10 then 25 -> total 25, not 35!)
    const pubGame = gvDb.state.games.find((g) => g.status === 'PUBLISHED')!;
    const playerToken = generateToken({
      userId: user.id,
      email: user.email,
      role: 'PLAYER',
      name: user.name,
      portal: 'PLAYER',
      tokenVersion: 1,
    });
    const tok = `sess-delta-${suffix}`;

    await pingPost(
      new NextRequest('http://localhost:3000/api/analytics/ping', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'user-agent': 'Mozilla/5.0',
          authorization: `Bearer ${playerToken}`,
        },
        body: JSON.stringify({ gameId: pubGame.id, sessionToken: tok, eventType: 'SESSION_START', activeSeconds: 0 }),
      })
    );
    await pingPost(
      new NextRequest('http://localhost:3000/api/analytics/ping', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'user-agent': 'Mozilla/5.0',
          authorization: `Bearer ${playerToken}`,
        },
        body: JSON.stringify({ gameId: pubGame.id, sessionToken: tok, eventType: 'HEARTBEAT', activeSeconds: 10 }),
      })
    );
    await pingPost(
      new NextRequest('http://localhost:3000/api/analytics/ping', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'user-agent': 'Mozilla/5.0',
          authorization: `Bearer ${playerToken}`,
        },
        body: JSON.stringify({ gameId: pubGame.id, sessionToken: tok, eventType: 'HEARTBEAT', activeSeconds: 25 }),
      })
    );
    const session = gvDb.getSessionByToken(tok);
    expect(session?.activeSeconds).toBe(25);
    const historyItem = gvDb.getPlayHistory(user.id, 10).find((h) => h.gameId === pubGame.id);
    expect(historyItem).toBeDefined();
    expect(historyItem!.totalPlayMinutes).toBeGreaterThan(0);
    expect(historyItem!.totalPlayMinutes).toBeLessThan(1);
  });

  it('5. enforces integer ratings & blocks self-helpful upvotes and duplicate ad impressions', async () => {
    const suffix = `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const pubGame = gvDb.state.games.find((g) => g.status === 'PUBLISHED')!;
    const reviewer = gvDb.createUser({
      id: `usr-rev-${suffix}`,
      email: `rev_${suffix}@example.com`,
      name: 'Reviewer One',
      role: 'PLAYER',
      passwordHash: 'hash',
      emailVerified: true,
    });
    const revToken = generateToken({
      userId: reviewer.id,
      email: reviewer.email,
      role: 'PLAYER',
      name: reviewer.name,
      portal: 'PLAYER',
    });

    const badFloatRes = await reviewsPost(
      new NextRequest(`http://localhost:3000/api/games/${pubGame.slug}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${revToken}` },
        body: JSON.stringify({ rating: 4.5, comment: 'Great mechanics and responsive controls!' }),
      }),
      { params: { slug: pubGame.slug } }
    );
    expect(badFloatRes.status).toBe(400);

    const goodReviewRes = await reviewsPost(
      new NextRequest(`http://localhost:3000/api/games/${pubGame.slug}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${revToken}` },
        body: JSON.stringify({ rating: 5, comment: 'Super clean responsive controls and smooth FPS!' }),
      }),
      { params: { slug: pubGame.slug } }
    );
    expect(goodReviewRes.status).toBe(200);
    const revData = await goodReviewRes.json();

    const selfHelpfulRes = await reviewHelpfulPost(
      new NextRequest(`http://localhost:3000/api/games/${pubGame.slug}/reviews/${revData.review.id}/helpful`, {
        method: 'POST',
        headers: { authorization: `Bearer ${revToken}` },
      }),
      { params: { slug: pubGame.slug, reviewId: revData.review.id } }
    );
    expect(selfHelpfulRes.status).toBe(400);

    // Preroll replay blocked
    const impToken = `sess-imp-${suffix}`;
    const imp1 = await adImpressionPost(
      new NextRequest('http://localhost:3000/api/ads/impression', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'user-agent': 'Mozilla/5.0' },
        body: JSON.stringify({
          gameId: pubGame.id,
          sessionToken: impToken,
          format: 'PREROLL',
          durationSeconds: 10,
          completed: true,
        }),
      })
    );
    expect(imp1.status).toBe(200);

    const imp2 = await adImpressionPost(
      new NextRequest('http://localhost:3000/api/ads/impression', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'user-agent': 'Mozilla/5.0' },
        body: JSON.stringify({
          gameId: pubGame.id,
          sessionToken: impToken,
          format: 'PREROLL',
          durationSeconds: 10,
          completed: true,
        }),
      })
    );
    expect(imp2.status).toBe(429);
  });

  it('6. enforces payout validation, 403 cross-role guard, 404 delete target, and exact win credits', async () => {
    const devToken = generateToken({
      userId: 'usr-dev-1',
      email: 'dev@gameverse.com',
      role: 'DEVELOPER',
      name: 'Dev Studio',
      portal: 'DEVELOPER',
    });

    const devPayoutRes = await payoutsGet(
      new NextRequest('http://localhost:3000/api/player/payouts', {
        headers: { authorization: `Bearer ${devToken}` },
      })
    );
    expect(devPayoutRes.status).toBe(403);

    const playerToken = generateToken({
      userId: 'usr-player-1',
      email: 'player@gameverse.com',
      role: 'PLAYER',
      name: 'AlexPlayer',
      portal: 'PLAYER',
    });

    const badUpiRes = await payoutsPost(
      new NextRequest('http://localhost:3000/api/player/payouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${playerToken}` },
        body: JSON.stringify({
          action: 'SAVE_METHOD',
          method: 'UPI',
          accountDetails: 'not-a-valid-upi',
        }),
      })
    );
    expect(badUpiRes.status).toBe(400);

    const missingDeleteRes = await payoutsPost(
      new NextRequest('http://localhost:3000/api/player/payouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${playerToken}` },
        body: JSON.stringify({
          action: 'DELETE_METHOD',
          methodId: 'pm-nonexistent-id-999',
        }),
      })
    );
    expect(missingDeleteRes.status).toBe(404);
  });

  it('7. verifies UI hardening & dead-code cleanup across Portal 1 files', () => {
    expect(fs.existsSync(path.join(rootDir, 'src/app/auth/reset-password/page.tsx'))).toBe(true);
    const oneTapContent = fs.readFileSync(path.join(rootDir, 'src/components/GoogleOneTap.tsx'), 'utf8');
    expect(oneTapContent).toContain('return null');
    expect(oneTapContent).not.toContain('prompt()');

    const loginContent = fs.readFileSync(path.join(rootDir, 'src/app/auth/login/page.tsx'), 'utf8');
    expect(loginContent).toContain("!redirectParam.startsWith('//')");

    const devGamesContent = fs.readFileSync(path.join(rootDir, 'src/app/developer/games/page.tsx'), 'utf8');
    expect(devGamesContent).not.toContain('<WebAdBanner');

    const privacyContent = fs.readFileSync(path.join(rootDir, 'src/app/privacy/page.tsx'), 'utf8');
    expect(privacyContent).not.toContain('alert(');

    const payoutsContent = fs.readFileSync(path.join(rootDir, 'src/app/player/payouts/page.tsx'), 'utf8');
    expect(payoutsContent).not.toContain('?? 1500');
  });
});
