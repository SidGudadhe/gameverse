import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/security/middleware';
import { isSafePathSegment } from '@/lib/security';
import { sanitizePlainText } from '@/lib/community';
import {
  listPlatformSnapshots,
  createPlatformSnapshot,
  executeDisasterRecoveryDrill,
  restorePlatformSnapshot,
} from '@/lib/backup';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { errorResponse } = requireRole(req, 'ADMIN');
    if (errorResponse) return errorResponse;

    const snapshots = await listPlatformSnapshots();

    return NextResponse.json({
      success: true,
      snapshots,
      totalSnapshots: snapshots.length,
      latestSnapshot: snapshots[0] || null,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to retrieve disaster recovery metadata.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { errorResponse } = requireRole(req, 'ADMIN');
    if (errorResponse) return errorResponse;

    let body: Record<string, any> = {};
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
      }
      body = parsed;
    } catch {
      // Body may be empty for default drill action
    }

    const action = typeof body.action === 'string' ? body.action : 'drill';
    if (!['snapshot', 'restore', 'drill'].includes(action)) {
      return NextResponse.json(
        { success: false, error: 'Invalid disaster recovery action. Use snapshot, restore, or drill.' },
        { status: 400 }
      );
    }

    if (action === 'snapshot') {
      const cleanLabel = body.label !== undefined ? sanitizePlainText(body.label, 80) : undefined;
      const snapshot = await createPlatformSnapshot(cleanLabel);
      return NextResponse.json({
        success: true,
        message: 'Platform backup snapshot created with SHA-256 seal.',
        snapshot,
      });
    }

    if (action === 'restore') {
      if (!body.snapshotId || typeof body.snapshotId !== 'string') {
        return NextResponse.json(
          { success: false, error: 'snapshotId is required for restore operation.' },
          { status: 400 }
        );
      }
      if (!isSafePathSegment(body.snapshotId, /^[a-zA-Z0-9_-]+$/)) {
        return NextResponse.json(
          { success: false, error: 'Invalid snapshotId format.' },
          { status: 400 }
        );
      }
      const restoreResult = await restorePlatformSnapshot(body.snapshotId);
      return NextResponse.json({
        success: true,
        message: `Platform successfully restored from snapshot ${body.snapshotId}`,
        result: restoreResult,
      });
    }

    // Default action: execute full Disaster Recovery drill
    const drillResult = await executeDisasterRecoveryDrill();
    return NextResponse.json({
      success: drillResult.success,
      message: 'Disaster recovery catastrophe simulation and restore drill completed.',
      result: drillResult,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Disaster recovery operation failed.' },
      { status: 500 }
    );
  }
}
