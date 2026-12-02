import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '../../../../../lib/security/middleware';
import { sanitizePlainText } from '../../../../../lib/community';
import {
  generateMonthlySettlement,
  disbursePayoutBatch,
  rejectWithdrawalAndRefund,
} from '../../../../../lib/ledger';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { errorResponse } = requireRole(req, 'ADMIN');
    if (errorResponse) return errorResponse;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
    }
    const { action, period, recordIds, payoutReference } = body as Record<string, any>;

    if (action === 'FINALIZE_PERIOD') {
      const cleanPeriod = sanitizePlainText(period, 40);
      if (!cleanPeriod) {
        return NextResponse.json(
          { error: 'Period is required for monthly settlement.' },
          { status: 400 }
        );
      }
      const result = generateMonthlySettlement(cleanPeriod);
      return NextResponse.json({
        success: true,
        action: 'FINALIZE_PERIOD',
        period: cleanPeriod,
        settledCount: result.settledCount,
        totalSettledAmount: result.totalSettledAmount,
      });
    }

    if (action === 'DISBURSE_BATCH') {
      if (
        !Array.isArray(recordIds) ||
        recordIds.length === 0 ||
        !recordIds.every((id) => typeof id === 'string' && id.trim().length > 0)
      ) {
        return NextResponse.json(
          { error: 'recordIds array of valid IDs is required to disburse batch.' },
          { status: 400 }
        );
      }
      const cleanRef = sanitizePlainText(payoutReference, 80);
      const ref = cleanRef || `batch_${Date.now()}`;
      const result = disbursePayoutBatch(recordIds, ref);
      return NextResponse.json({
        success: true,
        action: 'DISBURSE_BATCH',
        recordsUpdated: result.recordsUpdated,
        disbursedAmount: result.disbursedAmount,
        payoutReference: ref,
      });
    }

    if (action === 'REJECT_WITHDRAWAL') {
      const { recordId, reason, rejectionReason } = body as Record<string, any>;
      if (!recordId || typeof recordId !== 'string') {
        return NextResponse.json({ error: 'recordId is required.' }, { status: 400 });
      }
      const cleanReason =
        sanitizePlainText(reason || rejectionReason, 300) ||
        'Declined during bank / UPI verification.';
      const res = rejectWithdrawalAndRefund(recordId, cleanReason);
      if (!res.success) {
        return NextResponse.json({ error: res.error }, { status: 400 });
      }
      return NextResponse.json({
        success: true,
        action: 'REJECT_WITHDRAWAL',
        refundedAmount: res.refundedAmount,
      });
    }

    return NextResponse.json(
      { error: 'Invalid action. Must be FINALIZE_PERIOD, DISBURSE_BATCH, or REJECT_WITHDRAWAL.' },
      { status: 400 }
    );
  } catch (err: any) {
    console.error('Error in admin finance settle action:', err);
    return NextResponse.json(
      { error: 'Settlement action failed.' },
      { status: 500 }
    );
  }
}
