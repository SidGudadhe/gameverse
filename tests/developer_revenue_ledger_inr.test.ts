import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';
import { gvDb } from '../src/lib/database';
import { generateToken } from '../src/lib/auth';
import { getCreatorPayoutSummary } from '../src/lib/ledger';
import { GET as getDeveloperPayouts } from '../src/app/api/developer/payouts/route';
import { POST as requestDeveloperPayout } from '../src/app/api/developer/payouts/request/route';
import { POST as adminFinanceSettle } from '../src/app/api/admin/finance/settle/route';

describe('Developer Revenue Ledger 100x Rebuild & INR Currency Enforcement', () => {
  let devId: string;
  let devAuthHeader: string;

  beforeEach(() => {
    devId = `usr-dev-inr-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const devToken = generateToken({
      userId: devId,
      email: 'creator@pixelstudio.com',
      role: 'DEVELOPER',
    });
    devAuthHeader = `Bearer ${devToken}`;

    // Seed developer settings with Bank Wire + UPI and studioVerified = true
    gvDb.updateDeveloperSettings(devId, {
      payoutMethod: 'BANK_AND_UPI',
      currency: 'INR',
      studioVerified: true,
      bankAccount: {
        accountNumber: '918273645012',
        ifscCode: 'HDFC0001234',
        beneficiaryName: 'PixelForge Studios Pvt Ltd',
        bankName: 'HDFC Bank',
      },
      upi: {
        upiId: 'pixelforge@okhdfcbank',
        beneficiaryName: 'PixelForge Studios',
      },
    });
  });

  it('1. Retrieves available balance and timeframe analytics in Indian Rupees (INR)', async () => {
    // Seed finalized record
    gvDb.createFinancialRecord({
      creatorId: devId,
      gameId: 'game-neon-runner',
      gameTitle: 'Neon Cyber Runner 2088',
      period: 'October 2026',
      grossRevenue: 24500.0,
      deductions: 2450.0,
      netRevenue: 22050.0,
      creatorShare: 18500.0,
      currency: 'INR',
      status: 'FINALIZED',
    });

    const summary = getCreatorPayoutSummary(devId);
    expect(summary.availableBalance).toBe(18500.0);
    expect(summary.currency).toBe('INR');
    expect(summary.studioVerified).toBe(true);
    expect(summary.payoutMethod?.bankAccount?.accountNumber).toBe('918273645012');
    expect(summary.payoutMethod?.upi?.upiId).toBe('pixelforge@okhdfcbank');

    const req = new NextRequest('http://localhost:3000/api/developer/payouts', {
      headers: { authorization: devAuthHeader },
    });
    const res = await getDeveloperPayouts(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.currency).toBe('INR');
    expect(data.summary.availableBalance).toBe(18500.0);
    expect(data.timeframeRevenue).toBeDefined();
    expect(data.settings.bankAccount.bankName).toBe('HDFC Bank');
    expect(data.settings.upi.upiId).toBe('pixelforge@okhdfcbank');
  });

  it('2. Connects and saves both Indian Bank Account and UPI destination (BANK WIRE + UPI)', async () => {
    const saveReq = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: {
        authorization: devAuthHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'SAVE_BANK_AND_UPI',
        bankAccount: {
          accountNumber: '50100223344556',
          ifscCode: 'ICIC0000001',
          beneficiaryName: 'Indie Game Studio India',
          bankName: 'ICICI Bank',
        },
        upi: {
          upiId: 'indiegame@icici',
          beneficiaryName: 'Indie Game Studio',
        },
      }),
    });

    const res = await requestDeveloperPayout(saveReq);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.settings.bankAccount.accountNumber).toBe('50100223344556');
    expect(data.settings.bankAccount.ifscCode).toBe('ICIC0000001');
    expect(data.settings.upi.upiId).toBe('indiegame@icici');
  });

  it('3. Strictly enforces Studio Verification rule: Unverified studio cannot withdraw or earn (not verified me earning nhi hogi)', async () => {
    // 1. Toggle studio verification to FALSE
    const toggleReq = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: {
        authorization: devAuthHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'TOGGLE_VERIFICATION',
        studioVerified: false,
      }),
    });
    const toggleRes = await requestDeveloperPayout(toggleReq);
    expect(toggleRes.status).toBe(200);
    const toggleData = await toggleRes.json();
    expect(toggleData.studioVerified).toBe(false);

    // 2. Add finalized funds
    gvDb.createFinancialRecord({
      creatorId: devId,
      gameId: 'game-neon-runner',
      gameTitle: 'Neon Cyber Runner 2088',
      period: 'October 2026',
      grossRevenue: 5000.0,
      deductions: 500.0,
      netRevenue: 4500.0,
      creatorShare: 4500.0,
      currency: 'INR',
      status: 'FINALIZED',
    });

    // 3. Attempt withdrawal while studio is unverified -> MUST BE BLOCKED
    const withdrawReq = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: {
        authorization: devAuthHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'REQUEST_PAYOUT',
        amount: 2000,
        payoutMethod: 'BANK_WIRE',
      }),
    });
    const withdrawRes = await requestDeveloperPayout(withdrawReq);
    expect(withdrawRes.status).toBe(400);
    const withdrawData = await withdrawRes.json();
    expect(withdrawData.error).toContain('Studio Verification Required');

    // 4. Re-verify studio
    const verifyReq = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: {
        authorization: devAuthHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'TOGGLE_VERIFICATION',
        studioVerified: true,
      }),
    });
    const verifyRes = await requestDeveloperPayout(verifyReq);
    expect(verifyRes.status).toBe(200);
    const verifyData = await verifyRes.json();
    expect(verifyData.studioVerified).toBe(true);

    // 5. Withdrawal now succeeds!
    const validWithdrawReq = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: {
        authorization: devAuthHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'REQUEST_PAYOUT',
        amount: 2000,
        payoutMethod: 'BANK_WIRE',
      }),
    });
    const validWithdrawRes = await requestDeveloperPayout(validWithdrawReq);
    expect(validWithdrawRes.status).toBe(200);
    const validWithdrawData = await validWithdrawRes.json();
    expect(validWithdrawData.success).toBe(true);
    expect(validWithdrawData.amount).toBe(2000);
    expect(validWithdrawData.message).toContain('₹2,000.00');
  });

  it('4. Classifies and returns withdrawal history with exactly SUCCESS, PENDING, and REJECT statuses', async () => {
    // 1. Success record (Paid)
    gvDb.createFinancialRecord({
      creatorId: devId,
      gameId: 'all-titles',
      gameTitle: 'Studio Creator Revenue Distribution',
      period: 'October 2026',
      grossRevenue: 12500.0,
      deductions: 0,
      netRevenue: 12500.0,
      creatorShare: 12500.0,
      currency: 'INR',
      status: 'SUCCESS',
      payoutMethod: 'BANK_WIRE',
      payoutReference: 'UTR-HDFC-9928172601',
    });

    // 2. Pending record (In Review)
    gvDb.createFinancialRecord({
      creatorId: devId,
      gameId: 'all-titles',
      gameTitle: 'Studio Creator Revenue Distribution',
      period: 'November 2026',
      grossRevenue: 3500.0,
      deductions: 0,
      netRevenue: 3500.0,
      creatorShare: 3500.0,
      currency: 'INR',
      status: 'PENDING',
      payoutMethod: 'UPI',
      payoutReference: 'UPI-AXIS-8827361902',
    });

    // 3. Reject record (Declined with reason)
    gvDb.createFinancialRecord({
      creatorId: devId,
      gameId: 'all-titles',
      gameTitle: 'Studio Creator Revenue Distribution',
      period: 'September 2026',
      grossRevenue: 1500.0,
      deductions: 0,
      netRevenue: 1500.0,
      creatorShare: 1500.0,
      currency: 'INR',
      status: 'REJECT',
      payoutMethod: 'BANK_WIRE',
      payoutReference: 'PO-DEV-REJ-44102',
      rejectionReason: 'Invalid IFSC code verification failed with destination branch',
    });

    const req = new NextRequest('http://localhost:3000/api/developer/payouts', {
      headers: { authorization: devAuthHeader },
    });
    const res = await getDeveloperPayouts(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    const records = data.records;

    const hasSuccess = records.some((r: any) => r.status === 'SUCCESS' && r.payoutReference === 'UTR-HDFC-9928172601');
    const hasPending = records.some((r: any) => r.status === 'PENDING' && r.payoutReference === 'UPI-AXIS-8827361902');
    const hasReject = records.some(
      (r: any) =>
        r.status === 'REJECT' &&
        r.rejectionReason === 'Invalid IFSC code verification failed with destination branch'
    );

    expect(hasSuccess).toBe(true);
    expect(hasPending).toBe(true);
    expect(hasReject).toBe(true);
  });

  it('5. Validates Bank Account (IFSC + digits + confirm) and UPI VPA, supports switch default & disconnect', async () => {
    // Reject invalid IFSC
    const badIfscReq = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: { authorization: devAuthHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'SAVE_BANK',
        bankAccount: {
          beneficiaryName: 'Indie Dev',
          bankName: 'HDFC Bank',
          accountNumber: '1234567890',
          confirmAccountNumber: '1234567890',
          ifscCode: 'INVALID123',
        },
      }),
    });
    expect((await requestDeveloperPayout(badIfscReq)).status).toBe(400);

    // Reject mismatched confirmAccountNumber
    const mismatchReq = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: { authorization: devAuthHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'SAVE_BANK',
        bankAccount: {
          beneficiaryName: 'Indie Dev',
          bankName: 'HDFC Bank',
          accountNumber: '1234567890',
          confirmAccountNumber: '0987654321',
          ifscCode: 'HDFC0001234',
        },
      }),
    });
    expect((await requestDeveloperPayout(mismatchReq)).status).toBe(400);

    // Reject malformed UPI ID
    const badUpiReq = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: { authorization: devAuthHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'SAVE_UPI',
        upi: { upiId: 'missing-at-handle' },
      }),
    });
    expect((await requestDeveloperPayout(badUpiReq)).status).toBe(400);

    // Switch default channel to UPI
    const setDefaultReq = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: { authorization: devAuthHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'SET_DEFAULT_CHANNEL', defaultChannel: 'UPI' }),
    });
    const setDefaultRes = await requestDeveloperPayout(setDefaultReq);
    expect(setDefaultRes.status).toBe(200);
    expect((await setDefaultRes.json()).settings.defaultChannel).toBe('UPI');

    // Disconnect Bank Account via DELETE_BANK, UPI remains connected
    const delBankReq = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: { authorization: devAuthHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'DELETE_BANK' }),
    });
    const delBankRes = await requestDeveloperPayout(delBankReq);
    expect(delBankRes.status).toBe(200);
    const delBankJson = await delBankRes.json();
    expect(delBankJson.settings.bankAccount).toBeUndefined();
    expect(delBankJson.settings.upi.upiId).toBe('pixelforge@okhdfcbank');

    // Attempting withdrawal to disconnected BANK_WIRE is rejected cleanly
    gvDb.createFinancialRecord({
      creatorId: devId,
      gameId: 'game-test-1',
      gameTitle: 'Test Game',
      period: 'November 2026',
      grossRevenue: 4000,
      deductions: 0,
      netRevenue: 4000,
      creatorShare: 2000,
      currency: 'INR',
      status: 'FINALIZED',
    });
    const missingChanReq = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: { authorization: devAuthHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'REQUEST_PAYOUT', amount: 1000, payoutMethod: 'BANK_WIRE' }),
    });
    expect((await requestDeveloperPayout(missingChanReq)).status).toBe(400);
  });

  it('6. Deducts balance atomically on withdrawal, blocks over-withdrawal, and supports Admin Reject refund & Disburse', async () => {
    gvDb.createFinancialRecord({
      creatorId: devId,
      gameId: 'game-neon-runner',
      gameTitle: 'Neon Cyber Runner',
      period: 'November 2026',
      grossRevenue: 9000,
      deductions: 0,
      netRevenue: 9000,
      creatorShare: 4500,
      currency: 'INR',
      status: 'FINALIZED',
    });

    // Below ₹500 minimum must be blocked
    const belowMinReq = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: { authorization: devAuthHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'REQUEST_PAYOUT', amount: 400, payoutMethod: 'UPI' }),
    });
    expect((await requestDeveloperPayout(belowMinReq)).status).toBe(400);

    // Withdraw ₹2,000 via UPI
    const withdraw1Req = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: { authorization: devAuthHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'REQUEST_PAYOUT', amount: 2000, payoutMethod: 'UPI' }),
    });
    const withdraw1Res = await requestDeveloperPayout(withdraw1Req);
    expect(withdraw1Res.status).toBe(200);
    const withdraw1Data = await withdraw1Res.json();
    expect(withdraw1Data.summary.availableBalance).toBe(2500);
    expect(withdraw1Data.summary.pendingWithdrawalBalance).toBe(2000);

    // Double-spend attempt: try to withdraw ₹3,000 when only ₹2,500 left -> blocked 400!
    const overReq = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: { authorization: devAuthHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'REQUEST_PAYOUT', amount: 3000, payoutMethod: 'UPI' }),
    });
    expect((await requestDeveloperPayout(overReq)).status).toBe(400);

    // Admin rejects withdrawal -> status becomes REJECT and ₹2,000 refunds cleanly back to ₹4,500
    const adminToken = generateToken({ userId: 'usr-admin-test', email: 'admin@gameverse.local', role: 'ADMIN' });
    const rejectReq = new NextRequest('http://localhost:3000/api/admin/finance/settle', {
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'REJECT_WITHDRAWAL',
        recordId: withdraw1Data.record.id,
        rejectionReason: 'Beneficiary bank timeout',
      }),
    });
    const rejectRes = await adminFinanceSettle(rejectReq);
    expect(rejectRes.status).toBe(200);
    const postRefundSummary = getCreatorPayoutSummary(devId);
    expect(postRefundSummary.availableBalance).toBe(4500);
    expect(postRefundSummary.pendingWithdrawalBalance).toBe(0);

    // Request ₹1,500 again and Admin disburses it -> PAID & ₹3,000 available left
    const withdraw2Req = new NextRequest('http://localhost:3000/api/developer/payouts/request', {
      method: 'POST',
      headers: { authorization: devAuthHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'REQUEST_PAYOUT', amount: 1500, payoutMethod: 'BANK_WIRE' }),
    });
    const withdraw2Data = await (await requestDeveloperPayout(withdraw2Req)).json();
    const disburseReq = new NextRequest('http://localhost:3000/api/admin/finance/settle', {
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'DISBURSE_BATCH',
        recordIds: [withdraw2Data.record.id],
        payoutReference: 'UTR-LIVE-998877',
      }),
    });
    expect((await adminFinanceSettle(disburseReq)).status).toBe(200);
    const finalSummary = getCreatorPayoutSummary(devId);
    expect(finalSummary.availableBalance).toBe(3000);
    expect(finalSummary.lifetimePaid).toBe(1500);
  });

  it('7. Enforces that developer earnings / 50% in-game ad profit share appear ONLY on Revenue Ledger (/developer/payouts)', () => {
    const devDir = path.join(process.cwd(), 'src', 'app', 'developer');
    const collectTsx = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const files: string[] = [];
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) files.push(...collectTsx(full));
        else if (e.name.endsWith('.tsx')) files.push(full);
      }
      return files;
    };

    const payoutsFile = path.join(devDir, 'payouts', 'page.tsx');
    const payoutsSrc = fs.readFileSync(payoutsFile, 'utf8');
    expect(payoutsSrc).toContain('50% profit');
    expect(payoutsSrc).toContain('50% of Net In-Game Ad Profit');

    const forbiddenPhrases = [
      '50% Organic',
      '70% Referral',
      'In-Game Ad Revenue Share',
      'Average Revenue of a Game',
      'Net-30 Settlement',
      'withdraw earnings',
      'Total Catalog Revenue',
    ];
    for (const file of collectTsx(devDir)) {
      if (path.resolve(file) === path.resolve(payoutsFile)) continue;
      const content = fs.readFileSync(file, 'utf8');
      for (const phrase of forbiddenPhrases) {
        expect(content).not.toContain(phrase);
      }
    }
  });
});
