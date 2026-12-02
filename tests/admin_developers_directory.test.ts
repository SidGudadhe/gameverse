import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import { gvDb } from '../src/lib/database';
import { generateToken, hashPassword } from '../src/lib/auth';
import { GET as getAdminDevelopers } from '../src/app/api/admin/developers/route';
import { GET as getAdminDeveloperById } from '../src/app/api/admin/developers/[id]/route';
import { POST as submitGame } from '../src/app/api/developer/submit/route';
import { POST as reviewSubmission } from '../src/app/api/admin/submissions/[id]/review/route';
import { POST as reportGame } from '../src/app/api/player/report/route';

describe('Admin Developers Directory & Dedicated Developer Detail Page', () => {
  const suffix = `devdir-${Date.now()}`;
  const createdUserIds: string[] = [];
  const createdGameIds: string[] = [];
  let adminHeader: string;
  let devId: string;
  let devHeader: string;
  let zeroGameDevId: string;
  let playerHeader: string;

  beforeEach(async () => {
    const adminToken = generateToken({
      userId: 'usr-admin-1',
      email: 'admin@gameverse.com',
      role: 'ADMIN',
      name: 'System Admin',
    });
    adminHeader = `Bearer ${adminToken}`;

    if (!devId) {
      const pwHash = await hashPassword('DevPass123!');
      const dev = gvDb.createUser({
        id: `usr-${suffix}-1`,
        email: `studio.${suffix}@gameverse.test`,
        name: 'Nova Craft Interactive',
        role: 'DEVELOPER',
        emailVerified: true,
        passwordHash: pwHash,
      });
      devId = dev.id;
      createdUserIds.push(dev.id);

      gvDb.saveAgreement({
        userId: dev.id,
        agreementVersion: 'v1.0-2026',
        ipAddress: '127.0.0.1',
        accountStatus: 'ACTIVE',
      });
      // Seed earnings/bank/UPI to verify Admin Developers pages & APIs strictly exclude financial/earning data
      gvDb.updateDeveloperSettings(dev.id, {
        currency: 'INR',
        studioVerified: true,
        bankAccount: {
          accountNumber: '123456789042',
          ifscCode: 'HDFC0000123',
          beneficiaryName: 'Nova Craft Interactive',
          bankName: 'HDFC Bank',
        },
        upi: {
          upiId: 'novacraft@okhdfcbank',
          beneficiaryName: 'Nova Craft Interactive',
        },
      });
      gvDb.createFinancialRecord({
        creatorId: dev.id,
        gameId: 'all-titles',
        gameTitle: 'All Studio Games',
        period: '2026-11',
        grossRevenue: 10000,
        deductions: 0,
        netRevenue: 10000,
        creatorShare: 5000,
        status: 'FINALIZED',
      });

      const zeroDev = gvDb.createUser({
        id: `usr-${suffix}-2`,
        email: `newbie.${suffix}@gameverse.test`,
        name: 'ZeroGame Indie',
        role: 'DEVELOPER',
        passwordHash: pwHash,
      });
      zeroGameDevId = zeroDev.id;
      createdUserIds.push(zeroDev.id);

      devHeader = `Bearer ${generateToken({
        userId: dev.id,
        email: dev.email,
        role: 'DEVELOPER',
        name: dev.name,
      })}`;

      playerHeader = `Bearer ${generateToken({
        userId: 'usr-player-1',
        email: 'player@gamer.com',
        role: 'PLAYER',
        name: 'NeoGamer99',
      })}`;
    }
  });

  it('1. AdminLayout keeps Developers beside QA Submissions Queue, accounts click through to [id], and zero earnings/payout UI exists', () => {
    const layoutContent = fs.readFileSync(
      path.join(process.cwd(), 'src/app/admin/layout.tsx'),
      'utf8'
    );
    const listPageContent = fs.readFileSync(
      path.join(process.cwd(), 'src/app/admin/developers/page.tsx'),
      'utf8'
    );
    const detailPageContent = fs.readFileSync(
      path.join(process.cwd(), 'src/app/admin/developers/[id]/page.tsx'),
      'utf8'
    );

    const qaIdx = layoutContent.indexOf('QA Submissions Queue');
    const devIdx = layoutContent.indexOf('/admin/developers');
    const auditIdx = layoutContent.indexOf('/admin/audit-logs');
    expect(qaIdx).toBeGreaterThan(-1);
    expect(devIdx).toBeGreaterThan(qaIdx);
    expect(auditIdx).toBeGreaterThan(devIdx);

    // List page links each developer card directly to /admin/developers/[id]
    expect(listPageContent).toContain('/admin/developers/${encodeURIComponent(dev.id)}');
    expect(listPageContent).toContain('Open Account');

    // Dedicated detail page displays Admin-essential info without duplicate Published Live Games section or Player website jump links
    expect(detailPageContent).toContain('Developer Inspection:');
    expect(detailPageContent).toContain('Creator Agreement Compliance');
    expect(detailPageContent).not.toContain('Published Live Games');
    expect(detailPageContent).not.toContain('/game/${');
    expect(detailPageContent).toContain('All Games, Statuses &amp; Problem Diagnostics');

    // Strictly zero earning / payout / bank / UPI leakage in either page
    for (const content of [listPageContent, detailPageContent]) {
      expect(content).not.toContain('Revenue Ledger');
      expect(content).not.toContain('Payout Connection');
      expect(content).not.toContain('lifetimePaid');
      expect(content).not.toContain('availableBalance');
      expect(content).not.toContain('bankAccountMasked');
      expect(content).not.toContain('upiId');
    }
  });

  it('2. Enforces strict Admin RBAC on list & detail endpoints and excludes earnings, bank, UPI, and credential fields', async () => {
    const unauthList = await getAdminDevelopers(
      new NextRequest('http://localhost:3000/api/admin/developers')
    );
    expect(unauthList.status).toBe(401);

    const playerDetail = await getAdminDeveloperById(
      new NextRequest(`http://localhost:3000/api/admin/developers/${devId}`, {
        headers: { authorization: playerHeader },
      }),
      { params: { id: devId } }
    );
    expect(playerDetail.status).toBe(403);

    const devDetailBlocked = await getAdminDeveloperById(
      new NextRequest(`http://localhost:3000/api/admin/developers/${devId}`, {
        headers: { authorization: devHeader },
      }),
      { params: { id: devId } }
    );
    expect(devDetailBlocked.status).toBe(403);

    const missingRes = await getAdminDeveloperById(
      new NextRequest('http://localhost:3000/api/admin/developers/usr-does-not-exist', {
        headers: { authorization: adminHeader },
      }),
      { params: { id: 'usr-does-not-exist' } }
    );
    expect(missingRes.status).toBe(404);

    // Admin list endpoint returns compact directory cards without financial/earning/credential fields
    const listRes = await getAdminDevelopers(
      new NextRequest('http://localhost:3000/api/admin/developers', {
        headers: { authorization: adminHeader },
      })
    );
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    const listTarget = listData.developers.find((d: any) => d.id === devId);
    expect(listTarget).toBeDefined();
    expect(listTarget.passwordHash).toBeUndefined();
    expect(listTarget.twoFactorSecret).toBeUndefined();
    expect(listTarget.payoutSetup).toBeUndefined();
    expect(listTarget.availableBalance).toBeUndefined();
    expect(listTarget.lifetimePaid).toBeUndefined();

    // Admin detail endpoint returns clean Ops record without financial/earning/bio data
    const detailRes = await getAdminDeveloperById(
      new NextRequest(`http://localhost:3000/api/admin/developers/${devId}`, {
        headers: { authorization: adminHeader },
      }),
      { params: { id: devId } }
    );
    expect(detailRes.status).toBe(200);
    const detailData = await detailRes.json();
    expect(detailData.developer.id).toBe(devId);
    expect(detailData.developer.passwordHash).toBeUndefined();
    expect(detailData.developer.twoFactorSecret).toBeUndefined();
    expect(detailData.developer.payoutSetup).toBeUndefined();
    expect(detailData.developer.availableBalance).toBeUndefined();
    expect(detailData.developer.lifetimePaid).toBeUndefined();
    expect(detailData.developer.profile.bio).toBeUndefined();

    const zeroDev = listData.developers.find((d: any) => d.id === zeroGameDevId);
    expect(zeroDev).toBeDefined();
    expect(zeroDev.stats.totalGames).toBe(0);
    expect(zeroDev.stats.publishedCount).toBe(0);
  });

  it('3. Dedicated developer detail endpoint aggregates published games, statuses (Paused/Rejected), and game problems accurately', async () => {
    const zip = new AdmZip();
    zip.addFile('index.html', Buffer.from('<!DOCTYPE html><html><title>DevDir Game</title></html>'));
    const fileBase64 = zip.toBuffer().toString('base64');

    // Game A -> Published + Player Report
    const slugA = `alpha-live-${suffix}`;
    const subARes = await submitGame(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({
          title: 'Alpha Live Quest',
          slug: slugA,
          versionNumber: '1.0.0',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          fileBase64,
        }),
      })
    );
    expect(subARes.status).toBe(201);
    const subAData = await subARes.json();
    createdGameIds.push(subAData.game.id);

    await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${subAData.submission.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({ decision: 'APPROVE' }),
      }),
      { params: { id: subAData.submission.id } }
    );

    const repRes = await reportGame(
      new NextRequest('http://localhost:3000/api/player/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: subAData.game.id,
          gameTitle: 'Alpha Live Quest',
          gameSlug: slugA,
          reason: 'Audio glitch in level 2',
          details: 'Background loop cuts off on Safari',
        }),
      })
    );
    expect(repRes.status).toBe(200);

    // Game B -> Published -> Paused by Admin
    const slugB = `beta-paused-${suffix}`;
    const subBRes = await submitGame(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({
          title: 'Beta Paused Racer',
          slug: slugB,
          versionNumber: '1.0.0',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          fileBase64,
        }),
      })
    );
    const subBData = await subBRes.json();
    createdGameIds.push(subBData.game.id);

    await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${subBData.submission.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({ decision: 'APPROVE' }),
      }),
      { params: { id: subBData.submission.id } }
    );

    await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${subBData.submission.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({
          decision: 'REQUEST_CHANGES',
          changeDetails: 'Fix leaderboard freeze on mobile portrait',
          changeReason: 'Blocks gameplay progress',
          pausePublish: true,
        }),
      }),
      { params: { id: subBData.submission.id } }
    );

    // Game C -> Submitted -> Rejected directly
    const slugC = `gamma-rej-${suffix}`;
    const subCRes = await submitGame(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({
          title: 'Gamma Rejected Build',
          slug: slugC,
          versionNumber: '1.0.0',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          fileBase64,
        }),
      })
    );
    const subCData = await subCRes.json();
    createdGameIds.push(subCData.game.id);

    await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${subCData.submission.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({
          decision: 'REJECT',
          rejectionReason: 'Unauthorized external beacon in script',
          directRejectGame: true,
        }),
      }),
      { params: { id: subCData.submission.id } }
    );

    // Fetch dedicated developer detail endpoint
    const detailRes = await getAdminDeveloperById(
      new NextRequest(`http://localhost:3000/api/admin/developers/${devId}`, {
        headers: { authorization: adminHeader },
      }),
      { params: { id: devId } }
    );
    expect(detailRes.status).toBe(200);
    const { developer: targetDev } = await detailRes.json();

    expect(targetDev.accountStatus).toBe('ACTIVE');
    expect(targetDev.agreementVersion).toBe('v1.0-2026');
    expect(targetDev.stats.totalGames).toBe(3);
    expect(targetDev.stats.publishedCount).toBe(1);
    expect(targetDev.stats.pausedCount).toBe(1);
    expect(targetDev.stats.rejectedCount).toBe(1);
    expect(targetDev.stats.gamesWithProblemsCount).toBe(3);
    expect(targetDev.publishedGames.map((g: any) => g.title)).toEqual(['Alpha Live Quest']);

    const gameA = targetDev.games.find((g: any) => g.id === subAData.game.id);
    expect(gameA.status).toBe('PUBLISHED');
    expect(gameA.problems.some((p: any) => p.source === 'PLAYER_REPORT' && p.title.includes('Audio glitch'))).toBe(true);

    const gameB = targetDev.games.find((g: any) => g.id === subBData.game.id);
    expect(gameB.status).toBe('UNPUBLISHED');
    expect(gameB.statusLabel).toBe('Paused from Player Site');
    expect(gameB.problems.some((p: any) => p.source === 'ADMIN_PAUSE' && p.description.includes('Fix leaderboard freeze'))).toBe(true);

    const gameC = targetDev.games.find((g: any) => g.id === subCData.game.id);
    expect(gameC.status).toBe('REJECTED');
    expect(gameC.problems.some((p: any) => p.source === 'ADMIN_REJECT' && p.description.includes('Unauthorized external beacon'))).toBe(true);

    // Verify HAS_PROBLEMS filter on list endpoint
    const probsRes = await getAdminDevelopers(
      new NextRequest(`http://localhost:3000/api/admin/developers?filter=HAS_PROBLEMS&search=${encodeURIComponent(suffix)}`, {
        headers: { authorization: adminHeader },
      })
    );
    const probsData = await probsRes.json();
    expect(probsData.developers.some((d: any) => d.id === devId)).toBe(true);
    expect(probsData.developers.some((d: any) => d.id === zeroGameDevId)).toBe(false);
  });

  afterAll(() => {
    const dbAny = gvDb as any;
    const gameIdSet = new Set(createdGameIds);
    const userIdSet = new Set(createdUserIds);

    for (const gId of createdGameIds) {
      const p = path.join(process.cwd(), '.data', 'games', gId);
      if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
    }

    dbAny.state.games = dbAny.state.games.filter((g: any) => !gameIdSet.has(g.id));
    dbAny.state.versions = dbAny.state.versions.filter((v: any) => !gameIdSet.has(v.gameId));
    dbAny.state.submissions = dbAny.state.submissions.filter((s: any) => !gameIdSet.has(s.gameId));
    dbAny.state.supportTickets = dbAny.state.supportTickets.filter((t: any) => !userIdSet.has(t.creatorId));
    dbAny.state.financialRecords = dbAny.state.financialRecords.filter(
      (f: any) => !userIdSet.has(f.creatorId) && !String(f.creatorId || '').startsWith('usr-devdir-')
    );
    dbAny.state.auditLogs = dbAny.state.auditLogs.filter(
      (a: any) => !gameIdSet.has(a.targetId) && !String(a.details?.gameSlug || '').includes(suffix)
    );
    dbAny.state.users = dbAny.state.users.filter(
      (u: any) => !userIdSet.has(u.id) && !String(u.id || '').startsWith('usr-devdir-')
    );
    dbAny.state.profiles = dbAny.state.profiles.filter(
      (p: any) => !userIdSet.has(p.userId) && !String(p.userId || '').startsWith('usr-devdir-')
    );
    dbAny.state.agreements = dbAny.state.agreements.filter(
      (a: any) => !userIdSet.has(a.userId) && !String(a.userId || '').startsWith('usr-devdir-')
    );
    dbAny.state.developerSettings = dbAny.state.developerSettings.filter(
      (s: any) => !userIdSet.has(s.userId) && !String(s.userId || '').startsWith('usr-devdir-')
    );
    dbAny.persistState();
  });
});
