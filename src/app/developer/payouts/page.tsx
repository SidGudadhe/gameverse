'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  IndianRupee,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  Building,
  Smartphone,
  RefreshCw,
  Copy,
  Check,
  Search,
  Trash2,
  Edit3,
  Plus,
  X,
  Info,
} from 'lucide-react';
import { FinancialLedgerRecord, PayoutSummary } from '@/types';

interface BankAccountInfo {
  accountNumber: string;
  ifscCode: string;
  beneficiaryName: string;
  bankName: string;
  accountType?: 'SAVINGS' | 'CURRENT';
  verified?: boolean;
}

interface UpiInfo {
  upiId: string;
  beneficiaryName?: string;
  verified?: boolean;
}

interface DeveloperPayoutSettings {
  payoutMethod?: string;
  defaultChannel?: 'BANK_WIRE' | 'UPI';
  bankAccount?: BankAccountInfo;
  upi?: UpiInfo;
  studioVerified?: boolean;
  currency?: string;
}

interface PerGameStat {
  gameId: string;
  title: string;
  status: string;
  impressions: number;
  grossRevenue: number;
  netRevenue: number;
  creatorProfit50Pct: number;
}

const UPI_HANDLES = ['@okhdfcbank', '@okicici', '@okaxis', '@ybl', '@paytm', '@upi'];
const COMMON_BANKS = [
  'HDFC Bank',
  'ICICI Bank',
  'State Bank of India (SBI)',
  'Axis Bank',
  'Kotak Mahindra Bank',
  'Yes Bank',
  'IDFC First Bank',
  'IndusInd Bank',
];

const UPI_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9]{2,64}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT_REGEX = /^\d{6,20}$/;

