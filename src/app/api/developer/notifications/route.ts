import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/security/middleware';
import { gvDb } from '@/lib/database';

export const dynamic = 'force-dynamic';

function formatRelativeTime(isoDate?: string): string {
  if (!isoDate) return 'Recently';
  const parsedMs = new Date(isoDate).getTime();
  if (!Number.isFinite(parsedMs)) return 'Recently';

  const diffMs = Math.max(0, Date.now() - parsedMs);
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays} days ago`;

  return new Date(parsedMs).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = requireRole(req, 'DEVELOPER');
    if (errorResponse) return errorResponse;
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const developerGames = gvDb.getGames({ developerId: user.userId });
    const developerSubmissions = gvDb.getSubmissionsByCreator(user.userId);

    // 1. OFFICIAL ADMIN NOTICES (Strictly database/system-backed; zero hardcoded sample notices)
    const adminNotices: any[] = [];

    // 2. CHANGE / UPDATE REQUESTS (Strictly sourced from real database submissions for this developer)
    const changeRequests: any[] = [];

    // Inspect the latest submission per game belonging to THIS developer
    const latestSubmissionByGame = new Map<string, (typeof developerSubmissions)[0]>();
    for (const sub of developerSubmissions) {
      if (!latestSubmissionByGame.has(sub.gameId)) {
        latestSubmissionByGame.set(sub.gameId, sub);
      }
    }

    latestSubmissionByGame.forEach((sub) => {
      const game = gvDb.getGameById(sub.gameId);
      const versionNumber = gvDb.getVersionById(sub.versionId)?.versionNumber || '';
      if (sub.status === 'CHANGES_REQUESTED') {
        const pausedFromLive = Boolean(sub.isPublishPaused || game?.status === 'UNPUBLISHED');
        const isChangeCompleted = Boolean(sub.developerChangeCompletedAt);
        const createdAt =
          sub.reviewedAt || sub.submittedAt || game?.updatedAt || new Date().toISOString();
        const noteText =
          sub.changeRequested && sub.changeReason
            ? `What to Change: ${sub.changeRequested}\nReason: ${sub.changeReason}`
            : sub.manualNotes ||
              'Admin requested adjustments: Please review build feedback and update your game.';
        changeRequests.push({
          id: `cr-sub-${sub.id}`,
          submissionId: sub.id,
          type: isChangeCompleted ? 'CHANGE_COMPLETED' : 'CHANGE_REQUESTED',
          severity: isChangeCompleted
            ? 'COMPLETED_SENT_TO_ADMIN'
            : pausedFromLive
            ? 'PAUSED_ACTION_REQUIRED'
            : 'ACTION_REQUIRED',
          title: isChangeCompleted
            ? `Change Completed (Sent to Admin): ${sub.gameTitle || game?.title || 'Game Build'}`
            : pausedFromLive
            ? `Paused & Change Requested: ${sub.gameTitle || game?.title || 'Game Build'}`
            : `Admin Change Request: ${sub.gameTitle || game?.title || 'Game Build'}`,
          gameId: sub.gameId,
          gameTitle: sub.gameTitle || game?.title || 'Game Build',
          gameThumbnail: game?.thumbnailUrl || '/images/placeholders/thumb.png',
          versionId: sub.versionId,
          versionNumber,
          isPublishPaused: pausedFromLive,
          changeCompleted: isChangeCompleted,
          changeCompletedAt: sub.developerChangeCompletedAt,
          changeCompletedBy: sub.developerChangeCompletedBy,
          changeRequested: sub.changeRequested,
          changeReason: sub.changeReason,
          adminNote: pausedFromLive
            ? `[Paused from Player Website until updated & re-approved]\n${noteText}`
            : noteText,
          reviewedBy: sub.reviewedBy || 'Admin Review',
          createdAt,
          timeAgo: isChangeCompleted ? 'Completed' : formatRelativeTime(createdAt),
          actionLabel: isChangeCompleted
            ? 'Edit Game Form'
            : 'Open Game Form & Resubmit to Admin',
          actionUrl: `/developer/submit?edit=${sub.gameId}&requestRef=${sub.id}`,
        });
      } else if (sub.status === 'REJECTED') {
        const createdAt =
          sub.reviewedAt || sub.submittedAt || game?.updatedAt || new Date().toISOString();
        changeRequests.push({
          id: `cr-sub-${sub.id}`,
          type: 'BUILD_REJECTED',
          severity: 'CRITICAL',
          title: `Game Build Rejected: ${sub.gameTitle || game?.title || 'Game Build'}`,
          gameId: sub.gameId,
          gameTitle: sub.gameTitle || game?.title || 'Game Build',
          gameThumbnail: game?.thumbnailUrl || '/images/placeholders/thumb.png',
          versionId: sub.versionId,
          versionNumber,
          adminNote:
            sub.rejectionReason ||
            sub.manualNotes ||
            'Build rejected during moderation review. Please upload a fresh HTML5/WebGL ZIP build archive to resubmit for review.',
          reviewedBy: sub.reviewedBy || 'Admin Moderation',
          createdAt,
          timeAgo: formatRelativeTime(createdAt),
          actionLabel: 'Re-upload Rejected Game',
          actionUrl: `/developer/submit?edit=${sub.gameId}&requestRef=${sub.id}`,
        });
      } else if (sub.status === 'SUBMITTED' || sub.status === 'QA_TESTING') {
        const createdAt = sub.submittedAt || game?.updatedAt || new Date().toISOString();
        changeRequests.push({
          id: `cr-sub-${sub.id}`,
          type: 'PENDING_ADMIN_REVIEW',
          severity: 'SENT_TO_ADMIN',
          title: `Update Sent to Admin: ${sub.gameTitle || game?.title || 'Game Build'}`,
          gameId: sub.gameId,
          gameTitle: sub.gameTitle || game?.title || 'Game Build',
          gameThumbnail: game?.thumbnailUrl || '/images/placeholders/thumb.png',
          versionId: sub.versionId,
          versionNumber,
          adminNote:
            sub.manualNotes ||
            'Your updated game information & build archive are queued in the Admin QA Portal awaiting review approval.',
          reviewedBy: 'Pending Admin QA Review',
          createdAt,
          timeAgo: formatRelativeTime(createdAt),
          actionLabel: 'Edit Submitted Form',
          actionUrl: `/developer/submit?edit=${sub.gameId}&requestRef=${sub.id}`,
        });
      }
    });

    // 3. GROWTH & MILESTONE NOTIFICATIONS (Computed strictly from real verified gameplay telemetry)
    const growthNotifications: any[] = [];
    for (const game of developerGames) {
      const sessions = gvDb.getSessionsByGameId(game.id);
      const validSessions = sessions.filter((s) => !s.isIvt && s.activeSeconds >= 10);
      const totalActiveSeconds = validSessions.reduce((sum, s) => sum + (s.activeSeconds || 0), 0);
      const recordedMinutes =
        typeof game.totalPlayMinutes === 'number' && game.totalPlayMinutes > 0
          ? game.totalPlayMinutes
          : Math.round((totalActiveSeconds / 60) * 10) / 10;
      const playHours = Math.round((recordedMinutes / 60) * 10) / 10;
      const latestSessionTime =
        sessions[sessions.length - 1]?.lastHeartbeat ||
        sessions[sessions.length - 1]?.startTime ||
        game.updatedAt;

      if (playHours >= 1 && validSessions.length > 0) {
        growthNotifications.push({
          id: `growth-playtime-${game.id}`,
          type: 'PLAYTIME_SPIKE',
          severity: 'HIGH_ENGAGEMENT',
          title: `Playtime Milestone: ${game.title}`,
          gameId: game.id,
          gameTitle: game.title,
          metric: `${playHours} hrs active playtime`,
          trend: `${validSessions.length} verified sessions`,
          body: `${recordedMinutes.toFixed(1)} total minutes of verified player engagement recorded across ${validSessions.length} valid sessions.`,
          createdAt: latestSessionTime,
          timeAgo: formatRelativeTime(latestSessionTime),
          actionLabel: 'View Session Telemetry',
          actionUrl: `/developer/analytics/${game.id}`,
        });
      }

      if (validSessions.length >= 10) {
        const cleanRatePct =
          sessions.length > 0 ? Math.round((validSessions.length / sessions.length) * 1000) / 10 : 100;
        growthNotifications.push({
          id: `growth-engagement-${game.id}`,
          type: 'ENGAGEMENT_MILESTONE',
          severity: 'RETENTION_SURGE',
          title: `Session Milestone: ${validSessions.length} Verified Plays on ${game.title}`,
          gameId: game.id,
          gameTitle: game.title,
          metric: `${cleanRatePct}% Valid Session Rate`,
          trend: `${validSessions.length} Verified Sessions`,
          body: `${validSessions.length} verified player sessions completed telemetry validation.`,
          createdAt: latestSessionTime,
          timeAgo: formatRelativeTime(latestSessionTime),
          actionLabel: 'Inspect Session Analytics',
          actionUrl: `/developer/analytics/${game.id}`,
        });
      }

      const versions = gvDb.getVersionsByGameId(game.id);
      if (game.status === 'PUBLISHED' && versions.length >= 2 && validSessions.length > 0) {
        const latestVer = versions[0];
        growthNotifications.push({
          id: `growth-update-${game.id}`,
          type: 'UPDATE_IMPACT',
          severity: 'POST_UPDATE_LIFT',
          title: `Build ${latestVer.versionNumber} Active: ${game.title}`,
          gameId: game.id,
          gameTitle: game.title,
          metric: `${versions.length} Releases`,
          trend: `${game.totalPlays || validSessions.length} Plays`,
          body: `Latest release ${latestVer.versionNumber} is live with ${validSessions.length} verified player sessions recorded.`,
          createdAt: latestVer.publishedAt || latestVer.createdAt || latestSessionTime,
          timeAgo: formatRelativeTime(latestVer.publishedAt || latestVer.createdAt || latestSessionTime),
          actionLabel: 'Inspect Game Performance',
          actionUrl: `/developer/analytics/${game.id}`,
        });
      }
    }

    return NextResponse.json({
      success: true,
      counts: {
        total: adminNotices.length + changeRequests.length + growthNotifications.length,
        notices: adminNotices.length,
        changeRequests: changeRequests.length,
        growth: growthNotifications.length,
      },
      notices: adminNotices,
      changeRequests,
      growth: growthNotifications,
    });
  } catch (err: any) {
    console.error('Error fetching developer notifications:', err);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
