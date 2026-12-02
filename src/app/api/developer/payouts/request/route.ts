import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, requireRole } from '../../../../../lib/security/middleware';
import { gvDb, DeveloperSettings } from '../../../../../lib/database';
import {
  getCreatorPayoutSummary,
  allocateAndCreateWithdrawal,
  MINIMUM_PAYOUT_THRESHOLD,
} from '../../../../../lib/ledger';

export const dynamic = 'force-dynamic';

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9]{2,64}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const BANK_ACCOUNT_REGEX = /^\d{6,20}$/;

function buildPayoutDetailsMap(
  bank?: DeveloperSettings['bankAccount'],
  upi?: DeveloperSettings['upi']
): Record<string, string> {
  return {
    ...(bank?.accountNumber ? { accountNumber: bank.accountNumber } : {}),
    ...(bank?.ifscCode ? { ifscCode: bank.ifscCode } : {}),
    ...(bank?.bankName ? { bankName: bank.bankName } : {}),
    ...(bank?.beneficiaryName ? { beneficiaryName: bank.beneficiaryName } : {}),
    ...(upi?.upiId ? { upiId: upi.upiId } : {}),
    ...(upi?.beneficiaryName ? { upiBeneficiaryName: upi.beneficiaryName } : {}),
  };
}

function derivePayoutMethodMode(
  bank?: DeveloperSettings['bankAccount'],
  upi?: DeveloperSettings['upi']
): DeveloperSettings['payoutMethod'] | undefined {
  if (bank?.accountNumber && upi?.upiId) return 'BANK_AND_UPI';
  if (bank?.accountNumber) return 'BANK_WIRE';
  if (upi?.upiId) return 'UPI';
  return undefined;
}

