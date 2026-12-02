import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/security/middleware';
import { gvDb } from '@/lib/database';

export async function POST(
  req: NextRequest,
  { params }: { params: { submissionId: string } }
) {
  try {
    const { user, errorResponse } = requireRole(req, 'DEVELOPER');
    if (errorResponse) return errorResponse;
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const submission = gvDb.getSubmissionById(params.submissionId);
    if (!submission) {
      return NextResponse.json(
        { success: false, error: 'Change request submission not found.' },
        { status: 404 }
      );
    }

    const game = gvDb.getGameById(submission.gameId);
    const isOwner =
      submission.developerId === user.userId ||
      game?.developerId === user.userId ||
      user.role === 'ADMIN' ||
      user.role === 'SUPER_ADMIN';

    if (!isOwner) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: you do not own this game submission.' },
        { status: 403 }
      );
    }

    if (submission.status !== 'CHANGES_REQUESTED' || submission.supersededBySubmissionId) {
      return NextResponse.json(
        {
          success: false,
          error: 'Only active change requests can be marked as completed.',
        },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawNotes = typeof body?.notes === 'string' ? body.notes.replace(/[<>]/g, '').trim().slice(0, 1000) : undefined;
    const updated = gvDb.markChangeRequestCompleted(submission.id, {
      developerName: user.name,
      notes: rawNotes || undefined,
    });

    gvDb.logAudit({
      actorId: user.userId,
      actorName: user.name,
      action: 'DEVELOPER_CHANGE_COMPLETED',
      targetType: 'GAME_SUBMISSION',
      targetId: submission.id,
      details: {
        gameId: submission.gameId,
        gameTitle: submission.gameTitle || game?.title,
        developerChangeNotes: updated?.developerChangeNotes,
      },
      ipAddress: '127.0.0.1',
    });

    return NextResponse.json({
      success: true,
      message: 'Changes marked as completed and moved to Admin Change Complete queue.',
      submission: updated,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to mark change completed.' },
      { status: 500 }
    );
  }
}