export default function RevenueLedgerPage() {
  const [summary, setSummary] = useState<PayoutSummary | null>(null);
  const [records, setRecords] = useState<FinancialLedgerRecord[]>([]);
  const [settings, setSettings] = useState<DeveloperPayoutSettings | null>(null);
  const [perGameStats, setPerGameStats] = useState<PerGameStat[]>([]);
  const [inGameAdStats, setInGameAdStats] = useState<{
    grossRevenue: number;
    platformDeductions: number;
    netAdRevenue: number;
    developerShare: number;
    verifiedImpressions: number;
  }>({
    grossRevenue: 0,
    platformDeductions: 0,
    netAdRevenue: 0,
    developerShare: 0,
    verifiedImpressions: 0,
  });
  const [timeframeRevenue, setTimeframeRevenue] = useState({
    day: 0,
    month: 0,
    year: 0,
    total: 0,
  });
  const [activeTimeframe, setActiveTimeframe] = useState<'day' | 'month' | 'year' | 'total'>('total');
  const [loading, setLoading] = useState(true);

  // Filters & search for ledger table
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'SUCCESS' | 'PENDING' | 'REJECT'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  // Withdrawal form states
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [selectedChannel, setSelectedChannel] = useState<'BANK_WIRE' | 'UPI'>('BANK_WIRE');
  const [withdrawNote, setWithdrawNote] = useState('');
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false);

  // Connect Account Modal States
  const [connectModal, setConnectModal] = useState<'BANK' | 'UPI' | null>(null);
  const [bankHolderName, setBankHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankAccountConfirm, setBankAccountConfirm] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [bankAccountType, setBankAccountType] = useState<'SAVINGS' | 'CURRENT'>('SAVINGS');
  const [upiInput, setUpiInput] = useState('');
  const [upiHolderName, setUpiHolderName] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Feedback banners
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const formatINR = (val: number | undefined | null) =>
    '₹' +
    Number(val || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const loadLedgerData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/developer/payouts', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ type: 'error', text: data.error || 'Unable to load revenue ledger data.' });
        return;
      }
      setSummary(data.summary || null);
      setRecords(Array.isArray(data.records) ? data.records : []);
      setSettings(data.settings || null);
      if (data.timeframeRevenue) setTimeframeRevenue(data.timeframeRevenue);
      if (data.inGameAdStats) setInGameAdStats(data.inGameAdStats);
      if (Array.isArray(data.perGameStats)) setPerGameStats(data.perGameStats);

      const hasBank = Boolean(data.settings?.bankAccount?.accountNumber);
      const hasUpi = Boolean(data.settings?.upi?.upiId);
      const def = data.settings?.defaultChannel;
      if (def === 'UPI' && hasUpi) {
        setSelectedChannel('UPI');
      } else if (def === 'BANK_WIRE' && hasBank) {
        setSelectedChannel('BANK_WIRE');
      } else if (hasBank) {
        setSelectedChannel('BANK_WIRE');
      } else if (hasUpi) {
        setSelectedChannel('UPI');
      }
    } catch (err) {
      console.error('Failed to load revenue ledger:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLedgerData();
  }, [loadLedgerData]);

  useEffect(() => {
    const avail = summary?.availableBalance ?? 0;
    if (avail >= 500) {
      setWithdrawAmount(avail.toString());
    } else {
      setWithdrawAmount('');
    }
  }, [summary?.availableBalance]);

  const openBankModal = () => {
    setModalError(null);
    const existing = settings?.bankAccount;
    setBankHolderName(existing?.beneficiaryName || '');
    setBankName(existing?.bankName || '');
    setBankAccountNumber(existing?.accountNumber || '');
    setBankAccountConfirm(existing?.accountNumber || '');
    setBankIfsc(existing?.ifscCode || '');
    setBankAccountType(existing?.accountType || 'SAVINGS');
    setConnectModal('BANK');
  };

  const openUpiModal = () => {
    setModalError(null);
    const existing = settings?.upi;
    setUpiInput(existing?.upiId || '');
    setUpiHolderName(existing?.beneficiaryName || '');
    setConnectModal('UPI');
  };

  const handleSaveBankAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setNotice(null);

    const cleanNum = bankAccountNumber.replace(/[\s-]/g, '');
    const cleanConfirm = bankAccountConfirm.replace(/[\s-]/g, '');
    const cleanIfsc = bankIfsc.trim().toUpperCase();

    if (bankHolderName.trim().length < 2) {
      setModalError('Enter the account holder legal name (at least 2 characters).');
      return;
    }
    if (bankName.trim().length < 2) {
      setModalError('Enter your bank name.');
      return;
    }
    if (!ACCOUNT_REGEX.test(cleanNum)) {
      setModalError('Bank account number must be 6 to 20 numeric digits.');
      return;
    }
    if (cleanNum !== cleanConfirm) {
      setModalError('Account numbers do not match. Please re-enter carefully.');
      return;
    }
    if (!IFSC_REGEX.test(cleanIfsc)) {
      setModalError('Enter a valid 11-character IFSC code (e.g. HDFC0001234).');
      return;
    }

    setSavingAccount(true);
    try {
      const res = await fetch('/api/developer/payouts/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SAVE_BANK',
          bankAccount: {
            beneficiaryName: bankHolderName.trim(),
            bankName: bankName.trim(),
            accountNumber: cleanNum,
            confirmAccountNumber: cleanConfirm,
            ifscCode: cleanIfsc,
            accountType: bankAccountType,
          },
          defaultChannel: 'BANK_WIRE',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || 'Could not save bank account.');
      } else {
        setConnectModal(null);
        setSelectedChannel('BANK_WIRE');
        setNotice({ type: 'success', text: 'Bank account connected and set as ready for NEFT/IMPS payouts.' });
        await loadLedgerData();
      }
    } catch (err: any) {
      setModalError(err.message || 'Network error while saving bank account.');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleSaveUpi = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setNotice(null);

    const cleanUpi = upiInput.trim().toLowerCase();
    if (!UPI_REGEX.test(cleanUpi)) {
      setModalError('Enter a valid UPI ID such as studio@okhdfcbank or name@ybl.');
      return;
    }

    setSavingAccount(true);
    try {
      const res = await fetch('/api/developer/payouts/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SAVE_UPI',
          upi: {
            upiId: cleanUpi,
            beneficiaryName: upiHolderName.trim() || undefined,
          },
          defaultChannel: 'UPI',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || 'Could not save UPI ID.');
      } else {
        setConnectModal(null);
        setSelectedChannel('UPI');
        setNotice({ type: 'success', text: `UPI ID (${cleanUpi}) connected cleanly.` });
        await loadLedgerData();
      }
    } catch (err: any) {
      setModalError(err.message || 'Network error while saving UPI ID.');
    } finally {
      setSavingAccount(false);
    }
  };

  const [confirmDisconnect, setConfirmDisconnect] = useState<'BANK' | 'UPI' | null>(null);

  const handleDisconnectChannel = async (channel: 'BANK' | 'UPI') => {
    setNotice(null);
    const label = channel === 'BANK' ? 'bank account' : 'UPI ID';

    try {
      const res = await fetch('/api/developer/payouts/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: channel === 'BANK' ? 'DELETE_BANK' : 'DELETE_UPI' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: 'error', text: data.error || `Failed to disconnect ${label}.` });
      } else {
        setConfirmDisconnect(null);
        setNotice({ type: 'success', text: data.message });
        await loadLedgerData();
      }
    } catch {
      setNotice({ type: 'error', text: 'Network error.' });
    }
  };

  const handleSetDefault = async (channel: 'BANK_WIRE' | 'UPI') => {
    setNotice(null);
    try {
      const res = await fetch('/api/developer/payouts/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'SET_DEFAULT_CHANNEL', defaultChannel: channel }),
      });
      const data = await res.json();
      if (res.ok) {
        setSelectedChannel(channel);
        setNotice({ type: 'success', text: data.message });
        await loadLedgerData();
      } else {
        setNotice({ type: 'error', text: data.error || 'Could not update default payout method.' });
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Network error.' });
    }
  };

  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);

    const available = summary?.availableBalance ?? 0;
    const amountNum = Number(withdrawAmount);

    if (selectedChannel === 'BANK_WIRE' && !settings?.bankAccount?.accountNumber) {
      setNotice({ type: 'error', text: 'Please connect a Bank Account before withdrawing via NEFT/IMPS.' });
      return;
    }
    if (selectedChannel === 'UPI' && !settings?.upi?.upiId) {
      setNotice({ type: 'error', text: 'Please connect a UPI ID before withdrawing via UPI.' });
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum < 500) {
      setNotice({ type: 'error', text: 'Minimum withdrawal amount is ₹500.00 INR.' });
      return;
    }
    if (amountNum > available) {
      setNotice({
        type: 'error',
        text: `Requested amount (${formatINR(amountNum)}) exceeds available balance (${formatINR(available)}).`,
      });
      return;
    }

    setSubmittingWithdraw(true);
    try {
      const res = await fetch('/api/developer/payouts/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'REQUEST_PAYOUT',
          amount: amountNum,
          payoutMethod: selectedChannel,
          note: withdrawNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: 'error', text: data.error || 'Withdrawal request failed.' });
      } else {
        setWithdrawNote('');
        setNotice({
          type: 'success',
          text: `${data.message} Reference: ${data.payoutReference}`,
        });
        await loadLedgerData();
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Network error submitting withdrawal.' });
    } finally {
      setSubmittingWithdraw(false);
    }
  };

  const appendUpiHandle = (handle: string) => {
    const clean = upiInput.trim().toLowerCase();
    const prefix = clean.includes('@') ? clean.split('@')[0] : clean;
    setUpiInput(`${prefix}${handle}`);
  };

  const handleCopyRef = (refCode: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(refCode).then(() => {
        setCopiedRef(refCode);
        setTimeout(() => setCopiedRef((prev) => (prev === refCode ? null : prev)), 2000);
      }).catch(() => {});
    }
  };

  const mapStatusToCategory = (status: string): 'SUCCESS' | 'PENDING' | 'REJECT' => {
    if (status === 'SUCCESS' || status === 'PAID') return 'SUCCESS';
    if (status === 'REJECT' || status === 'REJECTED' || status === 'ON_HOLD') return 'REJECT';
    return 'PENDING';
  };

  const connectedBank = settings?.bankAccount;
  const connectedUpi = settings?.upi;
  const hasBank = Boolean(connectedBank?.accountNumber);
  const hasUpi = Boolean(connectedUpi?.upiId);
  const hasAnyMethod = hasBank || hasUpi;
  const availableBalance = summary?.availableBalance ?? 0;
  const minThreshold = 500;
  const remainingToMin = Math.max(0, minThreshold - availableBalance);

  const filteredRecords = records.filter((r) => {
    const cat = mapStatusToCategory(r.status);
    if (historyFilter !== 'ALL' && cat !== historyFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        r.payoutReference?.toLowerCase().includes(q) ||
        r.payoutDestination?.toLowerCase().includes(q) ||
        r.gameTitle?.toLowerCase().includes(q) ||
        r.status?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const successCount = records.filter((r) => mapStatusToCategory(r.status) === 'SUCCESS').length;
  const pendingCount = records.filter((r) => mapStatusToCategory(r.status) === 'PENDING').length;
  const rejectCount = records.filter((r) => mapStatusToCategory(r.status) === 'REJECT').length;

  const selectedPeriodValue =
    activeTimeframe === 'day'
      ? timeframeRevenue.day
      : activeTimeframe === 'month'
      ? timeframeRevenue.month
      : activeTimeframe === 'year'
      ? timeframeRevenue.year
      : timeframeRevenue.total;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 font-sans text-slate-900">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
            <Link href="/developer" className="hover:text-slate-900 transition-colors">
              Studio Dashboard
            </Link>
            <span>/</span>
            <span className="text-slate-800 font-medium">Revenue Ledger</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Revenue Ledger & Payouts</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track your in-game ad earnings, manage Bank Account / UPI details, and withdraw funds in INR.
          </p>
        </div>

        <button
          onClick={loadLedgerData}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Clear 50% Profit Policy Notice (Only on Revenue Ledger) */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex items-start gap-3">
        <Info className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-700 leading-relaxed space-y-1">
          <div className="font-semibold text-slate-900">
            Developer Revenue Share: 50% of Net In-Game Ad Profit (In-Game Ads Share Only)
          </div>
          <p>
            You receive <strong className="text-slate-900">50% profit</strong> from verified advertisements shown inside your games (pre-roll, interstitial, and rewarded video ads). Website outer display banners are excluded. Minimum withdrawal is <strong className="text-slate-900">₹500.00 INR</strong>.
          </p>
        </div>
      </div>

      {/* Studio Verification Alert if paused */}
      {settings?.studioVerified === false && (
        <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Studio verification is pending or paused. Withdrawals are temporarily locked until studio verification is active.
          </span>
        </div>
      )}

      {/* Status Notice Banner */}
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button onClick={() => setNotice(null)} className="p-1 hover:opacity-70 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4 Clean Balance Summary Cells */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Available to Withdraw</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {formatINR(availableBalance)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1.5">
            {availableBalance >= minThreshold ? (
              <span className="text-emerald-700 font-medium">Ready for withdrawal (Min ₹500)</span>
            ) : (
              <span>{formatINR(remainingToMin)} needed to reach ₹500 minimum</span>
            )}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Pending Withdrawals</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {formatINR(summary?.pendingWithdrawalBalance ?? 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1.5">Queued for Bank / UPI settlement</div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Unfinalized In-Game Ads (50%)</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {formatINR(summary?.estimatedBalance ?? 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1.5">Current cycle before monthly close</div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Total Paid Out</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {formatINR(summary?.lifetimePaid ?? 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1.5">Completed transfers via UPI & Bank</div>
        </div>
      </div>

      {/* Main 2-Column Operations: Withdrawal Form + Connected Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: REAL WITHDRAWAL FORM */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Request Withdrawal</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Transfer finalized earnings directly to your connected Bank Account or UPI ID.
              </p>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-slate-500">Available</div>
              <div className="text-sm font-bold text-slate-900 font-mono tabular-nums">
                {formatINR(availableBalance)}
              </div>
            </div>
          </div>

          {!hasAnyMethod ? (
            <div className="p-5 rounded-lg border border-dashed border-slate-300 bg-slate-50 text-center space-y-3">
              <p className="text-xs text-slate-600">
                Connect an Indian Bank Account or UPI ID before requesting a withdrawal.
              </p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={openUpiModal}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
                >
                  Connect UPI ID
                </button>
                <button
                  type="button"
                  onClick={openBankModal}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-medium cursor-pointer"
                >
                  Connect Bank Account
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitWithdrawal} className="space-y-4">
              {/* Destination Radio Cards */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Payout Destination
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={!hasBank}
                    onClick={() => setSelectedChannel('BANK_WIRE')}
                    className={`p-3.5 rounded-lg border text-left transition-colors ${
                      !hasBank
                        ? 'border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed'
                        : selectedChannel === 'BANK_WIRE'
                        ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900 cursor-pointer'
                        : 'border-slate-200 hover:border-slate-300 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                      <span className="flex items-center gap-1.5">
                        <Building className="w-3.5 h-3.5 text-slate-600" />
                        <span>Bank Account (NEFT/IMPS)</span>
                      </span>
                      {settings?.defaultChannel === 'BANK_WIRE' && hasBank && (
                        <span className="text-[10px] font-mono text-slate-500">Default</span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-600 mt-1 truncate">
                      {hasBank
                        ? `${connectedBank?.bankName} ••••${connectedBank?.accountNumber.slice(-4)}`
                        : 'Not connected'}
                    </div>
                    {hasBank && (
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                        IFSC: {connectedBank?.ifscCode}
                      </div>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={!hasUpi}
                    onClick={() => setSelectedChannel('UPI')}
                    className={`p-3.5 rounded-lg border text-left transition-colors ${
                      !hasUpi
                        ? 'border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed'
                        : selectedChannel === 'UPI'
                        ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900 cursor-pointer'
                        : 'border-slate-200 hover:border-slate-300 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                      <span className="flex items-center gap-1.5">
                        <Smartphone className="w-3.5 h-3.5 text-slate-600" />
                        <span>UPI (Instant VPA)</span>
                      </span>
                      {settings?.defaultChannel === 'UPI' && hasUpi && (
                        <span className="text-[10px] font-mono text-slate-500">Default</span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-600 mt-1 truncate">
                      {hasUpi ? connectedUpi?.upiId : 'Not connected'}
                    </div>
                    {hasUpi && (
                      <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                        {connectedUpi?.beneficiaryName || 'Verified VPA'}
                      </div>
                    )}
                  </button>
                </div>
              </div>

              {/* Amount Input */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">
                    Withdrawal Amount (INR)
                  </label>
                  <span className="text-[11px] text-slate-500 font-mono">
                    Min ₹500.00 · Max {formatINR(availableBalance)}
                  </span>
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 font-mono text-sm">
                    ₹
                  </span>
                  <input
                    type="number"
                    min="500"
                    max={availableBalance > 0 ? availableBalance : undefined}
                    step="0.01"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    placeholder="500.00"
                    required
                    className="w-full pl-8 pr-16 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:border-slate-900"
                  />
                  {availableBalance >= minThreshold && (
                    <button
                      type="button"
                      onClick={() => setWithdrawAmount(availableBalance.toString())}
                      className="absolute right-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-mono font-semibold cursor-pointer"
                    >
                      Max
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {[500, 1000, 5000, 10000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={availableBalance < preset}
                      onClick={() => setWithdrawAmount(preset.toString())}
                      className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-mono text-slate-700 cursor-pointer"
                    >
                      ₹{preset.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Reference Note */}
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Payout Note (Optional)
                </label>
                <input
                  type="text"
                  value={withdrawNote}
                  onChange={(e) => setWithdrawNote(e.target.value)}
                  placeholder="Optional reference note for your records"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>

              <button
                type="submit"
                disabled={submittingWithdraw || settings?.studioVerified === false || availableBalance < minThreshold}
                className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                {submittingWithdraw && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {settings?.studioVerified === false
                    ? 'Studio Verification Required'
                    : availableBalance < minThreshold
                    ? 'Insufficient Balance (Min ₹500)'
                    : `Withdraw ${withdrawAmount ? formatINR(Number(withdrawAmount)) : ''}`}
                </span>
              </button>
            </form>
          )}
        </div>

        {/* RIGHT: CONNECTED PAYOUT ACCOUNTS (UPI & BANK) */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="border-b border-slate-200 pb-4">
            <h2 className="text-base font-semibold text-slate-900">Payout Accounts</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Connect and manage your Indian Bank Account (NEFT/IMPS) and UPI VPA.
            </p>
          </div>

          {/* Bank Account Card */}
          <div className="rounded-lg border border-slate-200 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <Building className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Bank Account (NEFT / IMPS)
                  </div>
                  {hasBank ? (
                    <div className="text-xs text-slate-600 mt-1 space-y-0.5">
                      <div className="font-medium text-slate-800">
                        {connectedBank?.bankName} · {connectedBank?.beneficiaryName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        A/C ••••••{connectedBank?.accountNumber.slice(-4)} · IFSC: {connectedBank?.ifscCode}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 mt-0.5">No bank account linked yet.</p>
                  )}
                </div>
              </div>

              <span
                className={`text-[11px] font-medium ${
                  hasBank ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                {hasBank ? 'Connected' : 'Not set'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={openBankModal}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium cursor-pointer"
              >
                {hasBank ? <Edit3 className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                <span>{hasBank ? 'Edit Bank' : 'Connect Bank Account'}</span>
              </button>

              {hasBank && hasUpi && settings?.defaultChannel !== 'BANK_WIRE' && (
                <button
                  type="button"
                  onClick={() => handleSetDefault('BANK_WIRE')}
                  className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium cursor-pointer"
                >
                  Set Default
                </button>
              )}

              {hasBank && (
                confirmDisconnect === 'BANK' ? (
                  <div className="flex items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => handleDisconnectChannel('BANK')}
                      className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                    >
                      Confirm Remove
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDisconnect(null)}
                      className="px-2 py-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDisconnect('BANK')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-rose-600 hover:bg-rose-50 font-medium ml-auto cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Disconnect</span>
                  </button>
                )
              )}
            </div>
          </div>

          {/* UPI VPA Card */}
          <div className="rounded-lg border border-slate-200 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <Smartphone className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">UPI ID (Instant VPA)</div>
                  {hasUpi ? (
                    <div className="text-xs text-slate-600 mt-1 space-y-0.5">
                      <div className="font-mono font-medium text-slate-900">{connectedUpi?.upiId}</div>
                      {connectedUpi?.beneficiaryName && (
                        <div className="text-[11px] text-slate-500">
                          Holder: {connectedUpi.beneficiaryName}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 mt-0.5">No UPI ID linked yet.</p>
                  )}
                </div>
              </div>

              <span
                className={`text-[11px] font-medium ${
                  hasUpi ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                {hasUpi ? 'Connected' : 'Not set'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={openUpiModal}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium cursor-pointer"
              >
                {hasUpi ? <Edit3 className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                <span>{hasUpi ? 'Edit UPI' : 'Connect UPI ID'}</span>
              </button>

              {hasUpi && hasBank && settings?.defaultChannel !== 'UPI' && (
                <button
                  type="button"
                  onClick={() => handleSetDefault('UPI')}
                  className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium cursor-pointer"
                >
                  Set Default
                </button>
              )}

              {hasUpi && (
                confirmDisconnect === 'UPI' ? (
                  <div className="flex items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => handleDisconnectChannel('UPI')}
                      className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                    >
                      Confirm Remove
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDisconnect(null)}
                      className="px-2 py-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDisconnect('UPI')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-rose-600 hover:bg-rose-50 font-medium ml-auto cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Disconnect</span>
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      </div>

      {/* IN-GAME ADS 50% PROFIT STATEMENT */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              In-Game Ad Earnings Summary (50% Share)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Calculated at 50% of net in-game ad revenue across your published titles.
            </p>
          </div>

          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs shrink-0">
            {(
              [
                { id: 'day', label: 'Today' },
                { id: 'month', label: '30 Days' },
                { id: 'year', label: 'This Year' },
                { id: 'total', label: 'All Time' },
              ] as const
            ).map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setActiveTimeframe(tf.id)}
                className={`px-3 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  activeTimeframe === tf.id
                    ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-500 font-medium">Gross In-Game Ads</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-1">
              {formatINR(inGameAdStats.grossRevenue)}
            </div>
          </div>
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-500 font-medium">Network & Hosting Fees</div>
            <div className="text-lg font-bold text-slate-700 font-mono tabular-nums mt-1">
              {formatINR(inGameAdStats.platformDeductions)}
            </div>
          </div>
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-500 font-medium">Net In-Game Ad Pool</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-1">
              {formatINR(inGameAdStats.netAdRevenue)}
            </div>
          </div>
          <div className="p-4 rounded-lg bg-emerald-50/60 border border-emerald-200">
            <div className="text-[11px] text-emerald-800 font-medium">
              Your 50% Profit ({activeTimeframe.toUpperCase()})
            </div>
            <div className="text-lg font-bold text-emerald-700 font-mono tabular-nums mt-1">
              {formatINR(selectedPeriodValue)}
            </div>
          </div>
        </div>

        {perGameStats.length > 0 && (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2.5 px-4">Game</th>
                  <th className="py-2.5 px-4 text-right">Verified Ad Views</th>
                  <th className="py-2.5 px-4 text-right">Net In-Game Ad Revenue</th>
                  <th className="py-2.5 px-4 text-right">Your 50% Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {perGameStats.map((g) => (
                  <tr key={g.gameId} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{g.title}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                      {g.impressions.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatINR(g.netRevenue)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {formatINR(g.creatorProfit50Pct)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* LEDGER & WITHDRAWAL HISTORY TABLE */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Ledger & Withdrawal History</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Statement of earnings credits, pending withdrawals, completed payouts, and rejected transfers.
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search UTR or reference..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono text-slate-900 focus:outline-none focus:border-slate-900 focus:bg-white"
            />
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 text-xs">
          {(
            [
              { id: 'ALL', label: `All (${records.length})` },
              { id: 'SUCCESS', label: `Success (${successCount})` },
              { id: 'PENDING', label: `Pending (${pendingCount})` },
              { id: 'REJECT', label: `Rejected (${rejectCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setHistoryFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer transition-colors ${
                historyFilter === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                <th className="py-2.5 px-4">Reference / ID</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Entry / Destination</th>
                <th className="py-2.5 px-4">Channel</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No transactions match your current filter.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((record) => {
                  const category = mapStatusToCategory(record.status);
                  const refCode = record.payoutReference || record.id;

                  return (
                    <tr key={record.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-slate-800 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{refCode}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyRef(refCode)}
                            title="Copy reference"
                            className="text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            {copiedRef === refCode ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {record.createdAt
                          ? new Date(record.createdAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-800">
                        <div className="font-medium">{record.gameTitle}</div>
                        {record.payoutDestination && (
                          <div className="text-[11px] font-mono text-slate-500">
                            {record.payoutDestination}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {record.payoutMethod === 'UPI'
                          ? 'UPI'
                          : record.payoutMethod === 'BANK_WIRE'
                          ? 'Bank Wire'
                          : 'Ledger Credit'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatINR(record.creatorShare)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {category === 'SUCCESS' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Paid</span>
                          </span>
                        ) : category === 'REJECT' ? (
                          <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Rejected</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            <span>{record.status === 'FINALIZED' ? 'Available' : record.status === 'ESTIMATED' ? 'Estimated' : 'Pending'}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-500 max-w-xs">
                        {category === 'REJECT' ? (
                          <span className="text-rose-700">
                            {record.rejectionReason || 'Verification failed'}
                          </span>
                        ) : record.note ? (
                          <span>{record.note}</span>
                        ) : category === 'SUCCESS' ? (
                          <span>
                            Settled {record.paidAt ? new Date(record.paidAt).toLocaleDateString('en-IN') : ''}
                          </span>
                        ) : (
                          <span>{record.period}</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CONNECT / EDIT PAYOUT ACCOUNT MODAL (BANK ACCOUNT OR UPI) */}
      {connectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 border border-slate-200 shadow-xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                {connectModal === 'BANK' ? (
                  <Building className="w-4 h-4 text-slate-700" />
                ) : (
                  <Smartphone className="w-4 h-4 text-slate-700" />
                )}
                <h3 className="text-sm font-bold text-slate-900">
                  {connectModal === 'BANK'
                    ? 'Connect Indian Bank Account (NEFT / IMPS)'
                    : 'Connect UPI ID (VPA)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConnectModal(null)}
                className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            {connectModal === 'BANK' ? (
              <form onSubmit={handleSaveBankAccount} className="space-y-3.5 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Account Holder Legal Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={bankHolderName}
                    onChange={(e) => setBankHolderName(e.target.value)}
                    placeholder="Full name as on bank passbook"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Bank Name *</label>
                    <input
                      type="text"
                      list="indian-banks-list"
                      required
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g. HDFC Bank"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:border-slate-900"
                    />
                    <datalist id="indian-banks-list">
                      {COMMON_BANKS.map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Account Type *</label>
                    <select
                      value={bankAccountType}
                      onChange={(e) => setBankAccountType(e.target.value as 'SAVINGS' | 'CURRENT')}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-slate-900"
                    >
                      <option value="SAVINGS">Savings Account</option>
                      <option value="CURRENT">Current Account</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Account Number *</label>
                  <input
                    type="text"
                    required
                    value={bankAccountNumber}
                    onChange={(e) => setBankAccountNumber(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="6 to 20 numeric digits"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Confirm Account Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={bankAccountConfirm}
                    onChange={(e) => setBankAccountConfirm(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="Re-enter account number"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">IFSC Code *</label>
                  <input
                    type="text"
                    required
                    maxLength={11}
                    value={bankIfsc}
                    onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
                    placeholder="11 characters, e.g. HDFC0001234"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono uppercase focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setConnectModal(null)}
                    className="px-3.5 py-2 rounded-lg text-slate-600 hover:bg-slate-100 font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingAccount}
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {savingAccount && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save Bank Account</span>
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSaveUpi} className="space-y-3.5 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">UPI ID (VPA) *</label>
                  <input
                    type="text"
                    required
                    value={upiInput}
                    onChange={(e) => setUpiInput(e.target.value.toLowerCase())}
                    placeholder="e.g. yourstudio@okhdfcbank"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono focus:outline-none focus:border-slate-900"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {UPI_HANDLES.map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => appendUpiHandle(h)}
                        className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-[11px] cursor-pointer"
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Registered Beneficiary Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={upiHolderName}
                    onChange={(e) => setUpiHolderName(e.target.value)}
                    placeholder="Name registered on this UPI handle"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setConnectModal(null)}
                    className="px-3.5 py-2 rounded-lg text-slate-600 hover:bg-slate-100 font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingAccount}
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {savingAccount && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save UPI ID</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