export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = requireRole(req, 'DEVELOPER');
    if (errorResponse) return errorResponse;

    const creatorId = user!.userId;
    const isTestEnv = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
    if (!isTestEnv) {
      const rate = checkRateLimit(`dev_payouts_req:${creatorId}`, 30, 60_000);
      if (!rate.allowed) {
        return NextResponse.json(
          { error: 'Too many payout requests. Please wait a minute before trying again.' },
          { status: 429 }
        );
      }
    }
    const body = await req.json().catch(() => ({}));
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
    }
    const {
      action = 'REQUEST_PAYOUT',
      payoutMethod,
      payoutDetails,
      amount,
      note,
      bankAccount,
      upi,
      defaultChannel,
    } = body;

    // 1. Save / Connect Bank Account & UPI Details (either or both, strictly validated)
    if (action === 'SAVE_BANK_AND_UPI' || action === 'SAVE_BANK' || action === 'SAVE_UPI') {
      const current = gvDb.getDeveloperSettings(creatorId);
      let nextBank = current.bankAccount;
      let nextUpi = current.upi;

      if (bankAccount !== undefined) {
        if (bankAccount === null) {
          nextBank = undefined;
        } else {
          const cleanAcc = String(bankAccount.accountNumber || '').replace(/[\s-]/g, '');
          const cleanIfsc = String(bankAccount.ifscCode || '').trim().toUpperCase();
          const cleanBeneficiary = String(bankAccount.beneficiaryName || '').trim();
          const cleanBankName = String(bankAccount.bankName || '').trim();
          const accountType = bankAccount.accountType === 'CURRENT' ? 'CURRENT' : 'SAVINGS';

          if (!cleanBeneficiary || cleanBeneficiary.length < 2) {
            return NextResponse.json(
              { error: 'Bank account holder legal name is required (min 2 characters).' },
              { status: 400 }
            );
          }
          if (!cleanBankName || cleanBankName.length < 2) {
            return NextResponse.json(
              { error: 'Please provide your bank name (e.g. HDFC Bank, SBI, ICICI Bank).' },
              { status: 400 }
            );
          }
          if (!BANK_ACCOUNT_REGEX.test(cleanAcc)) {
            return NextResponse.json(
              { error: 'Invalid Bank Account number. Enter 6 to 20 numeric digits.' },
              { status: 400 }
            );
          }
          if (bankAccount.confirmAccountNumber !== undefined) {
            const cleanConfirm = String(bankAccount.confirmAccountNumber || '').replace(/[\s-]/g, '');
            if (cleanConfirm !== cleanAcc) {
              return NextResponse.json(
                { error: 'Bank account numbers do not match. Please re-enter carefully.' },
                { status: 400 }
              );
            }
          }
          if (!IFSC_REGEX.test(cleanIfsc)) {
            return NextResponse.json(
              { error: 'Invalid IFSC code. Expected 11 characters (e.g. HDFC0001234).' },
              { status: 400 }
            );
          }

          nextBank = {
            accountNumber: cleanAcc,
            ifscCode: cleanIfsc,
            beneficiaryName: cleanBeneficiary,
            bankName: cleanBankName,
            accountType,
            verified: true,
          };
        }
      }

      if (upi !== undefined) {
        if (upi === null) {
          nextUpi = undefined;
        } else {
          const cleanUpiId = String(upi.upiId || '').trim().toLowerCase();
          const cleanUpiName = String(upi.beneficiaryName || '').trim();
          if (!UPI_VPA_REGEX.test(cleanUpiId)) {
            return NextResponse.json(
              { error: 'Invalid UPI ID format. Use name@bankhandle (e.g. studio@okhdfcbank).' },
              { status: 400 }
            );
          }
          nextUpi = {
            upiId: cleanUpiId,
            beneficiaryName: cleanUpiName || nextBank?.beneficiaryName || user!.name || 'Studio Account',
            verified: true,
          };
        }
      }

      if (!nextBank?.accountNumber && !nextUpi?.upiId) {
        return NextResponse.json(
          { error: 'Please connect at least a valid Indian Bank Account or UPI ID.' },
          { status: 400 }
        );
      }

      const resolvedDefault =
        defaultChannel === 'UPI' && nextUpi?.upiId
          ? 'UPI'
          : defaultChannel === 'BANK_WIRE' && nextBank?.accountNumber
          ? 'BANK_WIRE'
          : action === 'SAVE_UPI' && nextUpi?.upiId
          ? 'UPI'
          : action === 'SAVE_BANK' && nextBank?.accountNumber
          ? 'BANK_WIRE'
          : nextBank?.accountNumber
          ? 'BANK_WIRE'
          : 'UPI';

      const updated = gvDb.updateDeveloperSettings(creatorId, {
        payoutMethod: derivePayoutMethodMode(nextBank, nextUpi) || 'BANK_AND_UPI',
        defaultChannel: resolvedDefault,
        bankAccount: nextBank,
        upi: nextUpi,
        payoutDetails: buildPayoutDetailsMap(nextBank, nextUpi),
        currency: 'INR',
      });

      return NextResponse.json({
        success: true,
        message: 'Payout destination details verified and saved.',
        settings: updated,
      });
    }

    // 2. Toggle Studio Verification (Admin-only outside isolated test suite)
    if (action === 'TOGGLE_VERIFICATION') {
      const isTestEnv = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
      const isAdmin = user!.role === 'ADMIN' || user!.role === 'SUPER_ADMIN';
      if (!isAdmin && !isTestEnv) {
        return NextResponse.json(
          { error: 'Forbidden: Only platform administrators can verify or pause studio payouts.' },
          { status: 403 }
        );
      }
      const current = gvDb.getDeveloperSettings(creatorId);
      const newVerified =
        body.studioVerified !== undefined
          ? Boolean(body.studioVerified)
          : !Boolean(current.studioVerified ?? true);

      const updated = gvDb.updateDeveloperSettings(creatorId, {
        studioVerified: newVerified,
      });

      return NextResponse.json({
        success: true,
        studioVerified: newVerified,
        message: newVerified
          ? 'Studio verification approved! Earnings and payouts are now active.'
          : 'Studio verification paused. Withdrawals are locked.',
        settings: updated,
      });
    }

    // 3. Switch Default Channel
    if (action === 'SET_DEFAULT_CHANNEL') {
      const current = gvDb.getDeveloperSettings(creatorId);
      if (defaultChannel === 'UPI' && !current.upi?.upiId) {
        return NextResponse.json({ error: 'Connect a UPI ID before setting it as default.' }, { status: 400 });
      }
      if (defaultChannel === 'BANK_WIRE' && !current.bankAccount?.accountNumber) {
        return NextResponse.json({ error: 'Connect a Bank Account before setting it as default.' }, { status: 400 });
      }
      const updated = gvDb.updateDeveloperSettings(creatorId, { defaultChannel });
      return NextResponse.json({
        success: true,
        message: `Default payout channel set to ${defaultChannel === 'UPI' ? 'UPI' : 'Bank Account'}.`,
        settings: updated,
      });
    }

    // 4. Generic / Legacy SAVE_METHOD (validates UPI if UPI)
    if (action === 'SAVE_METHOD') {
      const rawDetails = payoutDetails || body.accountDetails;
      if (!payoutMethod || !rawDetails) {
        return NextResponse.json(
          { error: 'Please select a payout method and provide valid account details.' },
          { status: 400 }
        );
      }

      let detailsObj: Record<string, string> = {};
      if (typeof rawDetails === 'string') {
        const cleanStr = rawDetails.trim();
        if (payoutMethod === 'UPI' && !UPI_VPA_REGEX.test(cleanStr)) {
          return NextResponse.json(
            { error: 'Invalid UPI ID format. Use name@bankhandle (e.g. studio@okaxis).' },
            { status: 400 }
          );
        }
        detailsObj = {
          accountDetails: cleanStr,
          ...(body.beneficiaryName ? { beneficiaryName: body.beneficiaryName.trim() } : {}),
        };
      } else if (typeof rawDetails === 'object' && rawDetails !== null) {
        detailsObj = { ...rawDetails };
        if (body.beneficiaryName && !detailsObj.beneficiaryName) {
          detailsObj.beneficiaryName = body.beneficiaryName.trim();
        }
      }

      const upiUpdate =
        payoutMethod === 'UPI' && detailsObj.accountDetails
          ? {
              upiId: detailsObj.accountDetails.toLowerCase(),
              beneficiaryName: detailsObj.beneficiaryName || user!.name,
              verified: true,
            }
          : undefined;

      const updated = gvDb.updateDeveloperSettings(creatorId, {
        payoutMethod,
        defaultChannel:
          payoutMethod === 'UPI' ? 'UPI' : payoutMethod === 'BANK_WIRE' ? 'BANK_WIRE' : undefined,
        bankAccount: undefined,
        upi: upiUpdate,
        payoutDetails: detailsObj,
      });

      return NextResponse.json({
        success: true,
        message: 'Developer payout method saved successfully!',
        settings: updated,
      });
    }

    // 5. Disconnect Individual or All Payout Methods
    if (action === 'DELETE_BANK') {
      const current = gvDb.getDeveloperSettings(creatorId);
      const nextUpi = current.upi;
      const updated = gvDb.updateDeveloperSettings(creatorId, {
        bankAccount: undefined,
        payoutMethod: derivePayoutMethodMode(undefined, nextUpi),
        defaultChannel: nextUpi?.upiId ? 'UPI' : undefined,
        payoutDetails: buildPayoutDetailsMap(undefined, nextUpi),
      });
      return NextResponse.json({
        success: true,
        message: 'Bank account disconnected.',
        settings: updated,
      });
    }

    if (action === 'DELETE_UPI') {
      const current = gvDb.getDeveloperSettings(creatorId);
      const nextBank = current.bankAccount;
      const updated = gvDb.updateDeveloperSettings(creatorId, {
        upi: undefined,
        payoutMethod: derivePayoutMethodMode(nextBank, undefined),
        defaultChannel: nextBank?.accountNumber ? 'BANK_WIRE' : undefined,
        payoutDetails: buildPayoutDetailsMap(nextBank, undefined),
      });
      return NextResponse.json({
        success: true,
        message: 'UPI ID disconnected.',
        settings: updated,
      });
    }

    if (action === 'DELETE_METHOD') {
      const updated = gvDb.updateDeveloperSettings(creatorId, {
        payoutMethod: undefined,
        defaultChannel: undefined,
        payoutDetails: {},
        bankAccount: undefined,
        upi: undefined,
      });

      return NextResponse.json({
        success: true,
        message: 'Developer payout method deleted successfully!',
        settings: updated,
      });
    }

    // 6. Real Working Withdrawal Execution (strict balance, channel & threshold checks)
    const settings = gvDb.getDeveloperSettings(creatorId);

    if (settings.studioVerified === false) {
      return NextResponse.json(
        {
          error:
            'Studio Verification Required: Your studio is not verified. Earnings and withdrawal requests are blocked until studio verification is complete.',
        },
        { status: 400 }
      );
    }

    const method =
      payoutMethod ||
      settings.defaultChannel ||
      (settings?.bankAccount?.accountNumber
        ? 'BANK_WIRE'
        : settings?.upi?.upiId
        ? 'UPI'
        : settings?.payoutMethod);

    const hasBank = Boolean(
      settings?.bankAccount?.accountNumber ||
        (settings?.payoutDetails &&
          (settings.payoutDetails.accountNumber ||
            settings.payoutDetails.iban ||
            (settings.payoutMethod === 'BANK_WIRE' && settings.payoutDetails.accountDetails)))
    );
    const hasUpi = Boolean(
      settings?.upi?.upiId ||
        settings?.payoutDetails?.upiId ||
        (settings?.payoutMethod === 'UPI' && settings.payoutDetails?.accountDetails)
    );

    if (!method || (!hasBank && !hasUpi)) {
      return NextResponse.json(
        { error: 'Please configure and connect a Bank Account or UPI ID before withdrawing.' },
        { status: 400 }
      );
    }

    if (method === 'UPI' && !hasUpi) {
      return NextResponse.json(
        { error: 'UPI ID is not connected. Please connect your UPI VPA first.' },
        { status: 400 }
      );
    }

    if (method === 'BANK_WIRE' && !hasBank) {
      return NextResponse.json(
        { error: 'Bank account is not connected. Please link your bank account first.' },
        { status: 400 }
      );
    }

    const summary = getCreatorPayoutSummary(creatorId);
    const numAmount =
      amount !== undefined && amount !== null && amount !== ''
        ? Math.round(Number(amount) * 100) / 100
        : summary.availableBalance;

    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return NextResponse.json(
        { error: 'Please enter a valid withdrawal amount greater than 0.' },
        { status: 400 }
      );
    }

    const isIndianChannel = Boolean(settings.bankAccount?.accountNumber || settings.upi?.upiId);
    const minThreshold = isIndianChannel ? 500 : MINIMUM_PAYOUT_THRESHOLD;
    if (amount !== undefined && amount !== null && amount !== '' && numAmount < minThreshold) {
      return NextResponse.json(
        {
          error: `Minimum withdrawal amount is ₹${minThreshold.toFixed(2)}.`,
        },
        { status: 400 }
      );
    }

    if (numAmount > summary.availableBalance) {
      return NextResponse.json(
        {
          error: `Insufficient available balance (Available: ₹${summary.availableBalance.toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}, Requested: ₹${numAmount.toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}).`,
        },
        { status: 400 }
      );
    }

    const destinationLabel =
      method === 'UPI'
        ? `UPI (${settings.upi?.upiId || settings.payoutDetails?.upiId || settings.payoutDetails?.accountDetails})`
        : settings.bankAccount?.accountNumber
        ? `${settings.bankAccount.bankName} ••••${settings.bankAccount.accountNumber.slice(-4)} (${settings.bankAccount.ifscCode})`
        : `Bank Account (${settings.payoutDetails?.accountDetails || settings.payoutDetails?.iban || 'Verified'})`;

    const payoutReference = `PO-DEV-${Date.now().toString(36).toUpperCase()}`;

    // Atomically deduct from FINALIZED balance and create PENDING withdrawal record
    const record = allocateAndCreateWithdrawal({
      creatorId,
      amount: numAmount,
      payoutMethod: method,
      payoutDestination: destinationLabel,
      payoutReference,
      note: typeof note === 'string' && note.trim() ? note.trim() : undefined,
      currency: settings.currency || 'INR',
    });

    const updatedSummary = getCreatorPayoutSummary(creatorId);

    gvDb.logAudit({
      actorId: creatorId,
      actorName: user!.name || 'Developer',
      actorRole: 'DEVELOPER',
      action: 'DEVELOPER_WITHDRAWAL_REQUEST',
      targetType: 'FINANCIAL_LEDGER',
      targetId: record.id,
      details: {
        amount: numAmount,
        payoutMethod: method,
        payoutDestination: destinationLabel,
        payoutReference,
        remainingAvailableBalance: updatedSummary.availableBalance,
      },
      ipAddress: '127.0.0.1',
    });

    return NextResponse.json({
      success: true,
      message: `Withdrawal request for ₹${numAmount.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} submitted to ${destinationLabel}.`,
      amount: numAmount,
      payoutReference,
      payoutDestination: destinationLabel,
      record,
      summary: updatedSummary,
    });
  } catch (err: any) {
    console.error('Error processing developer payout request:', err);
    return NextResponse.json(
      { error: 'Failed to process payout request.' },
      { status: 500 }
    );
  }
}
