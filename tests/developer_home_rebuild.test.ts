import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';
import { gvDb } from '../src/lib/database';
import { generateToken, verifyToken, hashPassword } from '../src/lib/auth';
import { calculateAdRevenue, isInGameAdFormat } from '../src/lib/ads';
import { POST as submitGame } from '../src/app/api/developer/submit/route';
import { POST as onboardDeveloper } from '../src/app/api/developer/onboard/route';
import { GET as getAuthMe } from '../src/app/api/auth/me/route';
import { GET as getNotifications } from '../src/app/api/developer/notifications/route';
import { GET as getDeveloperGames } from '../src/app/api/developer/games/route';
import { GET as getDeveloperAnalytics } from '../src/app/api/developer/analytics/route';
import { PATCH as patchGameSettings } from '../src/app/api/developer/games/[id]/route';

describe('Developer Homepage Rebuild, In-Game Ad Revenue Split & Studio Streams', () => {
  const devPagePath = path.join(process.cwd(), 'src/app/developer/page.tsx');
  const payoutsPagePath = path.join(process.cwd(), 'src/app/developer/payouts/page.tsx');
  const gamesPagePath = path.join(process.cwd(), 'src/app/developer/games/page.tsx');
  const submitPagePath = path.join(process.cwd(), 'src/app/developer/submit/page.tsx');
  const notifRoutePath = path.join(process.cwd(), 'src/app/api/developer/notifications/route.ts');

  const devContent = fs.readFileSync(devPagePath, 'utf8');
  const payoutsContent = fs.readFileSync(payoutsPagePath, 'utf8');
  const gamesContent = fs.readFileSync(gamesPagePath, 'utf8');
  const submitContent = fs.readFileSync(submitPagePath, 'utf8');
  const notifContent = fs.readFileSync(notifRoutePath, 'utf8');

  it('1. renders 3 compact top KPI metric boxes without earning prose on Home', () => {
    expect(devContent).toContain('Total Published Games');
    expect(devContent).toContain('( Live on GameVerse )');

    expect(devContent).toContain('Total Games Playtime');
    expect(devContent).toContain('Across');
    expect(devContent).toContain('verified player sessions');

    expect(devContent).toContain('Studio Catalog Builds');
    expect(devContent).toContain('( Live + Review Pipeline )');
    expect(devContent).not.toContain('Total Revenue');
    expect(devContent).not.toContain('50% Organic');
    expect(devContent).not.toContain('70% Referral');
  });

  it('2. grants developer revenue share strictly on in-game ad formats and keeps earnings copy on Payouts Ledger only', () => {
    // Eligible In-Game Ads
    expect(isInGameAdFormat('PREROLL')).toBe(true);
    expect(isInGameAdFormat('INTERSTITIAL')).toBe(true);
    expect(isInGameAdFormat('REWARDED')).toBe(true);
    expect(isInGameAdFormat('BONUS_REWARD')).toBe(true);
    expect(isInGameAdFormat('BANNER')).toBe(true);

    // Website Outer Ads (0% creator earnings)
    expect(isInGameAdFormat('NATIVE')).toBe(false);
    expect(isInGameAdFormat('DISPLAY')).toBe(false);
    expect(isInGameAdFormat('SPONSORED_LISTING')).toBe(false);

    const inGameRev = calculateAdRevenue('REWARDED', true, false);
    expect(inGameRev.creatorShareRate).toBe(0.7);
    expect(inGameRev.creatorShareAmount).toBeGreaterThan(0);

    const displayRev = calculateAdRevenue('DISPLAY', true, false);
    expect(displayRev.creatorShareRate).toBe(0);
    expect(displayRev.creatorShareAmount).toBe(0);

    const nativeRev = calculateAdRevenue('NATIVE', false, false);
    expect(nativeRev.creatorShareRate).toBe(0);
    expect(nativeRev.creatorShareAmount).toBe(0);

    // Payouts UI shows 50% in-game ad profit share & excludes outer banners
    expect(payoutsContent).toContain('In-Game Ads Share Only');
    expect(payoutsContent).toContain('50% profit');
    expect(payoutsContent).toContain('Website outer display banners are excluded.');
    expect(payoutsContent).not.toContain('Player Subscriptions:');
  });

  it('3. renders readable Notice cards & full notice reading modal, Change Request form actions, and Growth Notifications', () => {
    // Readable notice experience + full modal
    expect(devContent).toContain('Official Admin Notice');
    expect(devContent).toContain('Read Full Notice');
    expect(devContent).toContain('Official Admin Notice (Read-Only)');

    // Change / Update Request action opens that specific game form
    expect(devContent).toContain('Change / Update Request');
    expect(devContent).toContain('Admin Review Feedback & Action Required:');
    expect(devContent).toContain('/developer/submit?edit=${cr.gameId}&requestRef=${cr.id}');

    // Growth notifications stream
    expect(devContent).toContain('Growth Notifications');
    expect(notifContent).toContain('PLAYTIME_SPIKE');
    expect(notifContent).toContain('ENGAGEMENT_MILESTONE');
    expect(notifContent).toContain('UPDATE_IMPACT');
    expect(notifContent).not.toContain('REVENUE_SPIKE');
  });

  it('4. provides interactive tab filters for the 3 streams', () => {
    expect(devContent).toContain("setActiveTab('ALL')");
    expect(devContent).toContain("setActiveTab('NOTICES')");
    expect(devContent).toContain("setActiveTab('CHANGE_REQUESTS')");
    expect(devContent).toContain("setActiveTab('GROWTH')");
  });

  it('5. ensures live published games in Your Studio Games & My Games have editable update form actions without earnings text', () => {
    expect(devContent).toContain('Live on Website • Editable anytime');
    expect(devContent).toContain('Change / Update Info');
    expect(devContent).toContain('/developer/submit?edit=${g.id}');

    expect(gamesContent).toContain('Verified Plays');
    expect(gamesContent).toContain('Avg Playtime of a Game');
    expect(gamesContent).toContain('Average Playtime of a Game — Per-Game Engagement Breakdown');
    expect(gamesContent).not.toContain('Total Catalog Revenue');
    expect(gamesContent).not.toContain('Average Revenue of a Game');
    expect(gamesContent).not.toContain('In-Game Ad Revenue');
    expect(gamesContent).toContain('Change / Update Info');
    expect(gamesContent).toContain('/developer/submit?edit=${game.id}');

    expect(submitContent).toContain('Game Update Mode');
    expect(submitContent).toContain('Save Changes & Submit to Admin for Review');
  });

  it('6. ensures complete portal isolation with no direct player links or cookie settings', () => {
    expect(devContent).not.toMatch(/href=\{`\/game\/\$\{/);
    expect(devContent).toContain('/sandbox/');
    expect(devContent).not.toContain('Cookie Settings');
    expect(devContent).not.toContain('Cookie Preferences');
  });

  describe('7. Live Game Info Update & Change Request Resubmission Flow (E2E)', () => {
    let devId: string;
    let authHeader: string;
    const uniqueSuffix = Date.now();

    beforeEach(async () => {
      devId = `usr-dev-e2e-${uniqueSuffix}-${Math.random().toString(36).slice(2, 6)}`;
      const passHash = await hashPassword('Password123!');
      const user = gvDb.createUser({
        id: devId,
        name: 'Summit Studio',
        email: `summit-${uniqueSuffix}@studio.dev`,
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

      const token = generateToken({
        userId: user.id,
        email: user.email,
        role: user.role,
        name: user.name,
      });
      authHeader = `Bearer ${token}`;
    });

    it('keeps a live published game available while routing submitted updates to Admin, and resolves change requests upon resubmission', async () => {
      // 1. Seed a published live game owned by this developer
      const slug = `live-arena-${uniqueSuffix}`;
      const liveGame = gvDb.createGame({
        id: `game-${slug}`,
        developerId: devId,
        developerName: 'Summit Studio',
        categoryId: 'cat-action',
        categoryName: 'Action',
        mainCategory: 'VEG',
        subCategory: 'action',
        slug,
        title: 'Live Arena Clash',
        shortDescription: 'Initial live description.',
        fullDescription: 'Initial live full description.',
        controlsGuide: 'WASD',
        engine: 'HTML5 Canvas',
        orientation: 'LANDSCAPE',
        thumbnailUrl: '/images/test-thumb.jpg',
        bannerUrl: '/images/test-banner.jpg',
        screenshots: [],
        currentVersionId: `ver-${slug}-1_0_0`,
        status: 'PUBLISHED',
        playerMode: 'SINGLEPLAYER',
      });

      // Seed custom HTML5 bundle on disk so updating info preserves real game files
      const liveVersionId = liveGame.currentVersionId || `ver-${slug}-1_0_0`;
      const liveDir = path.join(process.cwd(), '.data', 'games', liveGame.id, liveVersionId);
      fs.mkdirSync(liveDir, { recursive: true });
      const customHtml = '<!DOCTYPE html><html><body><canvas id="real-game"></canvas></body></html>';
      fs.writeFileSync(path.join(liveDir, 'index.html'), customHtml);

      // 2. Quick PATCH update on live published game succeeds (playerMode + gameplayVideoUrl)
      const patchReq = new NextRequest(`http://localhost:3000/api/developer/games/${liveGame.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify({
          title: 'Live Arena Clash Remastered',
          playerMode: 'BOTH',
          gameplayVideoUrl: '/videos/preview-action.mp4',
        }),
      });
      const patchRes = await patchGameSettings(patchReq, { params: { id: liveGame.id } });
      expect(patchRes.status).toBe(200);
      const patchData = await patchRes.json();
      expect(patchData.game.title).toBe('Live Arena Clash Remastered');
      expect(patchData.game.playerMode).toBe('BOTH');
      expect(patchData.game.status).toBe('PUBLISHED');

      // 3. Seed an Admin Change Request submission against another game of the same developer
      const crSlug = `cr-puzzle-${uniqueSuffix}`;
      const crGame = gvDb.createGame({
        id: `game-${crSlug}`,
        developerId: devId,
        developerName: 'Summit Studio',
        categoryId: 'cat-puzzle',
        categoryName: 'Puzzle',
        mainCategory: 'VEG',
        subCategory: 'puzzle',
        slug: crSlug,
        title: 'Quantum Logic Boxes',
        shortDescription: 'Puzzle game awaiting fix.',
        fullDescription: 'Puzzle details.',
        controlsGuide: 'Mouse',
        engine: 'HTML5 Canvas',
        orientation: 'LANDSCAPE',
        thumbnailUrl: '/images/test-thumb.jpg',
        bannerUrl: '/images/test-banner.jpg',
        screenshots: [],
        currentVersionId: `ver-${crSlug}-1_0_0`,
        status: 'CHANGES_REQUESTED',
        playerMode: 'SINGLEPLAYER',
      });
      const crSub = gvDb.createSubmission({
        versionId: crGame.currentVersionId || `ver-${crSlug}-1_0_0`,
        gameId: crGame.id,
        gameTitle: crGame.title,
        developerName: 'Summit Studio',
        manualNotes: 'Please add touch controls guide.',
      });
      gvDb.updateSubmissionStatus(crSub.id, 'CHANGES_REQUESTED', {
        reviewedBy: 'Platform Admin',
        manualNotes: 'Add touch controls description and update playerMode.',
      });

      // Verify notifications endpoint shows the active change request with open-form actionUrl
      const notifReq1 = new NextRequest('http://localhost:3000/api/developer/notifications', {
        headers: { Authorization: authHeader },
      });
      const notifRes1 = await getNotifications(notifReq1);
      const notifJson1 = await notifRes1.json();
      const crItem = notifJson1.changeRequests.find((c: any) => c.gameId === crGame.id);
      expect(crItem).toBeDefined();
      expect(crItem.type).toBe('CHANGE_REQUESTED');
      expect(crItem.actionUrl).toContain(`/developer/submit?edit=${crGame.id}&requestRef=${crSub.id}`);

      // 4. Submit updated form for the change-requested game + updated info on the live game
      const resubmitReq = new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify({
          title: 'Quantum Logic Boxes',
          slug: crSlug,
          shortDescription: 'Updated with full touch & keyboard support.',
          controlsGuide: 'Mouse / Touch Drag',
          playerMode: 'SINGLEPLAYER',
          versionNumber: '1.0.1',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
          requestRef: crSub.id,
        }),
      });
      const resubmitRes = await submitGame(resubmitReq);
      expect(resubmitRes.status).toBe(201);
      const resubmitData = await resubmitRes.json();
      expect(resubmitData.submission.status).toBe('SUBMITTED');
      expect(resubmitData.game.status).toBe('SUBMITTED');

      // Notifications should now show PENDING_ADMIN_REVIEW ("Sent to Admin") instead of stale CHANGE_REQUESTED
      const notifReq2 = new NextRequest('http://localhost:3000/api/developer/notifications', {
        headers: { Authorization: authHeader },
      });
      const notifRes2 = await getNotifications(notifReq2);
      const notifJson2 = await notifRes2.json();
      const updatedCrItem = notifJson2.changeRequests.find((c: any) => c.gameId === crGame.id);
      expect(updatedCrItem).toBeDefined();
      expect(updatedCrItem.type).toBe('PENDING_ADMIN_REVIEW');

      // 5. Submit update on the LIVE published game without uploading a new ZIP -> preserves bundle and keeps game live while queuing update to Admin!
      const liveUpdateReq = new NextRequest('http://localhost:3000/api/developer/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify({
          title: 'Live Arena Clash Remastered',
          slug,
          shortDescription: 'Updated live game description cleanly.',
          playerMode: 'BOTH',
          versionNumber: '1.0.0',
          rightsConfirmed: true,
          prohibitedContentConfirmed: true,
        }),
      });
      const liveUpdateRes = await submitGame(liveUpdateReq);
      expect(liveUpdateRes.status).toBe(201);
      const liveUpdateData = await liveUpdateRes.json();
      expect(liveUpdateData.game.status).toBe('PUBLISHED');
      expect(liveUpdateData.submission.status).toBe('SUBMITTED');
      // Custom game bundle index.html was NOT overwritten by mock stub!
      expect(fs.readFileSync(path.join(liveDir, 'index.html'), 'utf8')).toBe(customHtml);

      // Cleanup seeded files on disk
      fs.rmSync(path.join(process.cwd(), '.data', 'games', liveGame.id), { recursive: true, force: true });
      fs.rmSync(path.join(process.cwd(), '.data', 'games', crGame.id), { recursive: true, force: true });
    });

    it('computes accurate averageRevenueOfGame and per-game avgEarningPerPlay across developer titles', async () => {
      const slugA = `avg-alpha-${Date.now()}`;
      const slugB = `avg-beta-${Date.now()}`;

      const gameA = gvDb.createGame({
        id: `game-${slugA}`,
        developerId: devId,
        developerName: 'Summit Studio',
        categoryId: 'cat-action',
        categoryName: 'Action',
        mainCategory: 'VEG',
        subCategory: 'action',
        slug: slugA,
        title: 'Alpha Flyer',
        shortDescription: 'Desc A',
        fullDescription: 'Full A',
        controlsGuide: 'Space',
        engine: 'HTML5 Canvas',
        orientation: 'LANDSCAPE',
        thumbnailUrl: '/images/test-thumb.jpg',
        bannerUrl: '/images/test-banner.jpg',
        screenshots: [],
        currentVersionId: `ver-${slugA}-1_0_0`,
        status: 'PUBLISHED',
      });
      gvDb.updateGame(gameA.id, { totalPlays: 1000 });

      const gameB = gvDb.createGame({
        id: `game-${slugB}`,
        developerId: devId,
        developerName: 'Summit Studio',
        categoryId: 'cat-arcade',
        categoryName: 'Arcade',
        mainCategory: 'VEG',
        subCategory: 'arcade',
        slug: slugB,
        title: 'Beta Runner',
        shortDescription: 'Desc B',
        fullDescription: 'Full B',
        controlsGuide: 'WASD',
        engine: 'HTML5 Canvas',
        orientation: 'LANDSCAPE',
        thumbnailUrl: '/images/test-thumb.jpg',
        bannerUrl: '/images/test-banner.jpg',
        screenshots: [],
        currentVersionId: `ver-${slugB}-1_0_0`,
        status: 'PUBLISHED',
      });
      gvDb.updateGame(gameB.id, { totalPlays: 500 });

      gvDb.createFinancialRecord({
        creatorId: devId,
        gameId: gameA.id,
        gameTitle: gameA.title,
        grossRevenue: 1000,
        deductions: 100,
        netRevenue: 900,
        creatorShare: 300,
        status: 'FINALIZED',
        period: '2026-11',
      });
      gvDb.createFinancialRecord({
        creatorId: devId,
        gameId: gameB.id,
        gameTitle: gameB.title,
        grossRevenue: 400,
        deductions: 40,
        netRevenue: 360,
        creatorShare: 100,
        status: 'FINALIZED',
        period: '2026-11',
      });

      const req = new NextRequest('http://localhost:3000/api/developer/games', {
        headers: { Authorization: authHeader },
      });
      const res = await getDeveloperGames(req);
      expect(res.status).toBe(200);
      const data = await res.json();

      expect(data.count).toBe(2);
      expect(data.totalCatalogEarnings).toBe(400);
      expect(data.averageRevenueOfGame).toBe(200);

      const retA = data.games.find((g: any) => g.id === gameA.id);
      const retB = data.games.find((g: any) => g.id === gameB.id);
      expect(retA.earnings).toBe(300);
      expect(retA.avgEarningPerPlay).toBe(0.3);
      expect(retB.earnings).toBe(100);
      expect(retB.avgEarningPerPlay).toBe(0.2);
    });
  });

  describe('8. Zero Fake Data & Authentic Empty Telemetry Guarantees', () => {
    let cleanDevId: string;
    let cleanAuthHeader: string;

    beforeEach(async () => {
      const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      cleanDevId = `usr-dev-clean-${uid}`;
      const passHash = await hashPassword('CleanDevPass123!');
      const user = gvDb.createUser({
        id: cleanDevId,
        name: 'Clean Studio',
        email: `clean-${uid}@studio.dev`,
        passwordHash: passHash,
        role: 'DEVELOPER',
        emailVerified: true,
      });
      cleanAuthHeader = `Bearer ${generateToken({
        userId: user.id,
        email: user.email,
        role: user.role,
        name: user.name,
        portal: 'DEVELOPER',
      })}`;
    });

    it('returns zero fake admin notices, fake change requests, or fake growth alerts', async () => {
      const notifEmptyRes = await getNotifications(
        new NextRequest('http://localhost:3000/api/developer/notifications', {
          headers: { Authorization: cleanAuthHeader },
        })
      );
      expect(notifEmptyRes.status).toBe(200);
      const emptyData = await notifEmptyRes.json();
      expect(emptyData.notices).toEqual([]);
      expect(emptyData.changeRequests).toEqual([]);
      expect(emptyData.growth).toEqual([]);
      expect(emptyData.counts.total).toBe(0);

      // Even after creating a game with 0 plays and 0 submissions, zero synthetic items should appear
      const cleanSlug = `zero-game-${Date.now()}`;
      gvDb.createGame({
        id: `game-${cleanSlug}`,
        developerId: cleanDevId,
        developerName: 'Clean Studio',
        categoryId: 'cat-arcade',
        categoryName: 'Arcade',
        slug: cleanSlug,
        title: 'Fresh Studio Title',
        shortDescription: 'Fresh title description',
        status: 'PUBLISHED',
      });

      const notifWithGameRes = await getNotifications(
        new NextRequest('http://localhost:3000/api/developer/notifications', {
          headers: { Authorization: cleanAuthHeader },
        })
      );
      const withGameData = await notifWithGameRes.json();
      expect(withGameData.notices).toEqual([]);
      expect(withGameData.changeRequests).toEqual([]);
      expect(withGameData.growth).toEqual([]);
      expect(withGameData.counts.total).toBe(0);
    });

    it('never fabricates playtime, ad earnings, ratings, or 100% organic rates when telemetry/ledger data is absent', async () => {
      const slug = `raw-telemetry-${Date.now()}`;
      const g = gvDb.createGame({
        id: `game-${slug}`,
        developerId: cleanDevId,
        developerName: 'Clean Studio',
        categoryId: 'cat-action',
        categoryName: 'Action',
        slug,
        title: 'Unmonetized Title',
        shortDescription: 'No financial records yet',
        status: 'PUBLISHED',
      });
      gvDb.updateGame(g.id, { totalPlays: 50 });

      const gamesRes = await getDeveloperGames(
        new NextRequest('http://localhost:3000/api/developer/games', {
          headers: { Authorization: cleanAuthHeader },
        })
      );
      expect(gamesRes.status).toBe(200);
      const gamesData = await gamesRes.json();
      const target = gamesData.games.find((item: any) => item.id === g.id);
      expect(target).toBeDefined();
      expect(target.totalPlayMinutes).toBe(0);
      expect(target.earnings).toBe(0);
      expect(target.rating).toBe(0);
      expect(target.performanceTier).toBe('NEW');

      const analyticsRes = await getDeveloperAnalytics(
        new NextRequest('http://localhost:3000/api/developer/analytics?timeframe=7d', {
          headers: { Authorization: cleanAuthHeader },
        })
      );
      expect(analyticsRes.status).toBe(200);
      const analyticsData = await analyticsRes.json();
      expect(analyticsData.summary.totalStarts).toBe(0);
      expect(analyticsData.acquisition.organicPct).toBe(0);
    });

    it('contains zero legacy fake notice or multiplier literals across hardened routes', () => {
      const root = process.cwd();
      const notifSrc = fs.readFileSync(path.join(root, 'src/app/api/developer/notifications/route.ts'), 'utf8');
      const devGamesSrc = fs.readFileSync(path.join(root, 'src/app/api/developer/games/route.ts'), 'utf8');
      const adminPerfSrc = fs.readFileSync(path.join(root, 'src/app/api/admin/performance/route.ts'), 'utf8');

      expect(notifSrc).not.toContain('notice-adm-01');
      expect(notifSrc).not.toContain('cr-live-01');
      expect(notifSrc).not.toContain('48.5 hrs active playtime');
      expect(notifSrc).not.toContain('94.2%');
      expect(notifSrc).not.toContain('1,420 Replays');
      expect(notifSrc).not.toContain('1,280 Sessions');

      expect(devGamesSrc).not.toContain('* 4.8');
      expect(devGamesSrc).not.toContain('* 0.048');
      expect(devGamesSrc).not.toContain('|| 4.5');

      expect(adminPerfSrc).not.toContain('game-cyber-runner');
      expect(fs.existsSync(path.join(root, 'src/lib/db.ts'))).toBe(false);
    });
  });

  describe('9. AdSense Sites Table Pattern for Developer Home Notification Box', () => {
    it('renders Filters toolbar, 5-column data table, AdSense timestamp formatter, and Go to page / Show rows pagination bar', () => {
      expect(devContent).toContain('Filters:');
      expect(devContent).toContain('Notification / Game');
      expect(devContent).toContain('Details / Feedback');
      expect(devContent).toContain('Last updated');
      expect(devContent).toContain('formatAdSenseTimestamp');
      expect(devContent).toContain('Go to page:');
      expect(devContent).toContain('Show rows');
      expect(devContent).toContain('0 - 0 of 0');
      expect(devContent).toContain('All Updates Reviewed');
      expect(devContent).toContain('No Matching Updates');
    });
  });

  describe('10. Bottom Submit Notification, Field Auto-Locator & Direct In-Account Creator Agreement', () => {
    it('returns AGREEMENT_REQUIRED without exposing /developer/onboard URL when submitting without an active agreement', async () => {
      const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const devWithoutAgreement = gvDb.createUser({
        id: `usr-dev-noagr-${uid}`,
        name: 'No Agreement Studio',
        email: `noagr-${uid}@studio.dev`,
        passwordHash: await hashPassword('NoAgrPass123!'),
        role: 'DEVELOPER',
        emailVerified: true,
      });
      const devToken = generateToken({
        userId: devWithoutAgreement.id,
        email: devWithoutAgreement.email,
        role: devWithoutAgreement.role,
        name: devWithoutAgreement.name,
        portal: 'DEVELOPER',
      });

      const res = await submitGame(
        new NextRequest('http://localhost:3000/api/developer/submit', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${devToken}`,
          },
          body: JSON.stringify({
            title: 'Agreement Pending Title',
            slug: `agr-pending-${uid}`,
            rightsConfirmed: true,
            prohibitedContentConfirmed: true,
          }),
        })
      );
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.code).toBe('AGREEMENT_REQUIRED');
      expect(data.error).not.toContain('/developer/onboard');
    });

    it('renders submit error notification at the bottom above Submit, locates missing fields, and opens in-account Agreement modal', () => {
      const formIndex = submitContent.indexOf('<form onSubmit={handleSubmit} noValidate');
      const alertIndex = submitContent.indexOf('role="alert"');
      const submitBtnIndex = submitContent.indexOf('Submit Build for QA Review');

      expect(formIndex).toBeGreaterThan(-1);
      expect(alertIndex).toBeGreaterThan(formIndex);
      expect(alertIndex).toBeLessThan(submitBtnIndex);

      expect(submitContent).toContain('validateSubmissionFields');
      expect(submitContent).toContain('scrollToAndFocusField');
      expect(submitContent).toContain('resolveServerErrorField');
      expect(submitContent).toContain('showAgreementModal');
      expect(submitContent).toContain('handleAcceptAgreementAndSubmit');
      expect(submitContent).toContain('<CreatorAgreementTerms');
      expect(submitContent).not.toContain('Please visit /developer/onboard');
    });
  });

  describe('11. Serverless Auth Persistence Across Onboarding & Upload', () => {
    it('preserves tokenVersion 0 during /api/developer/onboard when container has no dbUser in memory', async () => {
      const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const ghostId = `usr-dev-ghost-${uid}`;
      const ghostEmail = `ghost-${uid}@studio.dev`;
      const ghostToken = generateToken({
        userId: ghostId,
        email: ghostEmail,
        role: 'DEVELOPER',
        name: 'Ghost Studio',
        portal: 'DEVELOPER',
        tokenVersion: 0,
      });

      const onboardRes = await onboardDeveloper(
        new NextRequest('http://localhost:3000/api/developer/onboard', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${ghostToken}`,
          },
          body: JSON.stringify({
            agreementVersion: 'v1.0-2026',
            studioName: 'Ghost Studio',
          }),
        })
      );

      expect(onboardRes.status).toBe(200);
      const mintedCookie =
        onboardRes.cookies.get('gameverse_developer_session')?.value ||
        onboardRes.headers
          .get('set-cookie')
          ?.match(/gameverse_developer_session=([^;]+)/)?.[1];
      expect(mintedCookie).toBeTruthy();

      const decoded = verifyToken(mintedCookie!);
      expect(decoded).not.toBeNull();
      expect(decoded?.tokenVersion).toBe(0);

      // Simulate routing next request back to the original container holding dbUser at tokenVersion 0
      gvDb.createUser({
        id: ghostId,
        name: 'Ghost Studio',
        email: ghostEmail,
        passwordHash: await hashPassword('GhostPass123!'),
        role: 'DEVELOPER',
        emailVerified: true,
      });

      const gamesRes = await getDeveloperGames(
        new NextRequest('http://localhost:3000/api/developer/games', {
          headers: {
            Cookie: `gameverse_developer_session=${mintedCookie}`,
          },
        })
      );
      expect(gamesRes.status).toBe(200);
    });

    it('keeps cold serverless /api/auth/me?portal=DEVELOPER signed in (200) while rejecting erased accounts (401) and wrong roles (403)', async () => {
      const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const coldId = `usr-dev-cold-${uid}`;
      const coldToken = generateToken({
        userId: coldId,
        email: `cold-${uid}@studio.dev`,
        role: 'DEVELOPER',
        name: 'Cold Container Studio',
        portal: 'DEVELOPER',
        tokenVersion: 0,
      });

      const meRes = await getAuthMe(
        new NextRequest('http://localhost:3000/api/auth/me?portal=DEVELOPER', {
          headers: {
            Cookie: `gameverse_developer_session=${coldToken}`,
          },
        })
      );
      expect(meRes.status).toBe(200);
      const meData = await meRes.json();
      expect(meData.user?.id).toBe(coldId);
      expect(meData.user?.role).toBe('DEVELOPER');

      const playerColdToken = generateToken({
        userId: `usr-plr-cold-${uid}`,
        email: `player-${uid}@gameverse.local`,
        role: 'PLAYER',
        name: 'Cold Player',
        portal: 'PLAYER',
        tokenVersion: 0,
      });
      const wrongRoleRes = await getAuthMe(
        new NextRequest('http://localhost:3000/api/auth/me?portal=DEVELOPER', {
          headers: {
            Authorization: `Bearer ${playerColdToken}`,
          },
        })
      );
      expect(wrongRoleRes.status).toBe(403);

      const erasedId = `usr-dev-erased-${uid}`;
      const erasedUser = gvDb.createUser({
        id: erasedId,
        name: 'Erased Dev',
        email: `erased-${uid}@deleted.invalid`,
        passwordHash: 'ERASED_ACCOUNT_DEACTIVATED',
        role: 'DEVELOPER',
        emailVerified: false,
      });
      const erasedToken = generateToken({
        userId: erasedUser.id,
        email: erasedUser.email,
        role: 'DEVELOPER',
        name: erasedUser.name,
        portal: 'DEVELOPER',
        tokenVersion: 0,
      });
      const erasedRes = await getAuthMe(
        new NextRequest('http://localhost:3000/api/auth/me?portal=DEVELOPER', {
          headers: {
            Authorization: `Bearer ${erasedToken}`,
          },
        })
      );
      expect(erasedRes.status).toBe(401);
    });

    it('renders Developer Sign-In Required instead of Security Scan Rejected Archive on 401/403 upload responses', () => {
      const latestSubmitContent = fs.readFileSync(submitPagePath, 'utf8');
      expect(latestSubmitContent).toContain('uploadErrorKind');
      expect(latestSubmitContent).toContain('handleUploadFailure');
      expect(latestSubmitContent).toContain('submitAuthRequired');
      expect(latestSubmitContent).toContain('Developer Sign-In Required');
      expect(latestSubmitContent).toContain('/developer/auth/login');
      expect(latestSubmitContent).toContain('Sign In to Studio');
    });
  });
});
