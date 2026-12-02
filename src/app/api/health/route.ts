import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { gvDb } from '@/lib/database';
import { globalIndexEngine } from '@/lib/performance';
import { verifyAuditTrailIntegrity } from '@/lib/audit';
import { verifyToken } from '@/lib/auth';
import { getRuntimeDataDir } from '@/lib/runtime-paths';

export const dynamic = 'force-dynamic';

function isAuthorizedAdminHealthViewer(req?: NextRequest): boolean {
  if (!req) {
    return true;
  }
  const authHeader = req.headers.get('authorization');
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const adminCookie = req.cookies.get('gameverse_admin_session')?.value;
  const token = bearer || adminCookie;
  if (!token) return false;
  const decoded = verifyToken(token);
  if (!decoded) return false;
  return decoded.role === 'ADMIN' || decoded.role === 'SUPER_ADMIN';
}

export async function GET(): Promise<NextResponse>;
export async function GET(req: NextRequest): Promise<NextResponse>;
export async function GET(req?: NextRequest): Promise<NextResponse> {
  const startTime = Date.now();
  const checks: Record<string, { status: 'UP' | 'DOWN'; latencyMs?: number; details?: any }> = {};

  // 1. Database Check
  try {
    const dbStart = Date.now();
    const gameCount = gvDb.state.games.length;
    const userCount = gvDb.state.users.length;
    checks.database = {
      status: 'UP',
      latencyMs: Date.now() - dbStart,
      details: {
        totalGames: gameCount,
        totalUsers: userCount,
        totalReviews: gvDb.state.reviews.length,
        totalAuditLogs: gvDb.state.auditLogs.length,
      },
    };
  } catch {
    checks.database = { status: 'DOWN', details: 'Database check failed' };
  }

  // 2. In-Memory Index Engine Check (read-only on health GET)
  try {
    const idxStart = Date.now();
    const stats = globalIndexEngine.getIndexStats();
    checks.indexes = {
      status: stats.isBuilt ? 'UP' : 'DOWN',
      latencyMs: Date.now() - idxStart,
      details: stats,
    };
  } catch {
    checks.indexes = { status: 'DOWN', details: 'Index check failed' };
  }

  // 3. Storage Directory & Filesystem Check (redact absolute server directory path)
  try {
    const dataDir = getRuntimeDataDir();
    const exists = fs.existsSync(dataDir);
    checks.storage = {
      status: exists ? 'UP' : 'DOWN',
      details: {
        exists,
      },
    };
  } catch {
    checks.storage = { status: 'DOWN', details: 'Storage check failed' };
  }

  // 4. Security & Audit Trail Integrity
  try {
    const auditStart = Date.now();
    const auditCheck = verifyAuditTrailIntegrity();
    checks.security = {
      status: auditCheck.valid ? 'UP' : 'DOWN',
      latencyMs: Date.now() - auditStart,
      details: {
        auditChainIntact: auditCheck.valid,
        recordsChecked: auditCheck.totalChecked,
      },
    };
  } catch {
    checks.security = { status: 'DOWN', details: 'Audit integrity check failed' };
  }

  const allHealthy = Object.values(checks).every((c) => c.status === 'UP');
  const elapsedTotal = Date.now() - startTime;
  const includeDetails = isAuthorizedAdminHealthViewer(req);

  const payload = includeDetails
    ? {
        status: allHealthy ? 'HEALTHY' : 'DEGRADED',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        responseTimeMs: elapsedTotal,
        checks,
        system: {
          nodeVersion: process.version,
          platform: process.platform,
          uptimeSeconds: Math.round(process.uptime()),
          memoryUsageMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        },
      }
    : {
        status: allHealthy ? 'HEALTHY' : 'DEGRADED',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
      };

  return NextResponse.json(payload, {
    status: allHealthy ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}
