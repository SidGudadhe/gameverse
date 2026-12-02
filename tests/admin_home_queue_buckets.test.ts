import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import { gvDb } from '../src/lib/database';
import { generateToken, hashPassword } from '../src/lib/auth';
import { GET as getAdminSubmissions } from '../src/app/api/admin/submissions/route';
import { GET as getSubmissionDetail } from '../src/app/api/admin/submissions/[id]/route';
import { POST as reviewSubmission } from '../src/app/api/admin/submissions/[id]/review/route';
import { POST as submitGame } from '../src/app/api/developer/submit/route';
import { GET as getPlayerGame } from '../src/app/api/games/[slug]/route';
import { GET as getDevNotifications } from '../src/app/api/developer/notifications/route';
import { POST as markChangeCompleted } from '../src/app/api/developer/change-requests/[submissionId]/complete/route';
import { PATCH as patchDeveloperGame } from '../src/app/api/developer/games/[id]/route';

describe('Admin Home 4-Bucket Queue (Published Live, Pending Games, Change Request, Rejected Builds)', () => {
  let adminHeader: string;
  let devHeader: string;
  let devId: string;
  const createdUserIds = new Set<string>();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  beforeEach(async () => {
    const passHash = await hashPassword('Password123!');
    const admId = `usr-adm-q-${suffix}-${Math.random().toString(36).slice(2, 5)}`;
    createdUserIds.add(admId);
    const adminUser = gvDb.createUser({
      id: admId,
      name: 'Ops Queue Admin',
      email: `adm-q-${suffix}@gameverse.com`,
      passwordHash: passHash,
      role: 'ADMIN',
      emailVerified: true,
    });
    devId = `usr-dev-q-${suffix}-${Math.random().toString(36).slice(2, 5)}`;
    createdUserIds.add(devId);
    const devUser = gvDb.createUser({
      id: devId,
      name: 'Queue Studio',
      email: `dev-q-${suffix}@studio.dev`,
      passwordHash: passHash,
      role: 'DEVELOPER',
      emailVerified: true,
    });
    gvDb.saveAgreement({
      userId: devId,
      agreementVersion: 'v1.0-2026',
      ipAddress: '127.0.0.1',
      accountStatus: 'ACTIVE',
    });

    adminHeader = `Bearer ${generateToken({
      userId: adminUser.id,
      email: adminUser.email,
      role: 'ADMIN',
      name: adminUser.name,
    })}`;
    devHeader = `Bearer ${generateToken({
      userId: devUser.id,
      email: devUser.email,
      role: 'DEVELOPER',
      name: devUser.name,
    })}`;
  });

  it('1. Admin Home UI renders 4 buckets without row-level Request Change button, and Review & QA Operations Decision holds Request Change + Pause Publish + Reject + Submit', () => {
    const adminHomePath = path.join(process.cwd(), 'src/app/admin/page.tsx');
    const reviewPagePath = path.join(process.cwd(), 'src/app/admin/review/[id]/page.tsx');
    const devHomePath = path.join(process.cwd(), 'src/app/developer/page.tsx');
    const content = fs.readFileSync(adminHomePath, 'utf8');
    const reviewContent = fs.readFileSync(reviewPagePath, 'utf8');
    const devHomeContent = fs.readFileSync(devHomePath, 'utf8');

    expect(content).not.toContain('All Games');
    expect(content).not.toContain('All Builds');
    expect(content).toContain("useState<QueueFilter>('PUBLISHED')");
    expect(content).toContain('Growth (Low');
    expect(content).toContain('Player Reviews (Bad First)');
    expect(content).toContain('View Reviews');
    expect(content).toContain('Published Live');
    expect(content).toContain('Pending Games');
    expect(content).toContain('Change Request');
    expect(content).toContain('Change Complete');
    expect(content).toContain("setChangeSubFilter('OPEN')");
    expect(content).toContain("setChangeSubFilter('COMPLETED')");
    expect(content).toContain('Rejected Builds');
    expect(content).toContain('Submissions Review Queue');
    expect(content).toContain("handleCardSelect(tab.id)");
    expect(content).toContain("handleCardSelect('PUBLISHED')");
    expect(content).toContain("handleCardSelect('PENDING')");
    expect(content).toContain("handleCardSelect('CHANGES_REQUESTED')");
    expect(content).toContain("handleCardSelect('REJECTED')");
    expect(content).not.toContain('<span>Request Change</span>');
    expect(content).not.toContain('handleQuickApprove');
    expect(content).toContain('Published Date');
    expect(content).toContain('Published:');
    expect(content).toContain('Review &amp; QA');

    expect(devHomeContent).toContain('Change has been completed');

    expect(reviewContent).toContain('Operations Decision');
    expect(reviewContent).toContain('Verify &amp; Complete Change');
    expect(reviewContent).toContain('Reviews (');
    expect(reviewContent).toContain("decisionPanelMode === 'REQUEST_CHANGES' || decisionPanelMode === 'REJECT'");
    expect(reviewContent).toContain('Request Change');
    expect(reviewContent).toContain('Change *');
    expect(reviewContent).toContain('Reason');
    expect(reviewContent).not.toContain('Kya change karna hai');
    expect(reviewContent).not.toContain('Kyu badalna hai');
    expect(reviewContent).toContain('Pause Publish');
    expect(reviewContent).toContain('Unpause');
    expect(reviewContent).toContain('Reject');
    expect(reviewContent).toContain('Submit');
    expect(reviewContent).toContain('showApprovePublish');
    expect(reviewContent).toContain('Published Date');
  });

  it('2. Keeps unfiltered metrics stable across filters and lists every PUBLISHED game with publish date (including sub-game-* fallback)', async () => {
    const allPublishedCount = gvDb.getGames({ status: 'PUBLISHED' }).length;
    expect(allPublishedCount).toBeGreaterThan(0);

    const resPublished = await getAdminSubmissions(
      new NextRequest('http://localhost:3000/api/admin/submissions?status=PUBLISHED', {
        headers: { authorization: adminHeader },
      })
    );
    expect(resPublished.status).toBe(200);
    const dataPub = await resPublished.json();

    expect(dataPub.metrics.publishedLive).toBe(allPublishedCount);
    expect(dataPub.submissions.length).toBe(allPublishedCount);
    expect(dataPub.submissions.every((s: any) => s.game?.status === 'PUBLISHED')).toBe(true);
    expect(dataPub.submissions.every((s: any) => Boolean(s.publishedAt))).toBe(true);

    // Ensure a seeded live game without prior submission resolves via GET /api/admin/submissions/[id]
    const seededLiveEntry = dataPub.submissions.find((s: any) => String(s.id).startsWith('sub-game-'));
    if (seededLiveEntry) {
      const detailRes = await getSubmissionDetail(
        new NextRequest(`http://localhost:3000/api/admin/submissions/${seededLiveEntry.id}`, {
          headers: { authorization: adminHeader },
        }),
        { params: { id: seededLiveEntry.id } }
      );
      expect(detailRes.status).toBe(200);
      const detailData = await detailRes.json();
      expect(detailData.game.id).toBe(seededLiveEntry.gameId);
    }

    // Metrics must NOT drop to zero when filtering by REJECTED or PENDING
    const resPending = await getAdminSubmissions(
      new NextRequest('http://localhost:3000/api/admin/submissions?status=PENDING', {
        headers: { authorization: adminHeader },
      })
    );
    const dataPend = await resPending.json();
    expect(dataPend.metrics.publishedLive).toBe(allPublishedCount);
  });

  it('3. Handles Pending -> Change Request (both Published & Unpublished) -> Developer Resubmit -> Approve/Reject', async () => {
    const zip = new AdmZip();
    zip.addFile('index.html', Buffer.from('<!DOCTYPE html><html><title>Test Queue Game</title></html>'));
    const fileBase64 = zip.toBuffer().toString('base64');

    // A. Developer uploads Unpublished Game #1 -> enters Pending Games
    const slugUnpub = `unpub-queue-${suffix}`;
    const sub1Res = await submitGame(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({
          title: 'Unpublished Queue Runner',
          slug: slugUnpub,
          versionNumber: '1.0.0',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          fileBase64,
        }),
      })
    );
    expect(sub1Res.status).toBe(201);
    const sub1Data = await sub1Res.json();
    const unpubSubId = sub1Data.submission.id;
    const unpubGameId = sub1Data.game.id;

    // B. Developer uploads Game #2 & Admin Approves it -> becomes Published Live
    const slugLive = `live-queue-${suffix}`;
    const sub2Res = await submitGame(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({
          title: 'Live Queue Fighter',
          slug: slugLive,
          versionNumber: '1.0.0',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          fileBase64,
        }),
      })
    );
    expect(sub2Res.status).toBe(201);
    const sub2Data = await sub2Res.json();
    const liveSubId = sub2Data.submission.id;

    const appRes = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${liveSubId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({ decision: 'APPROVE', notes: 'Published live' }),
      }),
      { params: { id: liveSubId } }
    );
    expect(appRes.status).toBe(200);

    // C. Admin requests changes on BOTH:
    //    1) Unpublished game #1 (stays unpublished)
    //    2) Published Live game #2 (stays PUBLISHED on player website while entering Change Request!)
    const crUnpubRes = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${unpubSubId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({ decision: 'REQUEST_CHANGES', notes: 'Unpublished game needs pause audio fix' }),
      }),
      { params: { id: unpubSubId } }
    );
    expect(crUnpubRes.status).toBe(200);
    expect((await crUnpubRes.json()).game.status).toBe('CHANGES_REQUESTED');

    const crLiveRes = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${liveSubId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({ decision: 'REQUEST_CHANGES', notes: 'Live game needs HD 16:9 banner update' }),
      }),
      { params: { id: liveSubId } }
    );
    expect(crLiveRes.status).toBe(200);
    expect((await crLiveRes.json()).game.status).toBe('PUBLISHED');

    // Verify player site still serves Game #2 live
    const playerLiveRes = await getPlayerGame(
      new NextRequest(`http://localhost:3000/api/games/${slugLive}`),
      { params: { slug: slugLive } }
    );
    expect(playerLiveRes.status).toBe(200);

    // Verify Admin Change Request filter returns BOTH unpublished & published change requests
    const crQueueRes = await getAdminSubmissions(
      new NextRequest('http://localhost:3000/api/admin/submissions?status=CHANGES_REQUESTED', {
        headers: { authorization: adminHeader },
      })
    );
    const crQueueData = await crQueueRes.json();
    expect(crQueueData.submissions.some((s: any) => s.id === unpubSubId && s.game?.status === 'CHANGES_REQUESTED')).toBe(true);
    expect(crQueueData.submissions.some((s: any) => s.id === liveSubId && s.game?.status === 'PUBLISHED')).toBe(true);

    // Verify Developer Notifications show both change requests cleanly
    const devNotifRes = await getDevNotifications(
      new NextRequest('http://localhost:3000/api/developer/notifications', {
        headers: { authorization: devHeader },
      })
    );
    const devNotifData = await devNotifRes.json();
    expect(devNotifData.changeRequests.some((c: any) => c.gameId === unpubGameId && c.type === 'CHANGE_REQUESTED')).toBe(true);

    // D. Developer resubmits Unpublished Game #1 -> resolves Change Request & enters Pending Games
    const resubmitRes = await submitGame(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({
          editingGameId: unpubGameId,
          title: 'Unpublished Queue Runner v2',
          slug: slugUnpub,
          versionNumber: '1.0.1',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          requestRef: unpubSubId,
          fileBase64,
        }),
      })
    );
    expect(resubmitRes.status).toBe(201);
    const resubmitData = await resubmitRes.json();
    const newPendingSubId = resubmitData.submission.id;

    // Old change request is no longer active in Change Request bucket; new revision is in Pending Games
    const crAfterRes = await getAdminSubmissions(
      new NextRequest('http://localhost:3000/api/admin/submissions?status=CHANGES_REQUESTED', {
        headers: { authorization: adminHeader },
      })
    );
    const crAfterData = await crAfterRes.json();
    expect(crAfterData.submissions.some((s: any) => s.id === unpubSubId)).toBe(false);

    const pendAfterRes = await getAdminSubmissions(
      new NextRequest('http://localhost:3000/api/admin/submissions?status=PENDING', {
        headers: { authorization: adminHeader },
      })
    );
    const pendAfterData = await pendAfterRes.json();
    expect(pendAfterData.submissions.some((s: any) => s.id === newPendingSubId)).toBe(true);

    // E. Admin rejects Game #3 -> enters Rejected Builds cleanly
    const sub3Res = await submitGame(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({
          title: 'Broken Physics Build',
          slug: `rejected-queue-${suffix}`,
          versionNumber: '1.0.0',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          fileBase64,
        }),
      })
    );
    const rejSubId = (await sub3Res.json()).submission.id;
    const rejRes = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${rejSubId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({ decision: 'REJECT', rejectionReason: 'Canvas fails to boot on resize' }),
      }),
      { params: { id: rejSubId } }
    );
    expect(rejRes.status).toBe(200);

    const rejQueueRes = await getAdminSubmissions(
      new NextRequest('http://localhost:3000/api/admin/submissions?status=REJECTED', {
        headers: { authorization: adminHeader },
      })
    );
    const rejQueueData = await rejQueueRes.json();
    expect(
      rejQueueData.submissions.some(
        (s: any) => s.id === rejSubId && s.rejectionReason === 'Canvas fails to boot on resize'
      )
    ).toBe(true);

    // Cleanup disk files and synthetic DB rows created by this test suite
    for (const dirId of [unpubGameId, sub2Data.game.id, `game-rejected-queue-${suffix}`]) {
      const p = path.join(process.cwd(), '.data', 'games', dirId);
      if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
    }
  });

  it('4. Operations Decision Request Change supports (a) Submit without Pause/Reject, (b) Pause Publish removing from Player site, and (c) Direct Reject', async () => {
    const zip = new AdmZip();
    zip.addFile('index.html', Buffer.from('<!DOCTYPE html><html><title>Ops Decision Test</title></html>'));
    const fileBase64 = zip.toBuffer().toString('base64');

    const slug = `ops-decision-${suffix}`;
    const subRes = await submitGame(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({
          title: 'Ops Decision Arena',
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
    const subId = subData.submission.id;
    const gameId = subData.game.id;

    // Publish initially
    const appRes = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${subId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({ decision: 'APPROVE' }),
      }),
      { params: { id: subId } }
    );
    expect(appRes.status).toBe(200);

    // (a) Submit Change + Reason WITHOUT Pause Publish or Reject -> Game stays PUBLISHED on Player site
    const modeARes = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${subId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({
          decision: 'REQUEST_CHANGES',
          changeDetails: 'Improve touch jump button contrast',
          changeReason: 'Low visibility on mobile dark backgrounds',
          pausePublish: false,
        }),
      }),
      { params: { id: subId } }
    );
    expect(modeARes.status).toBe(200);
    const modeAData = await modeARes.json();
    expect(modeAData.game.status).toBe('PUBLISHED');
    expect(modeAData.submission.status).toBe('CHANGES_REQUESTED');
    expect(modeAData.submission.changeRequested).toBe('Improve touch jump button contrast');
    expect(modeAData.submission.changeReason).toBe('Low visibility on mobile dark backgrounds');
    expect(
      (await getPlayerGame(new NextRequest(`http://localhost:3000/api/games/${slug}`), { params: { slug } })).status
    ).toBe(200);

    // (b) Submit WITH Pause Publish -> Game paused/unpublished from Player website (404) & moves to Change Request
    const modeBRes = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${subId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({
          decision: 'REQUEST_CHANGES',
          changeDetails: 'Fix crash when clicking pause button',
          changeReason: 'Freezes player browser tab cleanly',
          pausePublish: true,
        }),
      }),
      { params: { id: subId } }
    );
    expect(modeBRes.status).toBe(200);
    const modeBData = await modeBRes.json();
    expect(modeBData.game.status).toBe('UNPUBLISHED');
    expect(modeBData.submission.status).toBe('CHANGES_REQUESTED');
    expect(modeBData.submission.isPublishPaused).toBe(true);
    expect(
      (await getPlayerGame(new NextRequest(`http://localhost:3000/api/games/${slug}`), { params: { slug } })).status
    ).toBe(404);

    // Developer fixes & Admin re-approves -> returns live to Player website (200)
    const resubmitRes = await submitGame(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({
          editingGameId: gameId,
          title: 'Ops Decision Arena Fixed',
          slug,
          versionNumber: '1.0.1',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          fileBase64,
        }),
      })
    );
    const newSubId = (await resubmitRes.json()).submission.id;
    await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${newSubId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({ decision: 'APPROVE' }),
      }),
      { params: { id: newSubId } }
    );
    expect(
      (await getPlayerGame(new NextRequest(`http://localhost:3000/api/games/${slug}`), { params: { slug } })).status
    ).toBe(200);

    // (c) Submit WITH Direct Reject -> directly rejects game & removes from Player website
    const modeCRes = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${newSubId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({
          decision: 'REJECT',
          changeDetails: 'Remove unauthorized external ad iframe',
          changeReason: 'Violates CSP & platform safety policy',
          directRejectGame: true,
        }),
      }),
      { params: { id: newSubId } }
    );
    expect(modeCRes.status).toBe(200);
    const modeCData = await modeCRes.json();
    expect(modeCData.game.status).toBe('REJECTED');
    expect(modeCData.submission.status).toBe('REJECTED');
    expect(
      (await getPlayerGame(new NextRequest(`http://localhost:3000/api/games/${slug}`), { params: { slug } })).status
    ).toBe(404);

    // Rejected game cannot be approved or unpaused directly without developer re-uploading a fresh build
    const blockedApprove = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${newSubId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({ decision: 'APPROVE' }),
      }),
      { params: { id: newSubId } }
    );
    expect(blockedApprove.status).toBe(400);

    // Developer attempting metadata-only resubmit without a new ZIP archive must be rejected (400)
    const noZipResubmit = await submitGame(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({
          editingGameId: gameId,
          title: 'Ops Decision Arena No Zip',
          slug,
          versionNumber: '1.0.2',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
        }),
      })
    );
    expect(noZipResubmit.status).toBe(400);

    // Developer uploads a fresh ZIP build -> returns to SUBMITTED & Pending Games cleanly
    const freshZipRes = await submitGame(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({
          editingGameId: gameId,
          title: 'Ops Decision Arena Rebuilt',
          slug,
          versionNumber: '1.0.2',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          fileBase64,
        }),
      })
    );
    expect(freshZipRes.status).toBe(201);
    const freshZipData = await freshZipRes.json();
    expect(freshZipData.game.status).toBe('SUBMITTED');
    expect(freshZipData.submission.status).toBe('SUBMITTED');

    // Admin Pause -> Admin UNPAUSE direct control (without developer re-upload)
    const approveRebuilt = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${freshZipData.submission.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({ decision: 'APPROVE' }),
      }),
      { params: { id: freshZipData.submission.id } }
    );
    expect(approveRebuilt.status).toBe(200);

    const pauseOnlyRes = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${freshZipData.submission.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({
          decision: 'REQUEST_CHANGES',
          changeDetails: 'Temporarily paused for QA verification',
          pausePublish: true,
        }),
      }),
      { params: { id: freshZipData.submission.id } }
    );
    expect(pauseOnlyRes.status).toBe(200);
    expect(
      (await getPlayerGame(new NextRequest(`http://localhost:3000/api/games/${slug}`), { params: { slug } })).status
    ).toBe(404);

    // Admin exercises explicit UNPAUSE decision -> returns game live on Player website
    const unpauseRes = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${freshZipData.submission.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({ decision: 'UNPAUSE' }),
      }),
      { params: { id: freshZipData.submission.id } }
    );
    expect(unpauseRes.status).toBe(200);
    const unpauseData = await unpauseRes.json();
    expect(unpauseData.game.status).toBe('PUBLISHED');
    expect(unpauseData.submission.isPublishPaused).toBe(false);
    expect(
      (await getPlayerGame(new NextRequest(`http://localhost:3000/api/games/${slug}`), { params: { slug } })).status
    ).toBe(200);

    const p = path.join(process.cwd(), '.data', 'games', gameId);
    if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
  });

  it('5. Published Live prioritizes Bad Reviews first on top, then sorts low growth before high growth cleanly', async () => {
    const zip = new AdmZip();
    zip.addFile('index.html', Buffer.from('<!doctype html><html><body><h1>Published Priority Test</h1></body></html>'));
    const fileBase64 = zip.toBuffer().toString('base64');

    const createPublishedGameWithPlays = async (slug: string, title: string, plays: number) => {
      const subRes = await submitGame(
        new NextRequest('http://localhost:3000/api/developer/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', authorization: devHeader },
          body: JSON.stringify({
            title,
            slug,
            shortDescription: 'Growth sort & reviews test build.',
            description: 'Testing Published Live bad-review priority and low->high growth sorting.',
            category: 'Action',
            versionNumber: '1.0.0',
            rightsConfirmed: true,
            prohibitedContentConfirmed: true,
            fileBase64,
          }),
        })
      );
      expect(subRes.status).toBe(201);
      const subData = await subRes.json();

      const appRes = await reviewSubmission(
        new NextRequest(`http://localhost:3000/api/admin/submissions/${subData.submission.id}/review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', authorization: adminHeader },
          body: JSON.stringify({ decision: 'APPROVE', notes: 'Live on Player catalog' }),
        }),
        { params: { id: subData.submission.id } }
      );
      expect(appRes.status).toBe(200);

      // Update real play counter in DB so growth tiers differ clearly
      const dbAny = gvDb as any;
      const gRecord = dbAny.state.games.find((g: any) => g.id === subData.game.id);
      if (gRecord) {
        gRecord.totalPlays = plays;
        dbAny.persistState();
      }

      return { gameId: subData.game.id as string, subId: subData.submission.id as string };
    };

    const badSlug = `bad-rev-${suffix}`;
    const lowSlug = `low-growth-${suffix}`;
    const highSlug = `high-growth-${suffix}`;
    const pendingSlug = `pending-excluded-${suffix}`;

    const badGame = await createPublishedGameWithPlays(badSlug, 'Mid Growth Bad Review Game', 4000);
    const lowGame = await createPublishedGameWithPlays(lowSlug, 'Low Growth Clean Game', 5);
    const highGame = await createPublishedGameWithPlays(highSlug, 'High Growth Popular Game', 25000);

    // Create an unpublished pending game that MUST NOT appear in Published Live
    const pendRes = await submitGame(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({
          title: 'Unpublished Pending Exclude Test',
          slug: pendingSlug,
          shortDescription: 'Should stay in Pending Games only.',
          description: 'Pending build exclusion test.',
          category: 'Puzzle',
          versionNumber: '1.0.0',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          fileBase64,
        }),
      })
    );
    expect(pendRes.status).toBe(201);
    const pendData = await pendRes.json();

    // Add a real 1-star BAD review on badGame (even though it has 4,000 plays vs 5 plays on lowGame)
    const badReviewerId = `usr-bad-rev-${suffix}`;
    createdUserIds.add(badReviewerId);
    gvDb.createReview({
      gameId: badGame.gameId,
      userId: badReviewerId,
      username: 'unhappy_player',
      displayName: 'Unhappy Gamer',
      rating: 1,
      comment: 'Controls froze on level 2 and sound glitched.',
      isVerifiedPlayer: true,
    });

    // Add a positive 4-star review on lowGame
    const reviewerId = `usr-rev-${suffix}`;
    createdUserIds.add(reviewerId);
    gvDb.createReview({
      gameId: lowGame.gameId,
      userId: reviewerId,
      username: 'tester_qa',
      displayName: 'QA Tester Player',
      rating: 4,
      comment: 'Fun core loop, needs better tutorial hints on level 1.',
      isVerifiedPlayer: true,
    });

    const pubQueueRes = await getAdminSubmissions(
      new NextRequest('http://localhost:3000/api/admin/submissions?status=PUBLISHED', {
        headers: { authorization: adminHeader },
      })
    );
    expect(pubQueueRes.status).toBe(200);
    const pubData = await pubQueueRes.json();

    expect(pubData.submissions.every((s: any) => s.game?.status === 'PUBLISHED')).toBe(true);
    expect(pubData.submissions.some((s: any) => s.id === pendData.submission.id)).toBe(false);

    // Bad-review game must sit BEFORE clean low-growth & high-growth games!
    const badIdx = pubData.submissions.findIndex((s: any) => s.id === badGame.subId);
    const lowIdx = pubData.submissions.findIndex((s: any) => s.id === lowGame.subId);
    const highIdx = pubData.submissions.findIndex((s: any) => s.id === highGame.subId);
    expect(badIdx).toBeGreaterThanOrEqual(0);
    expect(lowIdx).toBeGreaterThan(badIdx);
    expect(highIdx).toBeGreaterThan(lowIdx);

    expect(pubData.submissions[badIdx].growth.hasBadReviews).toBe(true);
    expect(pubData.submissions[badIdx].growth.badReviewsCount).toBe(1);
    expect(pubData.submissions[lowIdx].growth.hasBadReviews).toBe(false);

    // Clean low-growth subset must still be sorted ascending by growthScore
    const nonBadItems = pubData.submissions.filter((s: any) => !s.growth.hasBadReviews);
    for (let i = 1; i < nonBadItems.length; i++) {
      expect(nonBadItems[i].growth.growthScore).toBeGreaterThanOrEqual(
        nonBadItems[i - 1].growth.growthScore
      );
    }

    const detailRes = await getSubmissionDetail(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${lowGame.subId}`, {
        headers: { authorization: adminHeader },
      }),
      { params: { id: lowGame.subId } }
    );
    expect(detailRes.status).toBe(200);
    const detailData = await detailRes.json();
    expect(detailData.growth.totalPlays).toBe(5);
    expect(detailData.playerReviews.length).toBe(1);
    expect(detailData.playerReviews[0].displayName).toBe('QA Tester Player');

    for (const gid of [badGame.gameId, lowGame.gameId, highGame.gameId, pendData.game.id]) {
      const gp = path.join(process.cwd(), '.data', 'games', gid);
      if (fs.existsSync(gp)) fs.rmSync(gp, { recursive: true, force: true });
    }
  });

  it('6. Change Request 2-stage flow: Admin Request Change -> Developer manual update + "Change has been completed" -> Admin Change Complete -> Admin resolves', async () => {
    const zip = new AdmZip();
    zip.addFile('index.html', Buffer.from('<!doctype html><html><body><h1>Change Complete Flow</h1></body></html>'));
    const fileBase64 = zip.toBuffer().toString('base64');
    const slug = `cr-complete-flow-${suffix}`;

    const subRes = await submitGame(
      new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({
          title: 'Change Complete Studio Title',
          slug,
          shortDescription: 'Initial short description.',
          description: 'Initial full description.',
          category: 'Arcade',
          versionNumber: '1.0.0',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          fileBase64,
        }),
      })
    );
    expect(subRes.status).toBe(201);
    const { game, submission } = await subRes.json();

    // Publish first so we test a live game Change Request -> Change Complete -> Verify & Complete Change
    const appRes = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${submission.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({ decision: 'APPROVE' }),
      }),
      { params: { id: submission.id } }
    );
    expect(appRes.status).toBe(200);

    // 1. Admin issues Request Change
    const crRes = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${submission.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({
          decision: 'REQUEST_CHANGES',
          changeDetails: 'Update controls description for mobile touch players.',
          changeReason: 'Mobile users reported missing swipe hint.',
        }),
      }),
      { params: { id: submission.id } }
    );
    expect(crRes.status).toBe(200);

    // Verify Admin Option 1 (Change Request OPEN) contains it, Option 2 (Change Complete COMPLETED) does NOT
    const openBeforeRes = await getAdminSubmissions(
      new NextRequest('http://localhost:3000/api/admin/submissions?status=CHANGES_REQUESTED&changeStage=OPEN', {
        headers: { authorization: adminHeader },
      })
    );
    const openBeforeData = await openBeforeRes.json();
    expect(openBeforeData.submissions.some((s: any) => s.id === submission.id)).toBe(true);

    const completedBeforeRes = await getAdminSubmissions(
      new NextRequest('http://localhost:3000/api/admin/submissions?status=CHANGES_REQUESTED&changeStage=COMPLETED', {
        headers: { authorization: adminHeader },
      })
    );
    const completedBeforeData = await completedBeforeRes.json();
    expect(completedBeforeData.submissions.some((s: any) => s.id === submission.id)).toBe(false);

    // 2. Developer sees it in Developer Home Change / Update Request with submissionId
    const devNotif1 = await getDevNotifications(
      new NextRequest('http://localhost:3000/api/developer/notifications', {
        headers: { authorization: devHeader },
      })
    );
    const devNotif1Data = await devNotif1.json();
    const crMsg = devNotif1Data.changeRequests.find((c: any) => c.gameId === game.id);
    expect(crMsg).toBeDefined();
    expect(crMsg.type).toBe('CHANGE_REQUESTED');
    expect(crMsg.submissionId).toBe(submission.id);

    // Developer updates game manually and clicks "Change has been completed"
    const patchRes = await patchDeveloperGame(
      new NextRequest(`http://localhost:3000/api/developer/games/${game.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({ controlsGuide: 'Swipe or Arrow Keys' }),
      }),
      { params: { id: game.id } }
    );
    expect(patchRes.status).toBe(200);

    const completeRes = await markChangeCompleted(
      new NextRequest(`http://localhost:3000/api/developer/change-requests/${submission.id}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: devHeader },
        body: JSON.stringify({}),
      }),
      { params: { submissionId: submission.id } }
    );
    expect(completeRes.status).toBe(200);
    const completeData = await completeRes.json();
    expect(completeData.submission.developerChangeCompletedAt).toBeTruthy();

    // 3. Developer Home now displays CHANGE_COMPLETED
    const devNotif2 = await getDevNotifications(
      new NextRequest('http://localhost:3000/api/developer/notifications', {
        headers: { authorization: devHeader },
      })
    );
    const devNotif2Data = await devNotif2.json();
    const completedMsg = devNotif2Data.changeRequests.find((c: any) => c.gameId === game.id);
    expect(completedMsg?.type).toBe('CHANGE_COMPLETED');
    expect(completedMsg?.changeCompleted).toBe(true);

    // 4. Admin Option 1 (OPEN) no longer lists it; Admin Option 2 (COMPLETED -> Change Complete) now lists it!
    const openAfterRes = await getAdminSubmissions(
      new NextRequest('http://localhost:3000/api/admin/submissions?status=CHANGES_REQUESTED&changeStage=OPEN', {
        headers: { authorization: adminHeader },
      })
    );
    const openAfterData = await openAfterRes.json();
    expect(openAfterData.submissions.some((s: any) => s.id === submission.id)).toBe(false);

    const completedAfterRes = await getAdminSubmissions(
      new NextRequest('http://localhost:3000/api/admin/submissions?status=CHANGES_REQUESTED&changeStage=COMPLETED', {
        headers: { authorization: adminHeader },
      })
    );
    const completedAfterData = await completedAfterRes.json();
    expect(completedAfterData.submissions.some((s: any) => s.id === submission.id)).toBe(true);
    expect(completedAfterData.metrics.changesCompleted).toBeGreaterThanOrEqual(1);

    // 5. Admin verifies and completes the change request -> removes from both Change Request sub-queues
    const resolveRes = await reviewSubmission(
      new NextRequest(`http://localhost:3000/api/admin/submissions/${submission.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: adminHeader },
        body: JSON.stringify({ decision: 'APPROVE' }),
      }),
      { params: { id: submission.id } }
    );
    expect(resolveRes.status).toBe(200);

    const completedFinalRes = await getAdminSubmissions(
      new NextRequest('http://localhost:3000/api/admin/submissions?status=CHANGES_REQUESTED&changeStage=COMPLETED', {
        headers: { authorization: adminHeader },
      })
    );
    const completedFinalData = await completedFinalRes.json();
    expect(completedFinalData.submissions.some((s: any) => s.id === submission.id)).toBe(false);

    const gp = path.join(process.cwd(), '.data', 'games', game.id);
    if (fs.existsSync(gp)) fs.rmSync(gp, { recursive: true, force: true });
  });

  afterAll(() => {
    const dbAny = gvDb as any;
    const removedGameIds = new Set(
      dbAny.state.games
        .filter((g: any) => String(g.slug || '').includes(suffix))
        .map((g: any) => g.id)
    );
    dbAny.state.games = dbAny.state.games.filter((g: any) => !removedGameIds.has(g.id));
    dbAny.state.versions = dbAny.state.versions.filter((v: any) => !removedGameIds.has(v.gameId));
    dbAny.state.submissions = dbAny.state.submissions.filter((s: any) => !removedGameIds.has(s.gameId));
    dbAny.state.reviews = (dbAny.state.reviews || []).filter((r: any) => !removedGameIds.has(r.gameId));
    dbAny.state.sessions = (dbAny.state.sessions || []).filter((s: any) => !removedGameIds.has(s.gameId));
    dbAny.state.favorites = (dbAny.state.favorites || []).filter((f: any) => !removedGameIds.has(f.gameId));
    dbAny.state.users = dbAny.state.users.filter((u: any) => !createdUserIds.has(u.id));
    dbAny.state.agreements = dbAny.state.agreements.filter((a: any) => !createdUserIds.has(a.userId));
    dbAny.persistState();
  });
});
