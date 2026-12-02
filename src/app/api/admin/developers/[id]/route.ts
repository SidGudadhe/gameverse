import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/security/middleware';
import { getAdminDeveloperById } from '@/lib/admin-developers';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { user, errorResponse } = requireRole(req, 'MODERATOR');
    if (errorResponse) return errorResponse;
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const developer = getAdminDeveloperById(params.id);
    if (!developer) {
      return NextResponse.json(
        { success: false, error: 'Developer account not found.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      developer,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to fetch developer details.' },
      { status: 500 }
    );
  }
}
