import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/security/middleware';
import { sanitizePlainText } from '@/lib/community';
import { gvDb } from '@/lib/database';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    // 1. Role Authorization (Moderator or Admin)
    const { user, errorResponse } = requireRole(req, 'MODERATOR');
    if (errorResponse) return errorResponse;
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });

    const submission = gvDb.ensureSubmissionForIdOrGame(params.id);
    if (!submission) {
      return NextResponse.json({ success: false, error: 'Submission not found.' }, { status: 404 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
    }
    const {
      decision,
      notes: rawNotes,
      changeDetails: rawChangeDetails,
      changeReason: rawChangeReason,
      reason: rawBodyReason,
      pausePublish,
      unpublishOnRequest,
      directRejectGame,
      rejectionReason: rawRejectionReason,
      quarantineReason: rawQuarantineReason,
      targetVersionId,
    } = body as Record<string, any>;

    const notes = sanitizePlainText(rawNotes, 2000) || undefined;
    const changeDetails = sanitizePlainText(rawChangeDetails, 2000) || undefined;
    const changeReason = sanitizePlainText(rawChangeReason, 2000) || undefined;
    const bodyReason = sanitizePlainText(rawBodyReason, 2000) || undefined;
    const rejectionReason = sanitizePlainText(rawRejectionReason, 2000) || undefined;
    const quarantineReason = sanitizePlainText(rawQuarantineReason, 2000) || undefined;

    if (
      ![
        'APPROVE',
        'UNPAUSE',
        'REQUEST_CHANGES',
        'REJECT',
        'QUARANTINE',
        'ADMIN_ROLLBACK',
      ].includes(decision)
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Invalid review decision. Must be APPROVE, UNPAUSE, REQUEST_CHANGES, REJECT, QUARANTINE, or ADMIN_ROLLBACK.',
        },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    let updatedSubmission: any = null;
    let updatedGame: any = null;
    let updatedVersion: any = null;

    if (decision === 'APPROVE') {
      const existingGame = gvDb.getGameById(submission.gameId);
      if (submission.status === 'REJECTED' || existingGame?.status === 'REJECTED') {
        return NextResponse.json(
          {
            success: false,
            error:
              'Rejected builds cannot be approved directly. The developer must upload a fresh game build archive first.',
          },
          { status: 400 }
        );
      }

      // 1. Update Submission
      updatedSubmission = gvDb.updateSubmissionStatus(params.id, 'APPROVED', {
        reviewedBy: user.name || 'System Moderator',
        manualNotes: notes || 'Verified sandbox compatibility, responsive viewport, and safety.',
        isPublishPaused: false,
      });

      // 2. Update Version to PUBLISHED
      updatedVersion = gvDb.updateVersion(submission.versionId, {
        status: 'PUBLISHED',
        publishedAt: now,
      });

      // 3. Update Game to PUBLISHED, record publish timestamp (preserving original if already live), and set active version
      updatedGame = gvDb.updateGame(submission.gameId, {
        status: 'PUBLISHED',
        publishedAt: existingGame?.status === 'PUBLISHED' ? (existingGame.publishedAt || now) : now,
        currentVersionId: submission.versionId,
      });

      gvDb.resolveOpenChangeRequestsForGame(submission.gameId, params.id);

      // 4. Audit Log
      gvDb.logAudit({
        actorId: user.userId,
        actorName: user.name,
        action: 'APPROVE_GAME',
        targetType: 'GAME_SUBMISSION',
        targetId: submission.id,
        details: {
          gameId: submission.gameId,
          versionId: submission.versionId,
          gameTitle: submission.gameTitle,
          notes,
        },
        ipAddress: '127.0.0.1',
      });
    } else if (decision === 'UNPAUSE') {
      const existingGame = gvDb.getGameById(submission.gameId);
      if (!existingGame) {
        return NextResponse.json(
          { success: false, error: 'Game record not found.' },
          { status: 404 }
        );
      }
      if (existingGame.status === 'REJECTED' || submission.status === 'REJECTED') {
        return NextResponse.json(
          {
            success: false,
            error:
              'Rejected games cannot be unpaused directly. The developer must upload a new game build archive first.',
          },
          { status: 400 }
        );
      }

      updatedSubmission = gvDb.updateSubmissionStatus(params.id, 'APPROVED', {
        reviewedBy: user.name || 'System Moderator',
        manualNotes:
          notes ||
          submission.manualNotes ||
          'Unpaused by Admin and restored live to the Player website.',
        isPublishPaused: false,
      });

      const targetLiveVersionId =
        existingGame.currentVersionId || submission.versionId;
      updatedVersion = gvDb.updateVersion(targetLiveVersionId, {
        status: 'PUBLISHED',
        publishedAt: now,
      });
      if (submission.versionId && submission.versionId !== targetLiveVersionId) {
        gvDb.updateVersion(submission.versionId, {
          status: 'PUBLISHED',
          publishedAt: now,
        });
      }

      updatedGame = gvDb.updateGame(submission.gameId, {
        status: 'PUBLISHED',
        publishedAt: existingGame.publishedAt || now,
        currentVersionId: targetLiveVersionId,
      });

      gvDb.resolveOpenChangeRequestsForGame(submission.gameId, params.id);

      gvDb.logAudit({
        actorId: user.userId,
        actorName: user.name,
        action: 'ADMIN_UNPAUSE_GAME',
        targetType: 'GAME_SUBMISSION',
        targetId: submission.id,
        details: {
          gameId: submission.gameId,
          versionId: targetLiveVersionId,
          gameTitle: submission.gameTitle,
          notes,
        },
        ipAddress: '127.0.0.1',
      });
    } else if (decision === 'REQUEST_CHANGES') {
      const whyToChange = String(changeReason || bodyReason || '').trim();
      const whatToChange = String(
        changeDetails || notes || (pausePublish || unpublishOnRequest ? whyToChange : '')
      ).trim();
      if (!whatToChange) {
        return NextResponse.json(
          { success: false, error: 'Please specify what needs to be changed in the game.' },
          { status: 400 }
        );
      }

      const combinedNotes =
        whyToChange && whatToChange !== whyToChange
          ? `Change: ${whatToChange}\nReason: ${whyToChange}`
          : whatToChange;
      const existingGame = gvDb.getGameById(submission.gameId);
      const isAlreadyPublishedLive = existingGame?.status === 'PUBLISHED';
      const shouldPausePublish = Boolean(pausePublish || unpublishOnRequest);

      // 1. Update Submission with actionable change feedback + reason
      updatedSubmission = gvDb.updateSubmissionStatus(params.id, 'CHANGES_REQUESTED', {
        reviewedBy: user.name || 'System Moderator',
        manualNotes: combinedNotes,
        changeRequested: whatToChange,
        changeReason: whyToChange || undefined,
        isPublishPaused: shouldPausePublish,
      });

      // 2. If Admin selected Pause Publish -> immediately pause/unpublish game from Player Website;
      //    otherwise keep an already-PUBLISHED game live while developer completes requested changes.
      if (shouldPausePublish) {
        updatedVersion = gvDb.updateVersion(submission.versionId, {
          status: 'CHANGES_REQUESTED',
        });
        updatedGame = gvDb.updateGame(submission.gameId, {
          status: 'UNPUBLISHED',
        });
      } else if (isAlreadyPublishedLive) {
        if (existingGame?.currentVersionId !== submission.versionId) {
          updatedVersion = gvDb.updateVersion(submission.versionId, {
            status: 'CHANGES_REQUESTED',
          });
        } else {
          updatedVersion = gvDb.getVersionById(submission.versionId);
        }
        updatedGame = existingGame;
      } else {
        updatedVersion = gvDb.updateVersion(submission.versionId, {
          status: 'CHANGES_REQUESTED',
        });
        updatedGame = gvDb.updateGame(submission.gameId, {
          status: 'CHANGES_REQUESTED',
        });
      }

      // 3. Audit Log
      gvDb.logAudit({
        actorId: user.userId,
        actorName: user.name,
        action: shouldPausePublish ? 'PAUSE_PUBLISH_AND_REQUEST_CHANGES' : 'REQUEST_CHANGES_GAME',
        targetType: 'GAME_SUBMISSION',
        targetId: submission.id,
        details: {
          gameId: submission.gameId,
          versionId: submission.versionId,
          changeRequested: whatToChange,
          changeReason: whyToChange,
          pausedFromPlayerSite: shouldPausePublish,
        },
        ipAddress: '127.0.0.1',
      });
    } else if (decision === 'REJECT') {
      const whatToChange = String(changeDetails || '').trim();
      const whyToChange = String(changeReason || bodyReason || '').trim();
      const structuredNotes =
        whatToChange && whyToChange
          ? `Change: ${whatToChange}\nReason: ${whyToChange}`
          : whatToChange || whyToChange || notes;
      const reason = String(rejectionReason || structuredNotes || '').trim();
      if (!reason) {
        return NextResponse.json(
          { success: false, error: 'A clear rejection reason must be provided.' },
          { status: 400 }
        );
      }

      // 1. Update Submission
      updatedSubmission = gvDb.updateSubmissionStatus(params.id, 'REJECTED', {
        reviewedBy: user.name || 'System Moderator',
        rejectionReason: reason,
        manualNotes: structuredNotes ? String(structuredNotes) : undefined,
        changeRequested: whatToChange || undefined,
        changeReason: whyToChange || undefined,
        isPublishPaused: false,
      });

      // 2. Update candidate Version status; reject entire game directly when requested or when active live version rejected
      updatedVersion = gvDb.updateVersion(submission.versionId, {
        status: 'REJECTED',
      });
      const existingGame = gvDb.getGameById(submission.gameId);
      const hasDifferentLiveVersion = Boolean(
        existingGame &&
          existingGame.status === 'PUBLISHED' &&
          existingGame.currentVersionId &&
          existingGame.currentVersionId !== submission.versionId
      );
      updatedGame =
        !directRejectGame && hasDifferentLiveVersion
          ? existingGame
          : gvDb.updateGame(submission.gameId, {
              status: 'REJECTED',
            });

      // 3. Audit Log
      gvDb.logAudit({
        actorId: user.userId,
        actorName: user.name,
        action: 'REJECT_GAME',
        targetType: 'GAME_SUBMISSION',
        targetId: submission.id,
        details: {
          gameId: submission.gameId,
          versionId: submission.versionId,
          reason,
        },
        ipAddress: '127.0.0.1',
      });
    } else if (decision === 'QUARANTINE') {
      const reason = quarantineReason || rejectionReason || notes;
      if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
        return NextResponse.json(
          { success: false, error: 'A specific reason (minimum 5 chars) is required to quarantine this build.' },
          { status: 400 }
        );
      }

      // 1. Mark version as QUARANTINED
      updatedVersion = gvDb.updateVersion(submission.versionId, {
        status: 'QUARANTINED',
      });

      // 2. Mark submission as REJECTED with quarantine notes
      updatedSubmission = gvDb.updateSubmissionStatus(params.id, 'REJECTED', {
        reviewedBy: user.name || 'Security Moderator',
        rejectionReason: `[QUARANTINED]: ${reason}`,
        manualNotes: notes,
      });

      // 3. Check if quarantined version is the currently active live version
      const game = gvDb.getGameById(submission.gameId);
      if (game && game.currentVersionId === submission.versionId) {
        // Find latest safe approved or published version
        const versions = gvDb.getVersionsByGameId(submission.gameId);
        const safeVersion = versions
          .filter((v) => v.id !== submission.versionId && (v.status === 'PUBLISHED' || v.status === 'APPROVED'))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];

        if (safeVersion) {
          // Emergency rollback to previous safe version
          updatedGame = gvDb.updateGame(submission.gameId, {
            currentVersionId: safeVersion.id,
            status: 'PUBLISHED',
          });

          gvDb.recordRollback({
            gameId: submission.gameId,
            fromVersionId: submission.versionId,
            toVersionId: safeVersion.id,
            fromVersionNumber: updatedVersion?.versionNumber || 'quarantined',
            toVersionNumber: safeVersion.versionNumber,
            reason: `[AUTOMATIC EMERGENCY ROLLBACK] Quarantined build: ${reason}`,
            performedBy: user.userId,
            performedByName: user.name || 'Security Admin',
          });
        } else {
          // No prior safe build exists, suspend the entire game
          updatedGame = gvDb.updateGame(submission.gameId, {
            status: 'SUSPENDED',
          });
        }
      } else {
        updatedGame = game;
      }

      // 4. Audit Log
      gvDb.logAudit({
        actorId: user.userId,
        actorName: user.name,
        action: 'QUARANTINE_GAME_BUILD',
        targetType: 'GAME_BUILD',
        targetId: submission.versionId,
        details: {
          gameId: submission.gameId,
          versionId: submission.versionId,
          reason,
          revertedToVersionId: updatedGame?.currentVersionId,
        },
        ipAddress: '127.0.0.1',
      });
    } else if (decision === 'ADMIN_ROLLBACK') {
      if (!targetVersionId) {
        return NextResponse.json(
          { success: false, error: 'targetVersionId is required for admin rollback.' },
          { status: 400 }
        );
      }

      const targetVer = gvDb.getVersionById(targetVersionId);
      if (!targetVer || targetVer.gameId !== submission.gameId) {
        return NextResponse.json(
          { success: false, error: 'Target rollback version not found for this game.' },
          { status: 404 }
        );
      }
      if (targetVer.status === 'QUARANTINED') {
        return NextResponse.json(
          { success: false, error: 'Cannot roll back to a quarantined build version.' },
          { status: 400 }
        );
      }

      const reason = notes || rejectionReason || 'Operational admin override rollback.';
      const currentGame = gvDb.getGameById(submission.gameId);
      const fromVerId = currentGame?.currentVersionId || submission.versionId;
      const fromVer = gvDb.getVersionById(fromVerId);

      updatedGame = gvDb.updateGame(submission.gameId, {
        currentVersionId: targetVer.id,
        status: 'PUBLISHED',
      });

      gvDb.recordRollback({
        gameId: submission.gameId,
        fromVersionId: fromVerId,
        toVersionId: targetVer.id,
        fromVersionNumber: fromVer?.versionNumber || 'unknown',
        toVersionNumber: targetVer.versionNumber,
        reason: `[ADMIN OVERRIDE] ${reason}`,
        performedBy: user.userId,
        performedByName: user.name || 'System Admin',
      });

      gvDb.logAudit({
        actorId: user.userId,
        actorName: user.name,
        action: 'ADMIN_ROLLBACK_VERSION',
        targetType: 'GAME_VERSION',
        targetId: targetVer.id,
        details: {
          gameId: submission.gameId,
          fromVersionId: fromVerId,
          toVersionId: targetVer.id,
          reason,
        },
        ipAddress: '127.0.0.1',
      });

      updatedVersion = targetVer;
      updatedSubmission = submission;
    }

    return NextResponse.json({
      success: true,
      message: `Submission successfully updated with decision: ${decision}`,
      submission: updatedSubmission,
      game: updatedGame,
      version: updatedVersion,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Review processing failed.' },
      { status: 500 }
    );
  }
}
