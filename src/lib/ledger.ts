import { gvDb } from './database';
import { FinancialLedgerRecord, FinancialLedgerStatus, PayoutSummary } from '../types';

export const MINIMUM_PAYOUT_THRESHOLD = 50.0;
export const PLATFORM_FEE_RATE = 0.1; // 10% platform hosting, network and delivery fee
export const NET_30_DAYS = 30;

/**
 * Compiles a creator's comprehensive financial summary and payout eligibility.
 */
export function getCreatorPayoutSummary(creatorId: string): PayoutSummary {
  const records = gvDb.getFinancialRecords({ creatorId });
  const settings = gvDb.getDeveloperSettings(creatorId);

  // Available Balance: Finalized records awaiting disbursement
  const availableRecords = records.filter((r) => r.status === 'FINALIZED');
  const availableBalance =
    Math.round(availableRecords.reduce((acc, r) => acc + r.creatorShare, 0) * 100) / 100;

  // Pending / Processing Withdrawals
  const pendingRecords = records.filter((r) => r.status === 'PENDING' || r.status === 'PROCESSING');
  const pendingWithdrawalBalance =
    Math.round(pendingRecords.reduce((acc, r) => acc + r.creatorShare, 0) * 100) / 100;

  // Estimated Current MTD Balance
  const estimatedRecords = records.filter((r) => r.status === 'ESTIMATED');
  const estimatedBalance =
    Math.round(estimatedRecords.reduce((acc, r) => acc + r.creatorShare, 0) * 100) / 100;

  // Lifetime Disbursed Paid Amount
  const paidRecords = records.filter((r) => r.status === 'PAID' || r.status === 'SUCCESS');
  const lifetimePaid =
    Math.round(paidRecords.reduce((acc, r) => acc + r.creatorShare, 0) * 100) / 100;

  // Lifetime Gross Creator Share
  const lifetimeEarnings =
    Math.round(
      records
        .filter((r) => ['FINALIZED', 'PROCESSING', 'PAID', 'SUCCESS', 'PENDING'].includes(r.status))
        .reduce((acc, r) => acc + r.creatorShare, 0) * 100
    ) / 100;

  // Payout method configuration check
  const details = settings.payoutDetails || {};
  const hasBank = Boolean(settings.bankAccount?.accountNumber);
  const hasUpi = Boolean(settings.upi?.upiId);
  const isConfigured =
    hasBank ||
    hasUpi ||
    (Object.keys(details).length > 0 && Object.values(details).some((v) => !!v));

  const threshold = settings.currency === 'INR' && (hasBank || hasUpi) ? 500 : MINIMUM_PAYOUT_THRESHOLD;
  const thresholdMet = availableBalance >= threshold;
  const thresholdProgress =
    availableBalance >= threshold
      ? 100
      : Math.round((availableBalance / threshold) * 1000) / 10;

  return {
    availableBalance,
    pendingWithdrawalBalance,
    estimatedBalance,
    lifetimeEarnings,
    lifetimePaid,
    threshold,
    thresholdMet,
    thresholdProgress,
    currency: settings.currency || 'INR',
    studioVerified: settings.studioVerified ?? true,
    payoutMethod: {
      method: settings.payoutMethod || 'BANK_AND_UPI',
      defaultChannel: settings.defaultChannel || (hasUpi && !hasBank ? 'UPI' : 'BANK_WIRE'),
      details,
      bankAccount: settings.bankAccount,
      upi: settings.upi,
      isConfigured,
    },
  };
}

/**
 * Initiates a payout request for all eligible finalized earnings.
 * Enforces the minimum threshold and payout configuration.
 */
