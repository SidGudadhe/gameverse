import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/security/middleware';
import { gvDb } from '@/lib/database';
import { verifyAuditTrailIntegrity } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = requireRole(req, 'ADMIN');
    if (errorResponse) return errorResponse;

    const url = new URL(req.url);
    const rawAction = url.searchParams.get('action') || '';
    const rawSearch = url.searchParams.get('search') || '';
    const action = rawAction.trim().slice(0, 80) || undefined;
    const search = rawSearch.trim().slice(0, 100) || undefined;
    const parsedLimit = Number.parseInt(url.searchParams.get('limit') || '100', 10);
    const limit = Number.isFinite(parsedLimit) && parsedLimit >= 1 ? Math.min(parsedLimit, 500) : 100;

    const logs = gvDb.getAuditLogs(limit, { action, search });
    const integrity = verifyAuditTrailIntegrity();

    return NextResponse.json({
      success: true,
      logs,
      total: logs.length,
      integrity,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to retrieve audit logs.' },
      { status: 500 }
    );
  }
}
