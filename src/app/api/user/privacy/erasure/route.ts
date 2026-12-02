import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, requireAuth } from '@/lib/security/middleware';
import { eraseUserData } from '@/lib/privacy';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = requireAuth(req);
    if (errorResponse) return errorResponse;

    const rate = checkRateLimit(`privacy_erasure:${user!.userId}`, 5, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many erasure attempts. Please try again later.' },
        { status: 429, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON payload.' },
        { status: 400 }
      );
    }

    const confirmation =
      typeof (rawBody as any).confirmation === 'string' ? (rawBody as any).confirmation.trim() : '';

    if (confirmation !== 'DELETE' && confirmation !== 'DELETE MY DATA') {
      return NextResponse.json(
        {
          success: false,
          error:
            'Confirmation required: You must submit { "confirmation": "DELETE" } to proceed with irreversible erasure under GDPR/DPDP.',
        },
        { status: 400 }
      );
    }

    const result = eraseUserData(user!.userId, {
      id: user!.userId,
      name: user!.name,
      role: user!.role,
    });

    const response = NextResponse.json(
      {
        success: true,
        message: result.message,
        erasedUserId: result.erasedUserId,
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );

    // Clear all portal session cookies across Player, Developer Studio & Admin Console
    response.cookies.delete('gameverse_session');
    response.cookies.delete('gameverse_developer_session');
    response.cookies.delete('gameverse_admin_session');
    response.cookies.delete('gameverse_finance_session');

    return response;
  } catch (err: any) {
    if (typeof err?.message === 'string' && err.message.includes('not found')) {
      return NextResponse.json({ success: false, error: 'Account to erase was not found.' }, { status: 404 });
    }
    return NextResponse.json(
      { success: false, error: 'Account erasure failed.' },
      { status: 500 }
    );
  }
}
