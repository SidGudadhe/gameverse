import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import { gvDb } from '../src/lib/database';
import { generateToken, hashPassword } from '../src/lib/auth';
import { POST as submitGame } from '../src/app/api/developer/submit/route';
import { GET as getSubmissionDetail } from '../src/app/api/admin/submissions/[id]/route';
import { POST as reviewSubmission } from '../src/app/api/admin/submissions/[id]/review/route';
import { GET as getPlayerGame } from '../src/app/api/games/[slug]/route';
import {
  GET as getPlayTestBuild,
  POST as trackPlayTest,
} from '../src/app/api/play-test/[token]/route';

describe('Admin Pending Game Shareable Testing Link & Tester Counter', () => {
  const suffix = `playtest-${Date.now()}`;
  const createdUserIds: string[] = [];
  const createdGameIds: string[] = [];
  let adminHeader: string;
  let devHeader: string;
  let playerHeader: string;

  beforeEach(async () => {
    adminHeader = `Bearer ${generateToken({
      userId: 'usr-admin-1',
      email: 'admin@gameverse.com',
      role: 'ADMIN',
      name: 'System Admin',
    })}`;

    if (createdUserIds.length === 0) {
      const pwHash = await hashPassword('DevPass123!');
      const devUser = gvDb.createUser({
        id: `usr-${suffix}-dev`,
        email: `dev.${suffix}@gameverse.test`,
        name: 'Playtest Studio',
        role: 'DEVELOPER',
        emailVerified: true,
        passwordHash: pwHash,
      });
      createdUserIds.push(devUser.id);
      gvDb.saveAgreement({
        userId: devUser.id,
        agreementVersion: 'v1.0-2026',
        ipAddress: '127.0.0.1',
        accountStatus: 'ACTIVE',
      });

      devHeader = `Bearer ${generateToken({
        userId: devUser.id,
        email: devUser.email,
        role: 'DEVELOPER',
        name: devUser.name,
      })}`;

      playerHeader = `Bearer ${generateToken({
        userId: `usr-${suffix}-player`,
        email: `player.${suffix}@gamer.test`,
        role: 'PLAYER',
        name: 'ExternalTester',
      })}`;
    }
  });

  it('1. Review & QA places Shareable Game Testing Link and Tested by Users counter right underneath the Viewport iframe', () => {
    const reviewContent = fs.readFileSync(
      path.join(process.cwd(), 'src/app/admin/review/[id]/page.tsx'),
      'utf8'
    );
    const playTestPage = fs.readFileSync(
      path.join(process.cwd(), 'src/app/play-test/[token]/page.tsx'),
      'utf8'
    );

    const iframeIdx = reviewContent.indexOf('Sandboxed Game Runner Preview');
    const linkIdx = reviewContent.indexOf('Shareable Game Testing Link');
    const countIdx = reviewContent.indexOf('Tested by Users:');
    const consoleIdx = reviewContent.indexOf('Sandbox Telemetry Console');

    expect(iframeIdx).toBeGreaterThan(-1);
    expect(linkIdx).toBeGreaterThan(iframeIdx);
    expect(countIdx).toBeGreaterThan(linkIdx);
    expect(consoleIdx).toBeGreaterThan(countIdx);

    expect(playTestPage).toContain('Pre-Release Test Build');
    expect(playTestPage).toContain('allow-scripts allow-same-origin allow-pointer-lock');
  });

  it('2. Generates a shareable playTestToken for pending builds, allows unauthenticated testing, counts unique testers accurately, and blocks once rejected', async () => {
    const zip = new AdmZip();
    zip.addFile(
      'index.html',
      Buffer.from('<!DOCTYPE html><html><title>Pending QA Playtest</title><body>Playing!</body></html>')
    );
    const fileBase64 = zip.toBuffer().toString('base64');

    const slug = `qa-test-${suffix}`;
    const subRes = await submitGame(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({
          title: 'Pending QA Playtest Title',
          slug,
          versionNumber: '1.0.0',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          fileBase64,
        }),
      })
    );
    expect(subRes.status).toBe(201);
    const subData = await subRes.json();
    createdGameIds.push(subData.game.id);
    const submissionId = subData.submission.id;

    // Verify Admin submission detail returns playTestToken and 0 initial testers
    const detailRes = await getSubmissionDetail(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${submissionId}`, {
        headers: { authorization: adminHeader },
      }),
      { params: { id: submissionId } }
    );
    expect(detailRes.status).toBe(200);
    const detailData = await detailRes.json();
    const token = detailData.submission.playTestToken;
    expect(token).toMatch(/^qt_[a-f0-9]+$/);
    expect(detailData.testedUsersCount).toBe(0);
    expect(detailData.testPlaysCount).toBe(0);

    // Public Player catalog MUST still block unapproved pending game (404)
    const publicRes = await getPlayerGame(
      new NextRequest(`http://localhost:3000/api/games/${slug}`),
      { params: { slug } }
    );
    expect(publicRes.status).toBe(404);

    // Unknown token returns 404
    const badRes = await getPlayTestBuild(
      new NextRequest('http://localhost:3000/api/play-test/qt_doesnotexist'),
      { params: { token: 'qt_doesnotexist' } }
    );
    expect(badRes.status).toBe(404);

    // Unauthenticated shared tester opens build metadata cleanly (200)
    const getBuildRes = await getPlayTestBuild(
      new NextRequest(`http://localhost:3000/api/play-test/${token}`),
      { params: { token } }
    );
    expect(getBuildRes.status).toBe(200);
    const buildPayload = await getBuildRes.json();
    expect(buildPayload.testBuild.gameTitle).toBe('Pending QA Playtest Title');
    expect(buildPayload.testBuild.sandboxUrl).toBe(`/sandbox/${subData.game.id}/${subData.version.id}`);

    // Tester 1 plays -> 1 unique user, 1 total run
    const track1Res = await trackPlayTest(
      new NextRequest(`http://localhost:3000/api/play-test/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId: 'tester_alpha_111' }),
      }),
      { params: { token } }
    );
    expect(track1Res.status).toBe(200);
    const track1Data = await track1Res.json();
    expect(track1Data.countedNewTester).toBe(true);
    expect(track1Data.testedUsersCount).toBe(1);
    expect(track1Data.testPlaysCount).toBe(1);

    // Same Tester 1 replays -> still 1 unique user, 2 total runs
    const track1AgainRes = await trackPlayTest(
      new NextRequest(`http://localhost:3000/api/play-test/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId: 'tester_alpha_111' }),
      }),
      { params: { token } }
    );
    const track1AgainData = await track1AgainRes.json();
    expect(track1AgainData.countedNewTester).toBe(false);
    expect(track1AgainData.testedUsersCount).toBe(1);
    expect(track1AgainData.testPlaysCount).toBe(2);

    // Guest Tester 2 plays -> 2 unique users, 3 total runs
    const track2Res = await trackPlayTest(
      new NextRequest(`http://localhost:3000/api/play-test/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId: 'tester_beta_222' }),
      }),
      { params: { token } }
    );
    const track2Data = await track2Res.json();
    expect(track2Data.testedUsersCount).toBe(2);
    expect(track2Data.testPlaysCount).toBe(3);

    // Logged-in Player User 3 plays -> 3 unique users, 4 total runs
    const track3Res = await trackPlayTest(
      new NextRequest(`http://localhost:3000/api/play-test/${token}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: playerHeader,
        },
        body: JSON.stringify({}),
      }),
      { params: { token } }
    );
    const track3Data = await track3Res.json();
    expect(track3Data.testedUsersCount).toBe(3);
    expect(track3Data.testPlaysCount).toBe(4);

    // Verify Admin Submission detail now reflects 3 tested users
    const afterDetailRes = await getSubmissionDetail(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${submissionId}`, {
        headers: { authorization: adminHeader },
      }),
      { params: { id: submissionId } }
    );
    const afterDetailData = await afterDetailRes.json();
    expect(afterDetailData.testedUsersCount).toBe(3);
    expect(afterDetailData.testPlaysCount).toBe(4);

    // Admin rejects build -> play-test link immediately stops serving (403)
    const rejectRes = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${submissionId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({
          decision: 'REJECT',
          rejectionReason: 'Failed QA testing check',
          directRejectGame: true,
        }),
      }),
      { params: { id: submissionId } }
    );
    expect(rejectRes.status).toBe(200);

    const blockedAfterReject = await getPlayTestBuild(
      new NextRequest(`http://localhost:3000/api/play-test/${token}`),
      { params: { token } }
    );
    expect(blockedAfterReject.status).toBe(403);
  });

  afterAll(() => {
    const dbAny = gvDb as any;
    const gameSet = new Set(createdGameIds);
    const userSet = new Set(createdUserIds);

    for (const gId of createdGameIds) {
      const p = path.join(process.cwd(), '.data', 'games', gId);
      if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
    }

    dbAny.state.games = dbAny.state.games.filter((g: any) => !gameSet.has(g.id));
    dbAny.state.versions = dbAny.state.versions.filter((v: any) => !gameSet.has(v.gameId));
    dbAny.state.submissions = dbAny.state.submissions.filter((s: any) => !gameSet.has(s.gameId));
    dbAny.state.auditLogs = dbAny.state.auditLogs.filter(
      (a: any) => !gameSet.has(a.targetId) && !String(a.details?.gameId || '').startsWith(`game-qa-test-${suffix}`)
    );
    dbAny.state.users = dbAny.state.users.filter((u: any) => !userSet.has(u.id));
    dbAny.state.profiles = dbAny.state.profiles.filter((p: any) => !userSet.has(p.userId));
    dbAny.state.agreements = dbAny.state.agreements.filter((a: any) => !userSet.has(a.userId));
    dbAny.persistState();
  });
});
