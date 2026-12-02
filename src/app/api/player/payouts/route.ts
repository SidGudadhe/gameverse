import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, requireAuth } from '../../../../lib/security/middleware';
import { gvDb } from '../../../../lib/database';
import { hasUnsafeHtmlOrScheme, sanitizePlainText } from '../../../../lib/community';

export const dynamic = 'force-dynamic';

const VALID_PAYOUT_METHODS = new Set(['UPI', 'BANK_TRANSFER', 'PAYPAL', 'GIFT_CARD']);
const VALID_ACTIONS = new Set(['SAVE_METHOD', 'SET_DEFAULT', 'DELETE_METHOD', 'REQUEST_PAYOUT']);
const UPI_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validatePayoutAccountFormat(method: string, details: string): string | null {
  const trimmed = details.trim();
  if (trimmed.length < 3 || trimmed.length > 160 || hasUnsafeHtmlOrScheme(trimmed)) {
    return 'Please enter valid payout account details between 3 and 160 characters.';
  }
  if (method === 'UPI' && !UPI_REGEX.test(trimmed)) {
    return 'Invalid UPI ID format. Use a valid handle such as name@okaxis or user@upi.';
  }
  if (method === 'PAYPAL' && !EMAIL_REGEX.test(trimmed)) {
    return 'Invalid PayPal email address.';
  }
  if (method === 'BANK_TRANSFER' && trimmed.length < 6) {
    return 'Bank transfer details must include account number and bank/IFSC code.';
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = requireAuth(req);
    if (errorResponse) return errorResponse;

    const history = gvDb.getPlayHistory(user!.userId, 100);
    const totalMinutes = history.reduce((acc, h) => acc + (h.totalPlayMinutes || 0), 0);
    const totalWins = gvDb.getPlayerTotalWins(user!.userId, 5);
    const requests = gvDb.getPlayerPayoutRequests(user!.userId);
    const savedMethods = gvDb.getPlayerPayoutMethods(user!.userId);
    const savedMethod = gvDb.getPlayerPayoutMethod(user!.userId) || null;
    const wallet = gvDb.getPlayerWallet(user!.userId);

    const minWithdrawal = 500;
    const thresholdMet = wallet.availableBalance >= minWithdrawal;
    const neededToUnlock = Math.max(0, minWithdrawal - wallet.availableBalance);

    return NextResponse.json(
      {
        success: true,
        wallet,
        minWithdrawal,
        thresholdMet,
        neededToUnlock,
        stats: {
          gamesPlayed: history.length,
          totalPlayMinutes: totalMinutes,
          totalWins,
          totalWinnings: totalWins,
          eligible: true,
          calculationStatus: thresholdMet ? 'READY_FOR_WITHDRAWAL' : 'ACCUMULATING',
          notice: thresholdMet
            ? 'Your wallet meets the ₹500 minimum threshold for instant withdrawal.'
            : 'Keep playing verified games to reach the ₹500 minimum withdrawal threshold.',
        },
        savedMethod,
        savedMethods,
        maxAllowed: 4,
        requests,
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (err: any) {
    console.error('Error fetching player payouts:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = requireAuth(req);
    if (errorResponse) return errorResponse;

    const rate = checkRateLimit(`player_payouts:${user!.userId}`, 60, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many payout requests. Please wait a minute before trying again.' },
        { status: 429, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid JSON request payload.' }, { status: 400 });
    }
    const {
      action = 'REQUEST_PAYOUT',
      id,
      methodId,
      method,
      accountDetails,
      beneficiaryName,
      label,
      isDefault,
      amount,
      note,
    } = body as Record<string, any>;

    if (typeof action !== 'string' || !VALID_ACTIONS.has(action)) {
      return NextResponse.json({ error: 'Unsupported payout action.' }, { status: 400 });
    }

    // 1. Action: Save / Update Payout Method (Up to 4 accounts/UPI IDs)
    if (action === 'SAVE_METHOD') {
      if (!method || typeof method !== 'string' || !VALID_PAYOUT_METHODS.has(method)) {
        return NextResponse.json(
          { error: 'Invalid payout method. Supported: UPI, BANK_TRANSFER, PAYPAL, GIFT_CARD.' },
          { status: 400 }
        );
      }

      if (!accountDetails || typeof accountDetails !== 'string') {
        return NextResponse.json(
          { error: 'Please enter valid payout account details (e.g. UPI ID, Bank IBAN/Account, or PayPal Email).' },
          { status: 400 }
        );
      }

      const formatError = validatePayoutAccountFormat(method, accountDetails);
      if (formatError) {
        return NextResponse.json({ error: formatError }, { status: 400 });
      }

      if (beneficiaryName !== undefined && (typeof beneficiaryName !== 'string' || beneficiaryName.trim().length > 100)) {
        return NextResponse.json({ error: 'Beneficiary name must be under 100 characters.' }, { status: 400 });
      }
      if (label !== undefined && (typeof label !== 'string' || label.trim().length > 60)) {
        return NextResponse.json({ error: 'Method label must be under 60 characters.' }, { status: 400 });
      }

      try {
        const saved = gvDb.savePlayerPayoutMethod(user!.userId, {
          id: typeof (id || methodId) === 'string' ? (id || methodId) : undefined,
          addNew: Boolean(body.addNew),
          method: method as any,
          accountDetails: accountDetails.trim(),
          beneficiaryName: typeof beneficiaryName === 'string' ? sanitizePlainText(beneficiaryName, 100) : undefined,
          label: typeof label === 'string' && label.trim() ? sanitizePlainText(label, 60) : undefined,
          isDefault: typeof isDefault === 'boolean' ? isDefault : undefined,
        });

        const updatedMethods = gvDb.getPlayerPayoutMethods(user!.userId);

        return NextResponse.json(
          {
            success: true,
            message: 'Payout method saved successfully!',
            savedMethod: saved,
            savedMethods: updatedMethods,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      } catch (saveErr: any) {
        const msg =
          typeof saveErr?.message === 'string' && saveErr.message.startsWith('Limit reached:')
            ? saveErr.message
            : 'Failed to save payout method.';
        return NextResponse.json({ error: msg }, { status: 400 });
      }
    }

    // 2. Action: Set Primary / Default Payout Method
    if (action === 'SET_DEFAULT') {
      const targetId = methodId || id;
      if (!targetId || typeof targetId !== 'string') {
        return NextResponse.json({ error: 'Method ID is required to set default.' }, { status: 400 });
      }

      const success = gvDb.setDefaultPlayerPayoutMethod(user!.userId, targetId);
      if (!success) {
        return NextResponse.json({ error: 'Payout method not found.' }, { status: 404 });
      }

      const updatedMethods = gvDb.getPlayerPayoutMethods(user!.userId);
      return NextResponse.json(
        {
          success: true,
          message: 'Default payout method updated.',
          savedMethods: updatedMethods,
          savedMethod: gvDb.getPlayerPayoutMethod(user!.userId),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 3. Action: Delete Payout Method
    if (action === 'DELETE_METHOD') {
      const targetId = methodId || id;
      if (targetId !== undefined && typeof targetId !== 'string') {
        return NextResponse.json({ error: 'Invalid methodId.' }, { status: 400 });
      }
      const deleted = gvDb.deletePlayerPayoutMethod(user!.userId, targetId);
      if (targetId && !deleted) {
        return NextResponse.json({ error: 'Payout method not found.' }, { status: 404 });
      }
      const updatedMethods = gvDb.getPlayerPayoutMethods(user!.userId);
      return NextResponse.json(
        {
          success: true,
          message: 'Payout method deleted successfully!',
          savedMethods: updatedMethods,
          savedMethod: gvDb.getPlayerPayoutMethod(user!.userId) || null,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 4. Action: Request Payout
    if (method && (typeof method !== 'string' || !VALID_PAYOUT_METHODS.has(method))) {
      return NextResponse.json(
        { error: 'Invalid payout method. Supported: UPI, BANK_TRANSFER, PAYPAL, GIFT_CARD.' },
        { status: 400 }
      );
    }
    if (accountDetails !== undefined && (typeof accountDetails !== 'string' || accountDetails.trim().length === 0)) {
      return NextResponse.json(
        { error: 'Please enter valid payout account details.' },
        { status: 400 }
      );
    }

    const targetMethodId = typeof (methodId || id) === 'string' ? (methodId || id) : undefined;
    const selectedSavedMethod = targetMethodId
      ? gvDb.getPlayerPayoutMethod(user!.userId, targetMethodId)
      : gvDb.getPlayerPayoutMethod(user!.userId);

    const effectiveMethod = (method && VALID_PAYOUT_METHODS.has(method))
      ? method
      : (selectedSavedMethod ? selectedSavedMethod.method : undefined);
    const effectiveDetails = (accountDetails && typeof accountDetails === 'string' && accountDetails.trim().length > 0)
      ? accountDetails.trim()
      : (selectedSavedMethod ? selectedSavedMethod.accountDetails : undefined);
    const effectiveName = typeof beneficiaryName === 'string'
      ? sanitizePlainText(beneficiaryName, 100)
      : (selectedSavedMethod ? selectedSavedMethod.beneficiaryName : undefined);

    if (!effectiveMethod || !effectiveDetails) {
      return NextResponse.json(
        { error: 'Please configure and save your payout method first.' },
        { status: 400 }
      );
    }

    const effectiveFmtErr = validatePayoutAccountFormat(effectiveMethod, effectiveDetails);
    if (effectiveFmtErr) {
      return NextResponse.json({ error: effectiveFmtErr }, { status: 400 });
    }

    const MINIMUM_PAYOUT = 500;
    const wallet = gvDb.getPlayerWallet(user!.userId);

    if (wallet.availableBalance < MINIMUM_PAYOUT) {
      const needed = Math.max(0, MINIMUM_PAYOUT - wallet.availableBalance);
      return NextResponse.json(
        {
          error: `Your available balance is ₹${wallet.availableBalance.toFixed(2)}. A minimum balance of ₹${MINIMUM_PAYOUT} is required to withdraw (Remaining needed: ₹${needed.toFixed(2)}). Play games to reach ₹${MINIMUM_PAYOUT} and unlock withdrawals!`,
          threshold: MINIMUM_PAYOUT,
          currentBalance: wallet.availableBalance,
          needed,
        },
        { status: 400 }
      );
    }

    const rawAmount = amount !== undefined && amount !== null && amount !== '' ? Number(amount) : MINIMUM_PAYOUT;
    const numAmount = Number.isFinite(rawAmount) ? Math.round(rawAmount * 100) / 100 : NaN;
    if (!Number.isFinite(numAmount) || numAmount < MINIMUM_PAYOUT) {
      return NextResponse.json(
        {
          error: `Minimum withdrawal amount is ₹${MINIMUM_PAYOUT}. Withdrawals below ₹${MINIMUM_PAYOUT} are not permitted.`,
          threshold: MINIMUM_PAYOUT,
        },
        { status: 400 }
      );
    }

    if (numAmount > wallet.availableBalance) {
      return NextResponse.json(
        {
          error: `Withdrawal amount cannot exceed your available balance of ₹${wallet.availableBalance.toFixed(2)}.`,
        },
        { status: 400 }
      );
    }

    const newRequest = gvDb.createPlayerPayoutRequest(user!.userId, {
      amount: numAmount,
      method: effectiveMethod as any,
      accountDetails: effectiveDetails,
      beneficiaryName: effectiveName,
      note: typeof note === 'string' ? sanitizePlainText(note, 200) : undefined,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Payout request for ₹${numAmount} registered successfully!`,
        request: newRequest,
        wallet: gvDb.getPlayerWallet(user!.userId),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Error processing player payout request:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
