import { describe, it, expect, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import { NextRequest } from 'next/server';
import { gvDb } from '../src/lib/database';
import { generateToken, verifyToken } from '../src/lib/auth';
import { gameverseStorage } from '../src/lib/storage';
import { POST as onboardPost } from '../src/app/api/developer/onboard/route';
import { PUT as profilePut } from '../src/app/api/developer/profile/route';
import { POST as uploadLegacyPost } from '../src/app/api/developer/upload/route';
import { POST as uploadSessionPost } from '../src/app/api/developer/upload/session/route';
import { PUT as uploadPresignedPut } from '../src/app/api/developer/upload/presigned/route';
import { POST as uploadProcessPost } from '../src/app/api/developer/upload/process/route';
import { POST as uploadVideoPost } from '../src/app/api/developer/upload/video/route';
import { POST as submitPost } from '../src/app/api/developer/submit/route';
import { POST as versionsPost } from '../src/app/api/developer/games/[id]/versions/route';
import { POST as rollbackPost } from '../src/app/api/developer/games/[id]/rollback/route';
import { GET as sandboxGet } from '../src/app/api/sandbox/files/[gameId]/[versionId]/[...file]/route';
import { GET as analyticsExportGet } from '../src/app/api/developer/analytics/export/route';
import { GET as betaAccessGet } from '../src/app/api/developer/beta-access/route';
import { PUT as devSettingsPut } from '../src/app/api/developer/settings/route';
import { POST as devSupportPost } from '../src/app/api/developer/support/route';

function makeValidGameZipBase64(html = '<html><body><h1>Test</h1></body></html>'): string {
  const zip = new AdmZip();
  zip.addFile('index.html', Buffer.from(html, 'utf8'));
  return zip.toBuffer().toString('base64');
}

describe('Portal 2 Deep Hardening & Regression Suite (P2-01..P2-10)', () => {
  const createdTempDirs: string[] = [];

  afterAll(() => {
    for (const dir of createdTempDirs) {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('1. enforces Portal DEVELOPER JWT scope on onboard and blocks unsafe URLs on onboard/profile', async () => {
    const suffix = Date.now();
    const playerUser = gvDb.createUser({
      id: `usr-p2-onb-${suffix}`,
      name: 'Player Become Dev',
      email: `p2onb_${suffix}@example.com`,
      passwordHash: 'hash',
      role: 'PLAYER',
      emailVerified: true,
    });
    gvDb.updateUser(playerUser.id, { tokenVersion: 4 });
    const playerToken = generateToken({
      userId: playerUser.id,
      email: playerUser.email,
      role: 'PLAYER',
      portal: 'PLAYER',
      name: playerUser.name,
      tokenVersion: 4,
    });

    const badWebReq = new NextRequest('http://localhost:3000/api/developer/onboard', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${playerToken}`,
      },
      body: JSON.stringify({
        agreementVersion: '2.0',
        studioName: 'Valid Studio',
        website: 'javascript:alert(1)',
      }),
    });
    const badWebRes = await onboardPost(badWebReq);
    expect(badWebRes.status).toBe(400);

    const okReq = new NextRequest('http://localhost:3000/api/developer/onboard', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${playerToken}`,
      },
      body: JSON.stringify({
        agreementVersion: '2.0',
        studioName: 'Clean Orbit <b>Studio</b>',
        website: 'https://cleanorbit.example',
      }),
    });
    const okRes = await onboardPost(okReq);
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    const decoded = verifyToken(okBody.token);
    expect(decoded?.role).toBe('DEVELOPER');
    expect(decoded?.portal).toBe('DEVELOPER');
    expect(decoded?.tokenVersion).toBe(4);
    expect(okBody.profile.studioName).not.toContain('<');
    expect(okBody.profile.studioName).not.toContain('>');

    const badProfileReq = new NextRequest('http://localhost:3000/api/developer/profile', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${okBody.token}`,
      },
      body: JSON.stringify({ portfolioUrl: 'javascript:evil()' }),
    });
    const badProfileRes = await profilePut(badProfileReq);
    expect(badProfileRes.status).toBe(400);
  });

  it('2. blocks unauthenticated legacy upload, cross-tenant tempUploadId hijack, and path traversal', async () => {
    const suffix = Date.now();
    const devA = gvDb.createUser({
      id: `usr-p2-deva-${suffix}`,
      name: 'Studio A',
      email: `deva_${suffix}@example.com`,
      passwordHash: 'hash',
      role: 'DEVELOPER',
      emailVerified: true,
    });
    const devB = gvDb.createUser({
      id: `usr-p2-devb-${suffix}`,
      name: 'Studio B',
      email: `devb_${suffix}@example.com`,
      passwordHash: 'hash',
      role: 'DEVELOPER',
      emailVerified: true,
    });
    gvDb.saveAgreement({ userId: devA.id, agreementVersion: '2.0', ipAddress: '127.0.0.1', accountStatus: 'ACTIVE' });
    gvDb.saveAgreement({ userId: devB.id, agreementVersion: '2.0', ipAddress: '127.0.0.1', accountStatus: 'ACTIVE' });

    const tokA = generateToken({ userId: devA.id, email: devA.email, role: 'DEVELOPER', portal: 'DEVELOPER', name: devA.name });
    const tokB = generateToken({ userId: devB.id, email: devB.email, role: 'DEVELOPER', portal: 'DEVELOPER', name: devB.name });

    const unauthUpload = await uploadLegacyPost(
      new NextRequest('http://localhost:3000/api/developer/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileBase64: makeValidGameZipBase64(), fileName: 'game.zip' }),
      })
    );
    expect(unauthUpload.status).toBe(401);

    const authUpload = await uploadLegacyPost(
      new NextRequest('http://localhost:3000/api/developer/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA}` },
        body: JSON.stringify({ fileBase64: makeValidGameZipBase64(), fileName: 'game.zip' }),
      })
    );
    expect(authUpload.status).toBe(200);
    const upBody = await authUpload.json();
    createdTempDirs.push(path.join(process.cwd(), '.data', 'staging', upBody.tempUploadId));

    // Studio B attempting to submit Studio A's staged tempUploadId gets 403
    const hijackRes = await submitPost(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokB}` },
        body: JSON.stringify({
          title: 'Hijacked Build',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          tempUploadId: upBody.tempUploadId,
        }),
      })
    );
    expect(hijackRes.status).toBe(403);

    // Path traversal tempUploadId gets 400
    const travRes = await submitPost(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokB}` },
        body: JSON.stringify({
          title: 'Traversal Attempt',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          tempUploadId: '../../etc',
        }),
      })
    );
    expect(travRes.status).toBe(400);
  });

  it('3. verifies presigned PUT signature tokens, blocks cross-tenant upload/process, and rejects XSS disguised video uploads', async () => {
    const suffix = Date.now();
    const devA = gvDb.createUser({
      id: `usr-p2-presa-${suffix}`,
      name: 'Presign A',
      email: `presa_${suffix}@example.com`,
      passwordHash: 'hash',
      role: 'DEVELOPER',
      emailVerified: true,
    });
    const devB = gvDb.createUser({
      id: `usr-p2-presb-${suffix}`,
      name: 'Presign B',
      email: `presb_${suffix}@example.com`,
      passwordHash: 'hash',
      role: 'DEVELOPER',
      emailVerified: true,
    });
    const tokA = generateToken({ userId: devA.id, email: devA.email, role: 'DEVELOPER', portal: 'DEVELOPER', name: devA.name });
    const tokB = generateToken({ userId: devB.id, email: devB.email, role: 'DEVELOPER', portal: 'DEVELOPER', name: devB.name });

    const gameB = gvDb.createGame({
      id: `game-presb-${suffix}`,
      developerId: devB.id,
      developerName: devB.name,
      title: 'Studio B Protected Game',
      slug: `studio-b-protected-${suffix}`,
    });

    const sessRes = await uploadSessionPost(
      new NextRequest('http://localhost:3000/api/developer/upload/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA}` },
        body: JSON.stringify({ fileName: 'bundle.zip', fileSizeBytes: 500 }),
      })
    );
    expect(sessRes.status).toBe(201);
    const sessBody = await sessRes.json();

    // Forged presigned token must be rejected
    const forgedUrl = new URL(sessBody.uploadUrl);
    forgedUrl.searchParams.set('token', 'forged-token-value');
    const forgedPut = await uploadPresignedPut(
      new NextRequest(forgedUrl.toString(), {
        method: 'PUT',
        body: Buffer.from(makeValidGameZipBase64(), 'base64'),
      })
    );
    expect(forgedPut.status).toBe(403);

    // Valid token succeeds
    const okPut = await uploadPresignedPut(
      new NextRequest(sessBody.uploadUrl, {
        method: 'PUT',
        body: Buffer.from(makeValidGameZipBase64(), 'base64'),
      })
    );
    expect(okPut.status).toBe(200);

    // Studio A cannot process its upload into Studio B's gameId
    const crossProc = await uploadProcessPost(
      new NextRequest('http://localhost:3000/api/developer/upload/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA}` },
        body: JSON.stringify({
          sessionId: sessBody.session.id,
          gameId: gameB.id,
          versionNumber: '1.0.1',
        }),
      })
    );
    expect(crossProc.status).toBe(403);

    // Disguised HTML uploaded with video/mp4 Content-Type must be rejected (zero XSS stored in public/videos/uploads)
    const fd = new FormData();
    const maliciousFile = new File(['<script>alert(1)</script>'], 'exploit.html', { type: 'video/mp4' });
    fd.append('video', maliciousFile);
    const vidRes = await uploadVideoPost(
      new NextRequest('http://localhost:3000/api/developer/upload/video', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokA}` },
        body: fd,
      })
    );
    expect(vidRes.status).toBe(400);

    // Fake .mp4 without ftyp signature must also fail
    const fd2 = new FormData();
    const fakeMp4 = new File(['<script>alert(2)</script>'], 'exploit.mp4', { type: 'video/mp4' });
    fd2.append('video', fakeMp4);
    const vidRes2 = await uploadVideoPost(
      new NextRequest('http://localhost:3000/api/developer/upload/video', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokA}` },
        body: fd2,
      })
    );
    expect(vidRes2.status).toBe(400);
  });

  it('4. blocks cross-tenant version session attach, invalid rollback states, and unsafe submit URLs', async () => {
    const suffix = Date.now();
    const devA = gvDb.createUser({
      id: `usr-p2-vera-${suffix}`,
      name: 'Ver A',
      email: `vera_${suffix}@example.com`,
      passwordHash: 'hash',
      role: 'DEVELOPER',
      emailVerified: true,
    });
    const devB = gvDb.createUser({
      id: `usr-p2-verb-${suffix}`,
      name: 'Ver B',
      email: `verb_${suffix}@example.com`,
      passwordHash: 'hash',
      role: 'DEVELOPER',
      emailVerified: true,
    });
    gvDb.saveAgreement({ userId: devA.id, agreementVersion: '2.0', ipAddress: '127.0.0.1', accountStatus: 'ACTIVE' });
    const tokA = generateToken({ userId: devA.id, email: devA.email, role: 'DEVELOPER', portal: 'DEVELOPER', name: devA.name });
    const tokB = generateToken({ userId: devB.id, email: devB.email, role: 'DEVELOPER', portal: 'DEVELOPER', name: devB.name });

    // Submit with symbols-only slug -> 400; javascript thumbnail -> 400
    const badSlugRes = await submitPost(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA}` },
        body: JSON.stringify({
          title: '!!!',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
        }),
      })
    );
    expect(badSlugRes.status).toBe(400);

    const badThumbRes = await submitPost(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA}` },
        body: JSON.stringify({
          title: `Valid Game ${suffix}`,
          thumbnailUrl: 'javascript:alert(1)',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
        }),
      })
    );
    expect(badThumbRes.status).toBe(400);

    // Rejected game cannot self-rollback to PUBLISHED
    const rejGame = gvDb.createGame({
      id: `game-rej-${suffix}`,
      developerId: devA.id,
      developerName: devA.name,
      title: 'Paused Rejected Game',
      slug: `paused-rej-${suffix}`,
      status: 'REJECTED',
    });
    const v1 = gvDb.createVersion({
      id: `ver-rej-1-${suffix}`,
      gameId: rejGame.id,
      versionNumber: '1.0.0',
      changelog: 'v1',
      entryFile: 'index.html',
      archiveChecksum: 'chk',
      archiveSizeBytes: 100,
      status: 'APPROVED',
    });
    const rollbackRes = await rollbackPost(
      new NextRequest(`http://localhost:3000/api/developer/games/${rejGame.id}/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA}` },
        body: JSON.stringify({
          targetVersionId: v1.id,
          reason: 'Trying to bypass rejection via rollback',
        }),
      }),
      { params: { id: rejGame.id } }
    );
    expect(rollbackRes.status).toBe(403);

    // Cross-tenant uploadSessionId in versions POST returns 403
    const sessB = gvDb.createUploadSession({
      gameId: `game-other-${suffix}`,
      developerId: devB.id,
      fileName: 'b.zip',
      fileSizeBytes: 123,
      status: 'UPLOADED',
      storageKey: `games/other/b_${suffix}.zip`,
      uploadUrl: 'http://localhost:3000/api/developer/upload/presigned?key=k&token=t',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    const verCross = await versionsPost(
      new NextRequest(`http://localhost:3000/api/developer/games/${rejGame.id}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA}` },
        body: JSON.stringify({
          versionNumber: '1.0.2',
          changelog: 'Hijack attempt',
          uploadSessionId: sessB.id,
        }),
      }),
      { params: { id: rejGame.id } }
    );
    expect(verCross.status).toBe(403);
  });

  it('5. hardens storage path containment and sandbox XSS / quarantine / unpublished access control', async () => {
    expect(await gameverseStorage.getObject('../../package.json')).toBeNull();
    expect((await gameverseStorage.headObject('../../package.json')).exists).toBe(false);
    expect(await gameverseStorage.deleteObject('../../package.json')).toBe(false);

    // Escaped reflected versionId on test fixture fallback
    const xssRes = await sandboxGet(
      new NextRequest('http://localhost:3000/api/sandbox/files/test-sandbox-xss/ver-%3Cscript%3Ealert(1)%3C/index.html'),
      { params: { gameId: 'test-sandbox-xss', versionId: '<script>alert(1)</script>', file: ['index.html'] } }
    );
    expect(xssRes.status).toBe(400);

    const escapedVerRes = await sandboxGet(
      new NextRequest('http://localhost:3000/api/sandbox/files/test-sandbox-ok/ver_1_0_0/index.html'),
      { params: { gameId: 'test-sandbox-ok', versionId: 'ver_1_0_0', file: ['index.html'] } }
    );
    expect(escapedVerRes.status).toBe(200);

    // Unpublished build requires owner, admin, or valid playTestToken
    const suffix = Date.now();
    const dev = gvDb.createUser({
      id: `usr-p2-sbox-${suffix}`,
      name: 'Sbox Dev',
      email: `sbox_${suffix}@example.com`,
      passwordHash: 'hash',
      role: 'DEVELOPER',
      emailVerified: true,
    });
    const game = gvDb.createGame({
      id: `game-sbox-${suffix}`,
      developerId: dev.id,
      developerName: dev.name,
      title: 'Private QA Build',
      slug: `private-qa-${suffix}`,
      status: 'QA_TESTING',
    });
    const ver = gvDb.createVersion({
      id: `ver-sbox-${suffix}`,
      gameId: game.id,
      versionNumber: '0.1.0',
      changelog: 'Draft',
      entryFile: 'index.html',
      archiveChecksum: 'chk',
      archiveSizeBytes: 10,
      status: 'QA_TESTING',
    });
    const sub = gvDb.createSubmission({
      gameId: game.id,
      gameTitle: game.title,
      versionId: ver.id,
      developerId: dev.id,
      developerName: dev.name,
    });

    const anonSbox = await sandboxGet(
      new NextRequest(`http://localhost:3000/api/sandbox/files/${game.id}/${ver.id}/index.html`),
      { params: { gameId: game.id, versionId: ver.id, file: ['index.html'] } }
    );
    expect(anonSbox.status).toBe(403);

    const playTestReq = new NextRequest(`http://localhost:3000/api/sandbox/files/${game.id}/${ver.id}/index.html`);
    playTestReq.cookies.set('gameverse_playtest', sub.playTestToken!);
    const playTestSbox = await sandboxGet(playTestReq, {
      params: { gameId: game.id, versionId: ver.id, file: ['index.html'] },
    });
    expect(playTestSbox.status).toBe(200);

    // Quarantined build blocks everyone except ADMIN
    gvDb.updateGame(game.id, { status: 'QUARANTINED' });
    const qBlocked = await sandboxGet(playTestReq, {
      params: { gameId: game.id, versionId: ver.id, file: ['index.html'] },
    });
    expect(qBlocked.status).toBe(403);
  });

  it('6. prevents CSV formula injection, enforces beta-access auth, and validates settings & support categories', async () => {
    const suffix = Date.now();
    const dev = gvDb.createUser({
      id: `usr-p2-misc-${suffix}`,
      name: 'Misc Studio',
      email: `misc_${suffix}@example.com`,
      passwordHash: 'hash',
      role: 'DEVELOPER',
      emailVerified: true,
    });
    const devTok = generateToken({ userId: dev.id, email: dev.email, role: 'DEVELOPER', portal: 'DEVELOPER', name: dev.name });

    gvDb.createGame({
      id: `game-csv-${suffix}`,
      developerId: dev.id,
      developerName: dev.name,
      title: '=HYPERLINK("http://evil.example","Click")',
      slug: `formula-csv-${suffix}`,
      status: 'PUBLISHED',
    });

    const csvRes = await analyticsExportGet(
      new NextRequest('http://localhost:3000/api/developer/analytics/export?format=csv', {
        headers: { Authorization: `Bearer ${devTok}` },
      })
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('Cache-Control')).toContain('no-store');
    const csvText = await csvRes.text();
    expect(csvText).toContain(`"'=HYPERLINK`);

    const unauthBeta = await betaAccessGet(
      new NextRequest('http://localhost:3000/api/developer/beta-access?token=GV-BETA-TEST')
    );
    expect(unauthBeta.status).toBe(401);

    const badSettings = await devSettingsPut(
      new NextRequest('http://localhost:3000/api/developer/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devTok}` },
        body: JSON.stringify({ payoutMethod: 'CRYPTO_HACK' }),
      })
    );
    expect(badSettings.status).toBe(400);

    const badSupport = await devSupportPost(
      new NextRequest('http://localhost:3000/api/developer/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devTok}` },
        body: JSON.stringify({ subject: 'Test', category: 'INVALID_CAT', message: 'Help me' }),
      })
    );
    expect(badSupport.status).toBe(400);
  });
});
