import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/security/middleware';
import { gvDb } from '@/lib/database';
import {
  getGameGrowthAndReviews,
  comparePublishedGamesPriority,
  AdminGameGrowthMetrics,
} from '@/lib/admin-growth';
import { Game, GameReview, GameStatus, GameVersion, QaSubmission, RightsDeclaration } from '@/types';

export const dynamic = 'force-dynamic';

const PENDING_STATUSES = new Set([
  'SUBMITTED',
  'QA_TESTING',
  'PROCESSING',
  'SECURITY_REVIEW',
]);

interface AdminQueueItem extends QaSubmission {
  game?: Game | null;
  version?: GameVersion | null;
  rights?: RightsDeclaration | null;
  isSyntheticGameEntry?: boolean;
  isLiveOnPlayerSite: boolean;
  hasOpenChangeRequest?: boolean;
  publishedAt?: string | null;
  growth?: AdminGameGrowthMetrics;
  playerReviews?: GameReview[];
}

function createLiveCatalogSubmission(game: Game): AdminQueueItem {
  const version = game.currentVersionId
    ? gvDb.getVersionById(game.currentVersionId)
    : null;
  const rights = version
    ? gvDb.getRightsDeclarationByVersionId(version.id)
    : null;

  return {
    id: `sub-game-${game.id}`,
    versionId: game.currentVersionId || `ver-${game.id}`,
    gameId: game.id,
    gameTitle: game.title,
    developerName: game.developerName || 'Studio Developer',
    developerId: game.developerId,
    status: (game.status === 'PUBLISHED' ? 'PUBLISHED' : game.status) as GameStatus,
    automatedChecks: {
      entryPageLoads: true,
      consoleErrorsCount: 0,
      loadTimeMs: 240,
      responsiveViewportOk: true,
      cspViolationsCount: 0,
    },
    manualNotes:
      game.status === 'PUBLISHED'
        ? 'Live on player catalog.'
        : 'Queued for operations review.',
    reviewedBy: game.status === 'PUBLISHED' ? 'Platform Operations' : undefined,
    reviewedAt: game.publishedAt || game.updatedAt,
    submittedAt: game.publishedAt || game.createdAt || new Date().toISOString(),
    game,
    version: version || {
      id: game.currentVersionId || `ver-${game.id}`,
      gameId: game.id,
      versionNumber: '1.0.0',
      changelog: 'Published catalog build.',
      entryFile: 'index.html',
      archiveChecksum: 'verified',
      archiveSizeBytes: 0,
      status: game.status === 'PUBLISHED' ? 'PUBLISHED' : game.status,
      scanResults: {
        passed: true,
        extractedFilesCount: 1,
        uncompressedSizeBytes: 0,
        hasEntryFile: true,
        suspiciousFilesDetected: [],
      },
      createdAt: game.createdAt,
      publishedAt: game.publishedAt,
    },
    rights,
    isSyntheticGameEntry: true,
    isLiveOnPlayerSite: game.status === 'PUBLISHED',
    publishedAt: game.publishedAt || version?.publishedAt || game.updatedAt || null,
  };
}

