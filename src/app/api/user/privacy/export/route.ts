import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, requireAuth } from '@/lib/security/middleware';
import { exportUserData } from '@/lib/privacy';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = requireAuth(req);
    if (errorResponse) return errorResponse;

    const rate = checkRateLimit(`privacy_export:${user!.userId}`, 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many data export requests. Please wait a minute before trying again.' },
        { status: 429, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const dataPackage = exportUserData(user!.userId);

    const filename = `gameverse-privacy-export-${user!.userId.replace(/[^a-zA-Z0-9_-]/g, '')}.json`;
    const jsonString = JSON.stringify(dataPackage, null, 2);

    return new NextResponse(jsonString, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        Pragma: 'no-cache',
      },
    });
  } catch (err: any) {
    if (typeof err?.message === 'string' && err.message.includes('not found')) {
      return NextResponse.json({ success: false, error: 'Account not found.' }, { status: 404 });
    }
    return NextResponse.json(
      { success: false, error: 'Failed to export personal data archive.' },
      { status: 500 }
    );
  }
}
