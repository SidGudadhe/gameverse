import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/security/middleware';
import { queryAdminDevelopersList } from '@/lib/admin-developers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = requireRole(req, 'MODERATOR');
    if (errorResponse) return errorResponse;
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const url = new URL(req.url);
    const search = (url.searchParams.get('search') || '').trim().slice(0, 100);
    const filter = (url.searchParams.get('filter') || 'ALL').trim().slice(0, 40);

    const { metrics, developers } = queryAdminDevelopersList({ search, filter });

    return NextResponse.json({
      success: true,
      metrics,
      developers,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to fetch developer directory.' },
      { status: 500 }
    );
  }
}
