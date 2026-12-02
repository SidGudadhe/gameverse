import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import { gvDb } from '../src/lib/database';
import { generateToken } from '../src/lib/auth';
import { restorePlatformSnapshot, verifySnapshotIntegrity } from '../src/lib/backup';
import { evaluateProductionDeploymentChecklist } from '../src/lib/launch';
import { POST as disasterRecoveryPost } from '../src/app/api/admin/disaster-recovery/route';
import { GET as auditLogsGet } from '../src/app/api/admin/audit-logs/route';
import { POST as reviewSubmissionPost } from '../src/app/api/admin/submissions/[id]/review/route';
import { POST as settleFinancePost } from '../src/app/api/admin/finance/settle/route';
import { GET as performanceGet } from '../src/app/api/admin/performance/route';
import robots from '../src/app/robots';
import sitemap from '../src/app/sitemap';
import { middleware } from '../src/middleware';

describe('Portal 3 Deep Hardening & Regression Suite (P3-01..P3-10)', () => {
  const adminToken = generateToken({
    userId: 'usr-admin-1',
    email: 'admin@gameverse.com',
    role: 'ADMIN',
    portal: 'ADMIN',
    name: 'System Admin',
  });

  const modToken = generateToken({
    userId: 'usr-mod-test',
    email: 'mod@gameverse.com',
    role: 'MODERATOR',
    portal: 'ADMIN',
    name: 'QA Moderator',
  });

  it('1. blocks snapshot path traversal in backup restore and validates DR action enum', async () => {
    await expect(verifySnapshotIntegrity('../../etc/passwd')).rejects.toThrow(/Invalid snapshotId/i);
    await expect(restorePlatformSnapshot('../gameverse_db')).rejects.toThrow(/Invalid snapshotId/i);

    const badActionReq = new NextRequest('http://localhost:3000/api/admin/disaster-recovery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'wipe_everything' }),
    });
    const badActionRes = await disasterRecoveryPost(badActionReq);
    expect(badActionRes.status).toBe(400);

    const travReq = new NextRequest('http://localhost:3000/api/admin/disaster-recovery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'restore', snapshotId: '../../secret' }),
    });
    const travRes = await disasterRecoveryPost(travReq);
    expect(travRes.status).toBe(400);
  });

  it('2. guards NaN limit on audit-logs and performance endpoints without leaking internal errors', async () => {
    const auditRes = await auditLogsGet(
      new NextRequest('http://localhost:3000/api/admin/audit-logs?limit=notanumber', {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    );
    expect(auditRes.status).toBe(200);
    const auditBody = await auditRes.json();
    expect(auditBody.success).toBe(true);
    expect(Array.isArray(auditBody.logs)).toBe(true);

    const perfRes = await performanceGet(
      new NextRequest('http://localhost:3000/api/admin/performance?concurrency=NaN&requests=abc', {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    );
    expect(perfRes.status).toBe(200);
    const perfBody = await perfRes.json();
    expect(perfBody.success).toBe(true);
  });

  it('3. blocks ADMIN_ROLLBACK to quarantined build version and sanitizes review feedback', async () => {
    const suffix = Date.now();
    const game = gvDb.createGame({
      id: `game-p3-rb-${suffix}`,
      developerId: 'usr-dev-1',
      developerName: 'PixelForge',
      title: 'Rollback Quarantine Check',
      slug: `rb-quarantine-${suffix}`,
      status: 'PUBLISHED',
    });
    const qVer = gvDb.createVersion({
      id: `ver-p3-q-${suffix}`,
      gameId: game.id,
      versionNumber: '1.2.0',
      changelog: 'Quarantined release',
      entryFile: 'index.html',
      archiveChecksum: 'chk-q',
      archiveSizeBytes: 100,
      status: 'QUARANTINED',
    });
    const okVer = gvDb.createVersion({
      id: `ver-p3-ok-${suffix}`,
      gameId: game.id,
      versionNumber: '1.1.0',
      changelog: 'Safe release',
      entryFile: 'index.html',
      archiveChecksum: 'chk-ok',
      archiveSizeBytes: 100,
      status: 'PUBLISHED',
    });
    gvDb.updateGame(game.id, { currentVersionId: okVer.id });

    const sub = gvDb.createSubmission({
      gameId: game.id,
      gameTitle: game.title,
      versionId: okVer.id,
      developerId: 'usr-dev-1',
      developerName: 'PixelForge',
    });

    const qRbRes = await reviewSubmissionPost(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${sub.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          decision: 'ADMIN_ROLLBACK',
          targetVersionId: qVer.id,
          notes: 'Try unsafe rollback',
        }),
      }),
      { params: { id: sub.id } }
    );
    expect(qRbRes.status).toBe(400);

    const chgRes = await reviewSubmissionPost(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${sub.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          decision: 'REQUEST_CHANGES',
          changeDetails: '<script>alert(1)</script>Fix frame timing',
          changeReason: 'Audio distortion',
        }),
      }),
      { params: { id: sub.id } }
    );
    expect(chgRes.status).toBe(200);
    const chgBody = await chgRes.json();
    expect(chgBody.submission.changeRequested).not.toContain('<script>');
  });

  it('4. validates finance settle JSON payloads and element types cleanly while blocking MODERATOR', async () => {
    const modDenied = await settleFinancePost(
      new NextRequest('http://localhost:3000/api/admin/finance/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${modToken}` },
        body: JSON.stringify({ action: 'FINALIZE_PERIOD', period: 'Nov 2026' }),
      })
    );
    expect(modDenied.status).toBe(403);

    const badIds = await settleFinancePost(
      new NextRequest('http://localhost:3000/api/admin/finance/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ action: 'DISBURSE_BATCH', recordIds: [123, null] }),
      })
    );
    expect(badIds.status).toBe(400);

    const badJson = await settleFinancePost(
      new NextRequest('http://localhost:3000/api/admin/finance/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: '{invalid-json',
      })
    );
    expect(badJson.status).toBe(400);
  });

  it('5. fails strict production secret check when secrets are missing and strips client security key hints', async () => {
    const origEnv = process.env.NODE_ENV;
    const origVitest = process.env.VITEST;
    const origJwt = process.env.JWT_SECRET;
    const origSess = process.env.SESSION_SECRET;
    const origKey = process.env.ADMIN_SECURITY_KEY;
    const origPass = process.env.ADMIN_SECURITY_PASSKEY;
    const origInvite = process.env.ADMIN_INVITE_KEY;

    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      delete (process.env as Record<string, string | undefined>).VITEST;
      delete (process.env as Record<string, string | undefined>).JWT_SECRET;
      delete (process.env as Record<string, string | undefined>).SESSION_SECRET;
      delete (process.env as Record<string, string | undefined>).ADMIN_SECURITY_KEY;
      delete (process.env as Record<string, string | undefined>).ADMIN_SECURITY_PASSKEY;
      delete (process.env as Record<string, string | undefined>).ADMIN_INVITE_KEY;

      const checklist = await evaluateProductionDeploymentChecklist();
      const secretsItem = checklist.items.find((i) => i.id === 'CHECKLIST_SECURITY_SECRETS');
      expect(secretsItem?.passed).toBe(false);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = origEnv;
      if (origVitest !== undefined) process.env.VITEST = origVitest;
      if (origJwt !== undefined) process.env.JWT_SECRET = origJwt;
      if (origSess !== undefined) process.env.SESSION_SECRET = origSess;
      if (origKey !== undefined) process.env.ADMIN_SECURITY_KEY = origKey;
      if (origPass !== undefined) process.env.ADMIN_SECURITY_PASSKEY = origPass;
      if (origInvite !== undefined) process.env.ADMIN_INVITE_KEY = origInvite;
    }

    const signupCode = fs.readFileSync(
      path.join(process.cwd(), 'src/app/admin/auth/signup/page.tsx'),
      'utf8'
    );
    expect(signupCode).not.toContain('gv-admin-ops-2026');
  });

  it('6. disallows /admin in robots.txt and excludes /admin from sitemap while allowing player & developer sites', () => {
    const robotsConfig = robots();
    const firstRule = Array.isArray(robotsConfig.rules) ? robotsConfig.rules[0] : robotsConfig.rules;
    expect(firstRule.disallow).toContain('/admin');
    expect(firstRule.disallow).toContain('/admin/');
    expect(firstRule.allow).toContain('/');
    expect(firstRule.allow).toContain('/developer');

    const sitemapEntries = sitemap();
    const urls = sitemapEntries.map((entry) => entry.url);
    expect(urls.some((u) => u.endsWith('/'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/developer'))).toBe(true);
    expect(urls.some((u) => u.includes('/admin'))).toBe(false);
  });

  it('7. blocks direct /admin & /admin/auth access without secret access link (404 + noindex), and unlocks via signed HttpOnly gate cookie', async () => {
    const origAccessKey = process.env.ADMIN_PORTAL_ACCESS_KEY;
    try {
      process.env.ADMIN_PORTAL_ACCESS_KEY = 'secret-admin-link-2026';

      // Direct guesses without ?access= link MUST return 404 + X-Robots-Tag noindex
      const directAdminRes = await middleware(new NextRequest('http://localhost:3000/admin'));
      expect(directAdminRes.status).toBe(404);
      expect(directAdminRes.headers.get('x-robots-tag')).toContain('noindex');

      const directLoginRes = await middleware(new NextRequest('http://localhost:3000/admin/auth/login'));
      expect(directLoginRes.status).toBe(404);
      expect(directLoginRes.headers.get('x-robots-tag')).toContain('noindex');

      const wrongAccessRes = await middleware(
        new NextRequest('http://localhost:3000/admin/auth/login?access=wrong-key')
      );
      expect(wrongAccessRes.status).toBe(404);

      // Opening with the secret access link unlocks and strips ?access= via HttpOnly cookie
      const unlockRes = await middleware(
        new NextRequest('http://localhost:3000/admin?access=secret-admin-link-2026')
      );
      expect(unlockRes.status).toBe(307);
      const location = unlockRes.headers.get('location') || '';
      expect(location).toContain('/admin/auth/login');
      expect(location).not.toContain('secret-admin-link-2026');
      expect(unlockRes.headers.get('x-robots-tag')).toContain('noindex');

      const gateCookie = unlockRes.cookies.get('gameverse_admin_gate')?.value;
      expect(gateCookie).toBeTruthy();

      // Request WITH signed gate cookie can open /admin/auth/login
      const unlockedLoginRes = await middleware(
        new NextRequest('http://localhost:3000/admin/auth/login', {
          headers: { cookie: `gameverse_admin_gate=${gateCookie}` },
        })
      );
      expect(unlockedLoginRes.status).toBe(200);
      expect(unlockedLoginRes.headers.get('x-robots-tag')).toContain('noindex');
    } finally {
      if (origAccessKey !== undefined) {
        process.env.ADMIN_PORTAL_ACCESS_KEY = origAccessKey;
      } else {
        delete process.env.ADMIN_PORTAL_ACCESS_KEY;
      }
    }
  });
});
