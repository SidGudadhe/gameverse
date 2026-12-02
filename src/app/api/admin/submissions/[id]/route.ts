import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/security/middleware';
import { gvDb } from '@/lib/database';
import { getGameGrowthAndReviews } from '@/lib/admin-growth';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const { user, errorResponse } = requireRole(req, 'MODERATOR');
    if (errorResponse) return errorResponse;
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });

    const submission = gvDb.ensureSubmissionForIdOrGame(params.id);
    if (!submission) {
      return NextResponse.json({ success: false, error: 'Submission not found.' }, { status: 404 });
    }

    const game = gvDb.getGameById(submission.gameId);
    const version = gvDb.getVersionById(submission.versionId);
    const rights = gvDb.getRightsDeclarationByVersionId(submission.versionId);
    const manifest = gvDb.getManifestByVersionId(submission.versionId);
    const allVersions = gvDb.getVersionsByGameId(submission.gameId);
    const rollbacks = gvDb.getRollbackHistory(submission.gameId);
    const storageMetrics = gvDb.getStorageMetrics(submission.gameId);
    const analytics = game ? getGameGrowthAndReviews(game) : null;

    return NextResponse.json({
      success: true,
      submission,
      game,
      version,
      rights,
      manifest,
      allVersions,
      rollbacks,
      storageMetrics,
      testedUsersCount: submission.testedUserIds?.length || 0,
      testPlaysCount: submission.testPlaysCount || 0,
      growth: analytics?.growth || null,
      playerReviews: analytics?.playerReviews || [],
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to fetch submission.' },
      { status: 500 }
    );
  }
}
