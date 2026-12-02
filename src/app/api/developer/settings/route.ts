import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/security/middleware';
import { sanitizePlainText } from '@/lib/community';
import { gvDb } from '@/lib/database';

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export async function GET(req: NextRequest) {
  const { user, errorResponse } = requireRole(req, 'DEVELOPER');
  if (errorResponse) return errorResponse;

  const settings = gvDb.getDeveloperSettings(user!.userId);
  return NextResponse.json({ success: true, data: settings });
}

export async function PUT(req: NextRequest) {
  const { user, errorResponse } = requireRole(req, 'DEVELOPER');
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
    }
    const {
      payoutMethod,
      payoutDetails,
      notifyOnQaUpdate,
      notifyOnPayout,
      notifyOnPlayerReport,
    } = body as Record<string, any>;

    const updates: Record<string, any> = {};

    if (payoutMethod !== undefined) {
      if (payoutMethod !== 'BANK_WIRE' && payoutMethod !== 'UPI') {
        return NextResponse.json(
          { success: false, error: 'Unsupported payoutMethod. Use BANK_WIRE or UPI.' },
          { status: 400 }
        );
      }
      updates.payoutMethod = payoutMethod;
    }

    if (payoutDetails !== undefined) {
      if (!payoutDetails || typeof payoutDetails !== 'object' || Array.isArray(payoutDetails)) {
        return NextResponse.json({ success: false, error: 'Invalid payoutDetails object.' }, { status: 400 });
      }
      const cleanDetails: Record<string, string> = {};
      if (typeof payoutDetails.upiId === 'string' && payoutDetails.upiId.trim()) {
        const cleanUpi = payoutDetails.upiId.trim().toLowerCase();
        if (!UPI_VPA_REGEX.test(cleanUpi)) {
          return NextResponse.json({ success: false, error: 'Invalid UPI ID format.' }, { status: 400 });
        }
        cleanDetails.upiId = cleanUpi;
      }
      if (typeof payoutDetails.accountDetails === 'string' && payoutDetails.accountDetails.trim()) {
        cleanDetails.accountDetails = sanitizePlainText(payoutDetails.accountDetails, 120);
      }
      if (typeof payoutDetails.beneficiaryName === 'string' && payoutDetails.beneficiaryName.trim()) {
        cleanDetails.beneficiaryName = sanitizePlainText(payoutDetails.beneficiaryName, 80);
      }
      updates.payoutDetails = cleanDetails;
    }

    if (typeof notifyOnQaUpdate === 'boolean') updates.notifyOnQaUpdate = notifyOnQaUpdate;
    if (typeof notifyOnPayout === 'boolean') updates.notifyOnPayout = notifyOnPayout;
    if (typeof notifyOnPlayerReport === 'boolean') updates.notifyOnPlayerReport = notifyOnPlayerReport;

    const updated = gvDb.updateDeveloperSettings(user!.userId, updates);

    gvDb.logAudit({
      actorId: user!.userId,
      actorName: user!.name,
      action: 'UPDATE_DEVELOPER_SETTINGS',
      targetType: 'DEVELOPER_SETTINGS',
      targetId: updated.id,
      details: { payoutMethod: updates.payoutMethod },
      ipAddress: req.headers.get('x-forwarded-for') || '127.0.0.1',
    });

    return NextResponse.json({
      success: true,
      message: 'Developer settings successfully updated.',
      data: updated,
    });
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to update developer settings.' }, { status: 500 });
  }
}