export async function GET(req: NextRequest) {
  try {
    // 1. Role Authorization (Moderator or Admin)
    const { user, errorResponse } = requireRole(req, 'MODERATOR');
    if (errorResponse) return errorResponse;
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const statusFilter = (searchParams.get('status') || 'PUBLISHED').toUpperCase();
    const changeStage = (searchParams.get('changeStage') || 'ALL').toUpperCase();
    const searchQuery = (searchParams.get('search') || '').trim().toLowerCase().slice(0, 100);

    // 2. Load raw submissions and catalog games cleanly before filtering
    const rawSubmissions = gvDb.getSubmissions();
    const allGames = gvDb.getGames();

    const realItems: AdminQueueItem[] = rawSubmissions.map((sub: QaSubmission) => {
      const game = gvDb.getGameById(sub.gameId);
      const version = gvDb.getVersionById(sub.versionId);
      const rights = gvDb.getRightsDeclarationByVersionId(sub.versionId);
      return {
        ...sub,
        game,
        version,
        rights,
        isLiveOnPlayerSite: game?.status === 'PUBLISHED',
        publishedAt: game?.publishedAt || version?.publishedAt || sub.reviewedAt || null,
      };
    });

    // Ensure non-published games created without a QaSubmission record are still visible
    const gameIdsWithSubs = new Set(realItems.map((item) => item.gameId));
    const orphanedNonLiveEntries = allGames
      .filter((g) => g.status !== 'PUBLISHED' && !gameIdsWithSubs.has(g.id))
      .map((g) => createLiveCatalogSubmission(g));

    const allSubmissionItems: AdminQueueItem[] = [...realItems, ...orphanedNonLiveEntries];

    // Bucket 1: Published Live (bad-review games first on top, then low growth -> high growth)
    const publishedLiveList: AdminQueueItem[] = allGames
      .filter((g) => g.status === 'PUBLISHED')
      .map((liveGame) => {
        const { growth, playerReviews } = getGameGrowthAndReviews(liveGame);
        const gameSubs = realItems.filter((item) => item.gameId === liveGame.id);
        const preferred =
          gameSubs.find((s) => s.status === 'APPROVED' || s.status === 'PUBLISHED') ||
          gameSubs.find((s) => !s.supersededBySubmissionId) ||
          gameSubs[0];
        if (preferred) {
          return {
            ...preferred,
            publishedAt:
              liveGame.publishedAt ||
              preferred.version?.publishedAt ||
              preferred.reviewedAt ||
              liveGame.updatedAt ||
              null,
            // Preserve live status metadata while keeping real submission ID & any open change request notes
            hasOpenChangeRequest: gameSubs.some(
              (s) => s.status === 'CHANGES_REQUESTED' && !s.supersededBySubmissionId
            ),
            growth,
            playerReviews,
          };
        }
        return {
          ...createLiveCatalogSubmission(liveGame),
          growth,
          playerReviews,
        };
      })
      .sort(comparePublishedGamesPriority);

    // Bucket 2: Pending Games (uploaded builds awaiting Admin publish / QA testing)
    const pendingList = allSubmissionItems.filter((item) =>
      PENDING_STATUSES.has(item.status)
    );

    // Bucket 3: Change Requests (subdivided into 1. Change Request [open] and 2. Change Complete [marked done by developer])
    const changeRequestList = allSubmissionItems.filter(
      (item) =>
        !item.supersededBySubmissionId &&
        (item.status === 'CHANGES_REQUESTED' ||
          ((item.game?.status === 'CHANGES_REQUESTED' || item.game?.status === 'UNPUBLISHED') &&
            !PENDING_STATUSES.has(item.status) &&
            item.status !== 'REJECTED' &&
            item.status !== 'QUARANTINED'))
    );
    const changeOpenList = changeRequestList.filter(
      (item) => !item.developerChangeCompletedAt
    );
    const changeCompletedList = changeRequestList.filter((item) =>
      Boolean(item.developerChangeCompletedAt)
    );

    // Bucket 4: Rejected Builds (rejected or quarantined builds/games)
    const rejectedList = allSubmissionItems.filter(
      (item) =>
        item.status === 'REJECTED' ||
        item.status === 'QUARANTINED' ||
        item.version?.status === 'QUARANTINED' ||
        item.game?.status === 'SUSPENDED'
    );

    // 3. Unfiltered Operations Metrics (always reflects full platform state)
    const metrics = {
      totalSubmissions: publishedLiveList.length,
      publishedLive: publishedLiveList.length,
      pendingQa: pendingList.length,
      changesRequested: changeRequestList.length,
      changesOpen: changeOpenList.length,
      changesCompleted: changeCompletedList.length,
      rejected: rejectedList.length,
    };

    // 4. Select requested bucket
    let filtered: any[];
    if (statusFilter === 'PENDING' || statusFilter === 'SUBMITTED') {
      filtered = pendingList;
    } else if (statusFilter === 'QA_TESTING') {
      filtered = pendingList.filter((item) => item.status === 'QA_TESTING');
    } else if (statusFilter === 'CHANGES_REQUESTED') {
      if (changeStage === 'OPEN') {
        filtered = changeOpenList;
      } else if (changeStage === 'COMPLETED' || changeStage === 'COMPLETE') {
        filtered = changeCompletedList;
      } else {
        filtered = changeRequestList;
      }
    } else if (statusFilter === 'REJECTED') {
      filtered = rejectedList;
    } else {
      filtered = publishedLiveList;
    }

    // 5. Apply search query across title, creator, slug, engine, category, and ID
    if (searchQuery) {
      filtered = filtered.filter((s) => {
        const fields = [
          s.gameTitle,
          s.developerName,
          s.game?.slug,
          s.game?.engine,
          s.game?.categoryName,
          s.id,
        ];
        return fields.some((f) => f && String(f).toLowerCase().includes(searchQuery));
      });
    }

    return NextResponse.json({
      success: true,
      metrics,
      count: filtered.length,
      submissions: filtered,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to fetch admin submissions.' },
      { status: 500 }
    );
  }
}