export function requestPayout(creatorId: string): {
  success: boolean;
  amount?: number;
  recordIds?: string[];
  payoutReference?: string;
  error?: string;
} {
  const summary = getCreatorPayoutSummary(creatorId);

  if (!summary.payoutMethod?.isConfigured) {
    return {
      success: false,
      error: 'Payout method not configured. Please complete your payout details in Settings.',
    };
  }

  if (summary.availableBalance < MINIMUM_PAYOUT_THRESHOLD) {
    return {
      success: false,
      error: `Minimum payout threshold of $${MINIMUM_PAYOUT_THRESHOLD.toFixed(
        2
      )} not met. Available balance: $${summary.availableBalance.toFixed(2)}.`,
    };
  }

  const eligibleRecords = gvDb
    .getFinancialRecords({ creatorId })
    .filter((r) => r.status === 'FINALIZED');

  if (eligibleRecords.length === 0) {
    return {
      success: false,
      error: 'No finalized records eligible for payout.',
    };
  }

  const payoutReference = `po_req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const recordIds: string[] = [];

  for (const record of eligibleRecords) {
    gvDb.updateFinancialRecord(record.id, {
      status: 'PROCESSING',
      payoutMethod: summary.payoutMethod.method,
      payoutReference,
    });
    recordIds.push(record.id);
  }

  return {
    success: true,
    amount: summary.availableBalance,
    recordIds,
    payoutReference,
  };
}

/**
 * Settles a period by transitioning ESTIMATED records to FINALIZED (Net-30 close).
 */
export function generateMonthlySettlement(
  period: string,
  finalizedAt = new Date().toISOString()
): {
  settledCount: number;
  totalSettledAmount: number;
} {
  const estimatedRecords = gvDb
    .getFinancialRecords()
    .filter((r) => r.period === period && r.status === 'ESTIMATED');

  let totalSettledAmount = 0;
  for (const record of estimatedRecords) {
    gvDb.updateFinancialRecord(record.id, {
      status: 'FINALIZED',
      finalizedAt,
    });
    totalSettledAmount += record.creatorShare;
  }

  return {
    settledCount: estimatedRecords.length,
    totalSettledAmount: Math.round(totalSettledAmount * 100) / 100,
  };
}

/**
 * Admin action to mark a batch of PROCESSING payout records as PAID.
 */
export function disbursePayoutBatch(
  recordIds: string[],
  payoutReference: string
): {
  success: boolean;
  disbursedAmount: number;
  recordsUpdated: number;
} {
  let disbursedAmount = 0;
  let recordsUpdated = 0;
  const now = new Date().toISOString();

  for (const id of recordIds) {
    const record = gvDb.getFinancialRecordById(id);
    if (record && (record.status === 'PENDING' || record.status === 'PROCESSING' || record.status === 'FINALIZED')) {
      gvDb.updateFinancialRecord(id, {
        status: 'PAID',
        paidAt: now,
        payoutReference: payoutReference || record.payoutReference,
      });
      disbursedAmount += record.creatorShare;
      recordsUpdated += 1;
    }
  }

  return {
    success: true,
    disbursedAmount: Math.round(disbursedAmount * 100) / 100,
    recordsUpdated,
  };
}

/**
 * Atomically deducts `amount` from a creator's FINALIZED balance (oldest first)
 * and creates a PENDING withdrawal request record so double-withdrawals cannot occur.
 */
export function allocateAndCreateWithdrawal(params: {
  creatorId: string;
  amount: number;
  payoutMethod: string;
  payoutDestination: string;
  payoutReference: string;
  note?: string;
  currency?: string;
}): FinancialLedgerRecord {
  const { creatorId, amount, payoutMethod, payoutDestination, payoutReference, note, currency } = params;
  const finalizedRecords = gvDb
    .getFinancialRecords({ creatorId })
    .filter((r) => r.status === 'FINALIZED')
    .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());

  let remainingToDeduct = Math.round(amount * 100) / 100;

  for (const rec of finalizedRecords) {
    if (remainingToDeduct <= 0.001) break;
    if (rec.creatorShare <= remainingToDeduct + 0.001) {
      remainingToDeduct = Math.round((remainingToDeduct - rec.creatorShare) * 100) / 100;
      gvDb.deleteFinancialRecord(rec.id);
    } else {
      const nextShare = Math.round((rec.creatorShare - remainingToDeduct) * 100) / 100;
      const ratio = rec.creatorShare > 0 ? nextShare / rec.creatorShare : 0;
      gvDb.updateFinancialRecord(rec.id, {
        creatorShare: nextShare,
        grossRevenue: Math.round(rec.grossRevenue * ratio * 100) / 100,
        deductions: Math.round(rec.deductions * ratio * 100) / 100,
        netRevenue: Math.round(rec.netRevenue * ratio * 100) / 100,
      });
      remainingToDeduct = 0;
    }
  }

  return gvDb.createFinancialRecord({
    creatorId,
    gameId: 'all-titles',
    gameTitle: 'Studio In-Game Ad Withdrawal',
    period: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
    recordType: 'WITHDRAWAL',
    grossRevenue: amount,
    deductions: 0,
    netRevenue: amount,
    creatorShare: amount,
    currency: currency || 'INR',
    status: 'PENDING',
    payoutMethod,
    payoutDestination,
    payoutReference,
    note,
  });
}

/**
 * Rejects a PENDING withdrawal request and restores the deducted balance back to FINALIZED.
 */
export function rejectWithdrawalAndRefund(
  recordId: string,
  rejectionReason: string
): { success: boolean; refundedAmount: number; error?: string } {
  const record = gvDb.getFinancialRecordById(recordId);
  if (!record || (record.status !== 'PENDING' && record.status !== 'PROCESSING')) {
    return { success: false, refundedAmount: 0, error: 'Pending withdrawal record not found.' };
  }

  gvDb.updateFinancialRecord(record.id, {
    status: 'REJECT',
    rejectionReason: rejectionReason || 'Transfer declined during payout verification.',
  });

  // Restore finalized balance so funds are never lost on failed transfer
  gvDb.createFinancialRecord({
    creatorId: record.creatorId,
    gameId: record.gameId || 'all-titles',
    gameTitle: `Returned Withdrawal (${record.payoutReference || record.id})`,
    period: record.period,
    recordType: 'EARNING',
    grossRevenue: record.creatorShare * 2,
    deductions: 0,
    netRevenue: record.creatorShare * 2,
    creatorShare: record.creatorShare,
    currency: record.currency || 'INR',
    status: 'FINALIZED',
  });

  return { success: true, refundedAmount: record.creatorShare };
}

/**
 * Compiles a system-wide platform financial overview for admin operations.
 */
export function getPlatformFinancialOverview(): {
  totalGrossRevenue: number;
  platformDeductions: number;
  netRevenue: number;
  totalCreatorEarnings: number;
  totalPaidOut: number;
  pendingFinalized: number;
  estimatedUnfinalized: number;
  totalRecordsCount: number;
} {
  const records = gvDb.getFinancialRecords();

  let totalGrossRevenue = 0;
  let platformDeductions = 0;
  let netRevenue = 0;
  let totalCreatorEarnings = 0;
  let totalPaidOut = 0;
  let pendingFinalized = 0;
  let estimatedUnfinalized = 0;

  for (const r of records) {
    totalGrossRevenue += r.grossRevenue;
    platformDeductions += r.deductions;
    netRevenue += r.netRevenue;
    totalCreatorEarnings += r.creatorShare;

    if (r.status === 'PAID') {
      totalPaidOut += r.creatorShare;
    } else if (r.status === 'FINALIZED' || r.status === 'PROCESSING') {
      pendingFinalized += r.creatorShare;
    } else if (r.status === 'ESTIMATED') {
      estimatedUnfinalized += r.creatorShare;
    }
  }

  return {
    totalGrossRevenue: Math.round(totalGrossRevenue * 100) / 100,
    platformDeductions: Math.round(platformDeductions * 100) / 100,
    netRevenue: Math.round(netRevenue * 100) / 100,
    totalCreatorEarnings: Math.round(totalCreatorEarnings * 100) / 100,
    totalPaidOut: Math.round(totalPaidOut * 100) / 100,
    pendingFinalized: Math.round(pendingFinalized * 100) / 100,
    estimatedUnfinalized: Math.round(estimatedUnfinalized * 100) / 100,
    totalRecordsCount: records.length,
  };
}
