'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Wallet,
  Lock,
  CheckCircle2,
  Clock,
  Gamepad2,
  Coins,
  Trophy,
  Shield,
  ArrowRight,
  AlertCircle,
  Building,
  CreditCard,
  Gift,
  Send,
  Trash2,
  Edit3,
  Plus,
  Check,
  X,
  Copy,
  Smartphone,
  ExternalLink,
  ChevronRight,
  Info,
  RefreshCw,
  Search,
  Filter,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { PayoutsSkeleton } from '@/components/ui/Skeleton';

export interface PlayerPayoutMethod {
  id: string;
  userId: string;
  method: 'UPI' | 'BANK_TRANSFER' | 'PAYPAL' | 'GIFT_CARD';
  accountDetails: string;
  beneficiaryName?: string;
  label?: string;
  provider?: 'GPAY' | 'PHONEPE' | 'PAYTM' | 'BHIM' | 'GENERIC_UPI' | 'BANK' | 'PAYPAL' | 'GIFT';
  isDefault?: boolean;
  updatedAt: string;
}

export interface PlayerWallet {
  userId: string;
  availableBalance: number;
  inProcessing: number;
  lifetimeWithdrawn: number;
  totalEarned: number;
  currency: string;
  updatedAt: string;
}

export interface PayoutRequestItem {
  id: string;
  userId: string;
  amount: number;
  currency?: string;
  method: 'UPI' | 'BANK_TRANSFER' | 'PAYPAL' | 'GIFT_CARD';
  accountDetails: string;
  beneficiaryName?: string;
  status: 'PENDING' | 'PROCESSING' | 'PAID' | 'REJECTED';
  requestedAt: string;
  paidAt?: string;
  transactionRef?: string;
  note?: string;
}

interface PlayerStats {
  gamesPlayed: number;
  totalPlayMinutes: number;
  totalWins?: number;
  totalWinnings?: number;
  eligible: boolean;
  calculationStatus: string;
  notice: string;
}

const COMMON_UPI_HANDLES = [
  { handle: '@okhdfcbank', label: 'GPay (HDFC)' },
  { handle: '@okaxis', label: 'GPay (Axis)' },
  { handle: '@oksbi', label: 'GPay (SBI)' },
  { handle: '@ybl', label: 'PhonePe (Yes Bank)' },
  { handle: '@paytm', label: 'Paytm Payments' },
  { handle: '@upi', label: 'BHIM UPI' },
];

export default function PlayerPayoutsPage() {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [wallet, setWallet] = useState<PlayerWallet | null>(null);
  const [savedMethods, setSavedMethods] = useState<PlayerPayoutMethod[]>([]);
  const [selectedMethodId, setSelectedMethodId] = useState<string>('');
  const [requests, setRequests] = useState<PayoutRequestItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Pop-up modal state for selecting payment method (up to 4 UPI IDs)
  const [isSelectMethodModalOpen, setIsSelectMethodModalOpen] = useState(false);

  // Modal / Drawer state for adding or editing account
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMethodId, setEditingMethodId] = useState<string | null>(null);
  const [methodType, setMethodType] = useState<'UPI' | 'BANK_TRANSFER' | 'PAYPAL' | 'GIFT_CARD'>('UPI');
  const [accountDetails, setAccountDetails] = useState('');
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [accountLabel, setAccountLabel] = useState('');
  const [setAsDefault, setSetAsDefault] = useState(false);
  const [savingMethod, setSavingMethod] = useState(false);

  // Amount-Only Payout Request State
  const [amount, setAmount] = useState<string>('500');
  const [requestNote, setRequestNote] = useState('');
  const [submittingPayout, setSubmittingPayout] = useState(false);

  // Table filter and clipboard
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  // Notification banners
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchPayoutData = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/player/payouts');
      if (res.ok) {
        const data = await res.json();
        setStats(data.stats);
        if (data.wallet) {
          setWallet(data.wallet);
        }
        const methods: PlayerPayoutMethod[] = data.savedMethods || (data.savedMethod ? [data.savedMethod] : []);
        setSavedMethods(methods);
        setRequests(data.requests || []);

        // Default to primary method or first method if not yet selected
        const defaultMethod = methods.find((m) => m.isDefault) || methods[0];
        if (defaultMethod && !selectedMethodId) {
          setSelectedMethodId(defaultMethod.id);
        } else if (defaultMethod && !methods.some((m) => m.id === selectedMethodId)) {
          setSelectedMethodId(defaultMethod.id);
        }
      } else {
        setErrorMessage('Unable to load payout account data right now. Please try refreshing.');
      }
    } catch (err) {
      console.error('Failed to load player payouts:', err);
      setErrorMessage('Network error while loading payout account data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      fetchPayoutData();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [isAuthenticated, authLoading]);

  // Copy reference with feedback
  const handleCopyRef = async (refText: string) => {
    try {
      await navigator.clipboard?.writeText(refText);
      setCopiedRef(refText);
      setTimeout(() => {
        setCopiedRef((prev) => (prev === refText ? null : prev));
      }, 2000);
    } catch {
      setErrorMessage('Failed to copy reference ID to clipboard.');
    }
  };

  // Open Modal for New Method
  const handleOpenAddModal = () => {
    if (savedMethods.length >= 4) {
      setErrorMessage('Maximum 4 payout accounts / UPI IDs can be linked at a time. Please remove or update an existing account.');
      return;
    }
    setEditingMethodId(null);
    setMethodType('UPI');
    setAccountDetails('');
    setBeneficiaryName('');
    setAccountLabel('');
    setSetAsDefault(savedMethods.length === 0);
    setIsModalOpen(true);
    setErrorMessage(null);
  };

  // Open Modal for Editing Existing Method
  const handleOpenEditModal = (method: PlayerPayoutMethod) => {
    setEditingMethodId(method.id);
    setMethodType(method.method);
    setAccountDetails(method.accountDetails);
    setBeneficiaryName(method.beneficiaryName || '');
    setAccountLabel(method.label || '');
    setSetAsDefault(Boolean(method.isDefault));
    setIsModalOpen(true);
    setErrorMessage(null);
  };

  // Save / Update Payout Method
  const handleSaveMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountDetails.trim()) {
      setErrorMessage('Please enter valid payout account details.');
      return;
    }

    setSavingMethod(true);
    setSuccessMessage(null);
    setErrorMessage(null);

    try {
      const res = await fetch('/api/player/payouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SAVE_METHOD',
          id: editingMethodId || undefined,
          addNew: !editingMethodId,
          method: methodType,
          accountDetails: accountDetails.trim(),
          beneficiaryName: beneficiaryName.trim() || undefined,
          label: accountLabel.trim() || undefined,
          isDefault: setAsDefault,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setIsModalOpen(false);
        setSuccessMessage(
          editingMethodId
            ? 'Payout account successfully updated!'
            : 'New payout account linked successfully! You can select this account for instant withdrawals.'
        );
        await fetchPayoutData();
        if (data.savedMethod?.id) {
          setSelectedMethodId(data.savedMethod.id);
        }
      } else {
        setErrorMessage(data.error || 'Failed to save payout method.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error saving payout method.');
    } finally {
      setSavingMethod(false);
    }
  };

  // Make an account the primary default
  const handleSetPrimary = async (methodId: string) => {
    try {
      const res = await fetch('/api/player/payouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SET_DEFAULT',
          methodId,
        }),
      });
      if (res.ok) {
        setSelectedMethodId(methodId);
        setSuccessMessage('Primary payout account updated.');
        await fetchPayoutData();
      }
    } catch (err: any) {
      setErrorMessage('Could not update primary account.');
    }
  };

  // Delete a specific method
  const handleDeleteMethod = async (methodId: string, label: string) => {
    if (!window.confirm(`Are you sure you want to remove this payout account (${label})?`)) return;

    try {
      const res = await fetch('/api/player/payouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'DELETE_METHOD',
          methodId,
        }),
      });

      if (res.ok) {
        setSuccessMessage('Payout account removed.');
        await fetchPayoutData();
      } else {
        const data = await res.json();
        setErrorMessage(data.error || 'Failed to remove payout account.');
      }
    } catch (err: any) {
      setErrorMessage('Error removing payout account.');
    }
  };

  // Submit Payout Request
  const handleSubmitPayoutRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savedMethods.length === 0) {
      setErrorMessage('Please link at least one UPI ID or payout account before requesting a withdrawal.');
      handleOpenAddModal();
      return;
    }

    const numAmount = Number(amount);
    if (!numAmount || numAmount < 500) {
      setErrorMessage('Minimum withdrawal amount is ₹500. Withdrawals below ₹500 are not permitted.');
      return;
    }

    if ((wallet?.availableBalance ?? 0) < 500) {
      setErrorMessage(
        `Your available balance is ₹${(wallet?.availableBalance ?? 0).toFixed(2)}. A minimum balance of ₹500 is required to withdraw (Remaining needed: ₹${Math.max(0, 500 - (wallet?.availableBalance ?? 0)).toFixed(2)}).`
      );
      return;
    }

    if (numAmount > (wallet?.availableBalance ?? 0)) {
      setErrorMessage(
        `Withdrawal amount cannot exceed your available balance of ₹${(wallet?.availableBalance ?? 0).toFixed(2)}.`
      );
      return;
    }

    setSubmittingPayout(true);
    setSuccessMessage(null);
    setErrorMessage(null);

    try {
      const res = await fetch('/api/player/payouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'REQUEST_PAYOUT',
          methodId: selectedMethodId || undefined,
          amount: numAmount,
          note: requestNote.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setSuccessMessage(`Withdrawal request for ₹${numAmount} submitted successfully! Your settlement is queued for instant processing.`);
        setRequestNote('');
        await fetchPayoutData();
      } else {
        setErrorMessage(data.error || 'Failed to submit withdrawal request.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error processing payout request.');
    } finally {
      setSubmittingPayout(false);
    }
  };

  const formatPlaytime = (minutes: number) => {
    if (!minutes || minutes < 1) return '0 min';
    if (minutes < 60) return `${minutes} mins`;
    const hours = Math.floor(minutes / 60);
    const remainingMins = Math.round(minutes % 60);
    return `${hours}h ${remainingMins}m`;
  };

  // Helper for provider branding
  const getProviderInfo = (method: PlayerPayoutMethod) => {
    if (method.method === 'UPI') {
      const details = method.accountDetails.toLowerCase();
      if (details.includes('@okhdfcbank') || details.includes('@okaxis') || details.includes('@oksbi') || details.includes('@okicici')) {
        return {
          brand: 'Google Pay',
          badgeClass: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
          dotClass: 'bg-emerald-400',
          icon: Smartphone,
        };
      }
      if (details.includes('@ybl') || details.includes('@ibl') || details.includes('@axl')) {
        return {
          brand: 'PhonePe',
          badgeClass: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30',
          dotClass: 'bg-indigo-400',
          icon: Smartphone,
        };
      }
      if (details.includes('@paytm')) {
        return {
          brand: 'Paytm',
          badgeClass: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30',
          dotClass: 'bg-cyan-400',
          icon: Smartphone,
        };
      }
      if (details.includes('@upi')) {
        return {
          brand: 'BHIM UPI',
          badgeClass: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
          dotClass: 'bg-amber-400',
          icon: Coins,
        };
      }
      return {
        brand: 'UPI',
        badgeClass: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
        dotClass: 'bg-emerald-400',
        icon: Coins,
      };
    }

    if (method.method === 'BANK_TRANSFER') {
      return {
        brand: 'Bank Wire',
        badgeClass: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
        dotClass: 'bg-blue-400',
        icon: Building,
      };
    }

    if (method.method === 'PAYPAL') {
      return {
        brand: 'PayPal',
        badgeClass: 'bg-sky-500/10 text-sky-400 border-sky-500/30',
        dotClass: 'bg-sky-400',
        icon: CreditCard,
      };
    }

    return {
      brand: 'Gift Card',
      badgeClass: 'bg-purple-500/10 text-purple-400 border-purple-500/30',
      dotClass: 'bg-purple-400',
      icon: Gift,
    };
  };

  const selectedMethod = savedMethods.find((m) => m.id === selectedMethodId) || savedMethods[0];

  const filteredRequests = requests.filter((r) => {
    if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchRef = r.transactionRef?.toLowerCase().includes(q);
      const matchAcc = r.accountDetails.toLowerCase().includes(q);
      const matchAmt = r.amount.toString().includes(q);
      return matchRef || matchAcc || matchAmt;
    }
    return true;
  });

  // LOADING SKELETON
  if (authLoading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="animate-pulse space-y-6">
          <div className="h-6 w-36 bg-slate-200 rounded-md" />
          <div className="h-28 bg-white rounded-2xl border border-slate-200 shadow-xs" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="h-24 bg-white rounded-2xl border border-slate-200 shadow-xs" />
            <div className="h-24 bg-white rounded-2xl border border-slate-200 shadow-xs" />
          </div>
          <div className="h-80 bg-white rounded-2xl border border-slate-200 shadow-xs" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-8 space-y-5 animate-fade-in text-slate-800">
      {/* Top Header & Platform Gateway Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <span>Rewards & Payouts</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Link up to 4 UPI IDs or accounts, transfer your gameplay earnings, and track real-time settlement status.
          </p>
        </div>

        {isAuthenticated && (
          <div className="flex items-center gap-3">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-mono text-[11px] text-slate-700 font-semibold">Instant Payouts: Active</span>
            </div>

            <button
              onClick={fetchPayoutData}
              title="Refresh Payout Data"
              className="w-9 h-9 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer shadow-xs"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {/* Unauthenticated State (Matching Favorites & History design) */}
      {!authLoading && !isAuthenticated ? (
        <div className="bg-white rounded-3xl p-8 sm:p-12 border border-slate-200 text-center max-w-xl mx-auto space-y-4 shadow-sm">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 mx-auto">
            <Coins className="w-8 h-8" />
          </div>
          <h2 className="font-heading font-bold text-xl text-slate-900">
            Sign In to Access Your Payouts
          </h2>
          <p className="text-slate-600 text-xs sm:text-sm leading-relaxed">
            Create a free Gamer account or sign in to track your gaming rewards, view wallet balance, and withdraw instant earnings.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <Link
              href="/auth/login?redirect=/player/payouts"
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-6 py-2.5 rounded-xl shadow-xs transition-all active:scale-95"
            >
              Sign In
            </Link>
            <Link
              href="/auth/signup"
              className="bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold px-6 py-2.5 rounded-xl border border-slate-200 transition-colors"
            >
              Create Account
            </Link>
          </div>
        </div>
      ) : loading ? (
        <PayoutsSkeleton />
      ) : (
        <>

      {/* FinTech Account Balance Hero Panel (Stripe / Deel Standard) */}
      <div className="bg-white rounded-2xl p-6 sm:p-7 border border-slate-200 shadow-xs relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 relative z-10">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Total Available Account Balance
              </span>
              {(wallet?.availableBalance ?? 0) < 500 ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                  <Lock className="w-3 h-3" />
                  <span>
                    Need ₹{Math.max(0, 500 - (wallet?.availableBalance ?? 0)).toFixed(2)} to Unlock (Min ₹500)
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Ready for Instant Withdrawal (Min ₹500 Met)</span>
                </span>
              )}
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-3xl sm:text-4xl font-extrabold text-slate-900 font-mono tracking-tight">
                ₹
                {Number(wallet?.availableBalance ?? 0).toLocaleString('en-IN', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
              <span className="text-xs text-slate-500 font-medium">INR</span>
            </div>

            <p className="text-xs text-slate-500">
              Verified play reward balance available to withdraw to your linked UPI ID or bank account.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-6 pt-3 sm:pt-0 border-t sm:border-t-0 sm:border-l border-slate-200 sm:pl-6 text-xs">
            <div>
              <span className="text-slate-500 text-[11px] block">In Processing</span>
              <span className="font-mono font-bold text-cyan-700 text-sm">
                ₹{Number(wallet?.inProcessing ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
              <span className="text-[10px] text-slate-400 block">Pending clearance</span>
            </div>

            <div>
              <span className="text-slate-500 text-[11px] block">Total Withdrawn</span>
              <span className="font-mono font-bold text-emerald-700 text-sm">
                ₹
                {Number(wallet?.lifetimeWithdrawn ?? 0).toLocaleString('en-IN', {
                  minimumFractionDigits: 2,
                })}
              </span>
              <span className="text-[10px] text-slate-400 block">Payouts settled</span>
            </div>

            <div>
              <span className="text-slate-500 text-[11px] block">Lifetime Earned</span>
              <span className="font-mono font-bold text-slate-900 text-sm">
                ₹
                {Number(wallet?.totalEarned ?? 0).toLocaleString('en-IN', {
                  minimumFractionDigits: 2,
                })}
              </span>
              <span className="text-[10px] text-slate-400 block">All-time rewards</span>
            </div>
          </div>
        </div>
      </div>

      {/* Hero Metric Cards (Stripe / Deel Style) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-slate-200 flex items-center justify-between shadow-xs">
          <div>
            <span className="text-xs font-medium text-slate-500 block uppercase tracking-wider">
              Games Played
            </span>
            <div className="text-2xl font-bold text-slate-900 mt-1 font-mono">
              {stats?.gamesPlayed ?? 0}
            </div>
            <span className="text-[11px] text-emerald-700 flex items-center gap-1 mt-1 font-medium">
              <Check className="w-3.5 h-3.5 text-emerald-600" />
              <span>Verified Gameplay History</span>
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-700">
            <Gamepad2 className="w-5 h-5 text-cyan-600" />
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 flex items-center justify-between shadow-xs">
          <div>
            <span className="text-xs font-medium text-slate-500 block uppercase tracking-wider">
              Total Winnings
            </span>
            <div className="text-2xl font-bold text-slate-900 mt-1 font-mono flex items-baseline gap-1.5">
              <span>{stats?.totalWins ?? stats?.totalWinnings ?? 0}</span>
              <span className="text-xs font-sans font-normal text-slate-500">wins</span>
            </div>
            <span className="text-[11px] text-amber-700 flex items-center gap-1 mt-1 font-medium">
              <Trophy className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>Verified Game Victories</span>
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shadow-xs">
            <Trophy className="w-5 h-5 text-amber-500" />
          </div>
        </div>
      </div>

      {/* Global Alerts */}
      {successMessage && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm flex items-center justify-between shadow-xs animate-fade-in">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMessage}</span>
          </div>
          <button
            onClick={() => setSuccessMessage(null)}
            className="text-emerald-700 hover:text-emerald-900 font-bold ml-4 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-center justify-between shadow-xs animate-fade-in">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            onClick={() => setErrorMessage(null)}
            className="text-rose-700 hover:text-rose-900 font-bold ml-4 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* MAIN TWO-COLUMN WORKFLOW SECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: WITHDRAWAL FORM */}
        <div className="lg:col-span-8 space-y-6">
          {/* WITHDRAWAL ACTION PANEL */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-600" />
                  <span>Withdraw Rewards</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Funds are disbursed directly to your active UPI ID via IMPS instant clearing.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (savedMethods.length === 0) {
                    handleOpenAddModal();
                  } else {
                    setIsSelectMethodModalOpen(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold transition-all active:scale-95 cursor-pointer self-start sm:self-auto"
              >
                <Coins className="w-3.5 h-3.5" />
                <span>Select Payment Method ({savedMethods.length}/4)</span>
              </button>
            </div>

            <form onSubmit={handleSubmitPayoutRequest} className="space-y-5">
              {/* Payment Method Selector Card (Triggers Pop-up Modal) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Receiving Account
                  </label>
                  <span className="text-[11px] text-slate-500 font-mono">
                    {savedMethods.length}/4 UPI IDs linked
                  </span>
                </div>

                {selectedMethod ? (
                  <div
                    onClick={() => setIsSelectMethodModalOpen(true)}
                    className="p-4 rounded-xl bg-slate-50 border border-slate-200 hover:border-slate-300 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${getProviderInfo(selectedMethod).badgeClass}`}>
                        {React.createElement(getProviderInfo(selectedMethod).icon, { className: 'w-5 h-5' })}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 font-mono truncate">
                            {selectedMethod.accountDetails}
                          </span>
                          {selectedMethod.isDefault && (
                            <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 shrink-0">
                              Primary
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 truncate">
                          {getProviderInfo(selectedMethod).brand} &bull; {selectedMethod.label || selectedMethod.beneficiaryName || 'Verified Payout Account'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsSelectMethodModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white group-hover:bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700 transition-colors cursor-pointer shadow-xs"
                      >
                        <Coins className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Select Payment Method</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={() => {
                      if (savedMethods.length === 0) {
                        handleOpenAddModal();
                      } else {
                        setIsSelectMethodModalOpen(true);
                      }
                    }}
                    className="p-4 rounded-xl border border-dashed border-amber-300 bg-amber-50/50 hover:bg-amber-50 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                        <AlertCircle className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-xs sm:text-sm font-semibold text-amber-900">
                          No Payout Method Selected
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          Click to select or link up to 4 UPI IDs (Google Pay, PhonePe, Paytm, BHIM)
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenAddModal();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors shrink-0 cursor-pointer shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Link UPI ID</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Minimum Balance Requirement / Progress Box if balance < 500 */}
              {(wallet?.availableBalance ?? 0) < 500 && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-amber-800 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5" />
                      <span>Minimum Withdrawal Threshold: ₹500.00</span>
                    </span>
                    <span className="font-mono text-amber-800 font-bold">
                      {Math.min(100, Math.round(((wallet?.availableBalance ?? 0) / 500) * 100))}% Completed
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden border border-slate-300">
                    <div
                      className="h-full bg-gradient-to-r from-amber-500 to-amber-400 rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(5, Math.round(((wallet?.availableBalance ?? 0) / 500) * 100))
                        )}%`,
                      }}
                    />
                  </div>

                  <p className="text-[11px] text-slate-700 leading-relaxed">
                    Your current available balance is <strong className="text-slate-900 font-mono">₹{(wallet?.availableBalance ?? 0).toFixed(2)}</strong>. A minimum balance of <strong className="text-amber-800 font-mono">₹500.00</strong> is required before submitting a withdrawal (Remaining needed: <strong className="text-slate-900 font-mono">₹{Math.max(0, 500 - (wallet?.availableBalance ?? 0)).toFixed(2)}</strong>). Play games on GameVerse to reach the ₹500 threshold!
                  </p>
                </div>
              )}

              {/* Amount Input */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                      Withdrawal Amount (₹ INR)
                    </label>
                    <span className="text-[10px] font-mono bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded font-semibold">
                      Min: ₹500
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">
                      Available:{' '}
                      <strong className="text-emerald-700 font-mono">
                        ₹{Number(wallet?.availableBalance ?? 0).toFixed(2)}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setAmount(String(Math.floor(wallet?.availableBalance ?? 0)))}
                      className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-colors cursor-pointer"
                    >
                      Use Max
                    </button>
                  </div>
                </div>

                <div className="relative max-w-sm">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-semibold text-lg">
                    ₹
                  </span>
                  <input
                    type="number"
                    min="500"
                    step="1"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="500"
                    required
                    className={`w-full bg-slate-50 border rounded-xl pl-9 pr-4 py-2.5 text-xl font-bold text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white transition-all font-mono ${
                      Number(amount) < 500 || Number(amount) > (wallet?.availableBalance ?? 0)
                        ? 'border-amber-400 focus:border-amber-500 focus:ring-1 focus:ring-amber-500'
                        : 'border-slate-300 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500'
                    }`}
                  />
                </div>

                {/* Amount Feedback Message */}
                {Number(amount) < 500 ? (
                  <p className="text-[11px] text-amber-700 font-medium flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Minimum withdrawal amount is ₹500.00. Withdrawals below ₹500 are not permitted.
                    </span>
                  </p>
                ) : Number(amount) > (wallet?.availableBalance ?? 0) ? (
                  <p className="text-[11px] text-rose-700 font-medium flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Withdrawal amount cannot exceed your available balance of ₹
                      {(wallet?.availableBalance ?? 0).toFixed(2)}.
                    </span>
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Remaining balance after this withdrawal:{' '}
                    <strong className="text-slate-800 font-mono">
                      ₹
                      {Math.max(
                        0,
                        (wallet?.availableBalance ?? 0) - Number(amount || 0)
                      ).toFixed(2)}
                    </strong>
                  </p>
                )}

                {/* Quick Presets (Min ₹500) */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs text-slate-500">Quick Presets:</span>
                  {['500', '1000', '1500', '2000', '5000'].map((amt) => (
                    <button
                      type="button"
                      key={amt}
                      onClick={() => setAmount(amt)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold font-mono border transition-all cursor-pointer ${
                        amount === amt
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                      }`}
                    >
                      ₹{amt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Transparent Fee & Settlement Breakdown */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span>Gross Payout:</span>
                  <span className="font-mono text-slate-900 font-semibold">₹{Number(amount || 0).toFixed(2)}</span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Minimum Threshold:</span>
                  <span className="font-mono text-amber-700 font-medium">₹500.00 (Enforced)</span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Platform Fee (Gamer Rewards Promo):</span>
                  <span className="font-mono text-emerald-700 font-medium">₹0.00 (Free)</span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Estimated Processing Speed:</span>
                  <span className="text-slate-800 font-medium">Instant (under 5 mins via IMPS / UPI)</span>
                </div>
              </div>

              {/* Optional Memo */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Optional Note / Reference
                </label>
                <input
                  type="text"
                  value={requestNote}
                  onChange={(e) => setRequestNote(e.target.value)}
                  placeholder="e.g. Tournament reward settlement"
                  maxLength={150}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              {/* Submit CTA */}
              <button
                type="submit"
                disabled={
                  submittingPayout ||
                  savedMethods.length === 0 ||
                  !amount ||
                  Number(amount) < 500 ||
                  Number(amount) > (wallet?.availableBalance ?? 0) ||
                  (wallet?.availableBalance ?? 0) < 500
                }
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm px-8 py-3 rounded-xl transition-all shadow-xs active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>
                  {submittingPayout
                    ? 'Submitting Withdrawal...'
                    : (wallet?.availableBalance ?? 0) < 500
                    ? `Minimum ₹500 Required (Need ₹${Math.max(0, 500 - (wallet?.availableBalance ?? 0)).toFixed(2)} more)`
                    : Number(amount) < 500
                    ? 'Minimum Withdrawal is ₹500'
                    : `Withdraw ₹${Number(amount || 0).toFixed(2)} via ${
                        selectedMethod ? selectedMethod.accountDetails : 'Selected Account'
                      }`}
                </span>
              </button>
            </form>
          </div>
        </div>

        {/* RIGHT COLUMN: FINTECH RULES & TRUST WIDGET */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4 text-xs">
            <h3 className="font-semibold text-slate-900 flex items-center gap-2 text-sm border-b border-slate-100 pb-3">
              <Shield className="w-4 h-4 text-emerald-600" />
              <span>How GameVerse Payouts Work</span>
            </h3>

            <div className="space-y-3 text-slate-600">
              <div className="flex items-start gap-2.5">
                <div className="w-5 h-5 rounded-full bg-slate-100 text-slate-700 font-bold flex items-center justify-center shrink-0 text-[10px]">
                  1
                </div>
                <p className="leading-snug">
                  <strong className="text-slate-900">Play Games:</strong> Your play time and game earnings are automatically calculated and added to your balance.
                </p>
              </div>

              <div className="flex items-start gap-2.5">
                <div className="w-5 h-5 rounded-full bg-slate-100 text-slate-700 font-bold flex items-center justify-center shrink-0 text-[10px]">
                  2
                </div>
                <p className="leading-snug">
                  <strong className="text-slate-900">Link 4 UPI Accounts:</strong> You can add up to 4 UPI IDs (e.g. personal GPay, PhonePe, Paytm, or bank).
                </p>
              </div>

              <div className="flex items-start gap-2.5">
                <div className="w-5 h-5 rounded-full bg-slate-100 text-slate-700 font-bold flex items-center justify-center shrink-0 text-[10px]">
                  3
                </div>
                <p className="leading-snug">
                  <strong className="text-slate-900">Min ₹500 Withdrawal:</strong> Withdrawals start at ₹500. If your balance is under ₹500, play games to complete the ₹500 threshold, then withdraw instantly with 1-click direct transfer.
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-1 text-[11px] text-slate-500">
              <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>Direct UPI Transfer (GPay, PhonePe, Paytm)</span>
              </div>
              <p>We never ask for your bank PIN, password, or OTP. Payouts are credit-only.</p>
            </div>
          </div>

          {/* Quick Support Card */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2 text-xs">
            <h4 className="font-semibold text-slate-900">Need Settlement Help?</h4>
            <p className="text-slate-500 text-[11px] leading-relaxed">
              If a payout takes longer than 2 hours or if your UPI ID changes, reach out to our community support desk.
            </p>
            <Link
              href="/player/profile"
              className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-medium pt-1"
            >
              <span>View Gamer Profile Settings</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* 3. TRANSACTION ACTIVITY & SETTLEMENT HISTORY TABLE (STRIPE / WISE STYLE) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden space-y-0">
        {/* Controls & Search Header */}
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <span>Withdrawal & Settlement Activity</span>
              <span className="text-xs font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                {requests.length} records
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              History of all withdrawal requests submitted from your account with real-time settlement status.
            </p>
          </div>

          {/* Search + Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search UTR or account..."
                className="bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:bg-white w-44"
              />
            </div>

            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 flex-wrap">
              {['ALL', 'PAID', 'PROCESSING', 'PENDING', 'REJECTED'].map((status) => (
                <button
                  type="button"
                  key={status}
                  onClick={() => setStatusFilter(status)}
                  className={`text-[11px] font-medium px-2.5 py-1 rounded transition-colors cursor-pointer ${
                    statusFilter === status
                      ? 'bg-white text-slate-900 font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status === 'PAID' ? 'Settled' : status}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Real Table */}
        <div className="overflow-x-auto">
          {filteredRequests.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-2">
              <Coins className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="text-sm font-semibold text-slate-800">No withdrawal records found</div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {requests.length === 0
                  ? 'Your submitted withdrawal requests will appear here with live tracking and UTR transaction numbers.'
                  : 'No transactions match the selected filter.'}
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase font-semibold text-[10px] tracking-wider">
                <tr>
                  <th className="px-5 py-3.5">Requested Date</th>
                  <th className="px-5 py-3.5">Amount</th>
                  <th className="px-5 py-3.5">Payout Destination</th>
                  <th className="px-5 py-3.5">UTR / Reference ID</th>
                  <th className="px-5 py-3.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredRequests.map((r) => {
                  const isPaid = r.status === 'PAID';
                  const isProcessing = r.status === 'PROCESSING';
                  const isPending = r.status === 'PENDING';
                  const isRejected = r.status === 'REJECTED';
                  const refId = r.transactionRef || 'TXN-GV-PENDING';
                  const isCopied = copiedRef === refId;

                  return (
                    <tr key={r.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-5 py-4 whitespace-nowrap text-slate-800 font-medium">
                        {new Date(r.requestedAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                        <span className="text-slate-400 text-[10px] block">
                          {new Date(r.requestedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </td>

                      <td className="px-5 py-4 whitespace-nowrap font-mono font-bold text-sm text-slate-900">
                        ₹{Number(r.amount || 100).toFixed(2)}
                      </td>

                      <td className="px-5 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-900 text-xs font-semibold">{r.accountDetails}</span>
                          <span className="text-[10px] font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                            {r.method.replace('_', ' ')}
                          </span>
                        </div>
                        {r.beneficiaryName && (
                          <span className="text-[11px] text-slate-500 block">
                            {r.beneficiaryName}
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleCopyRef(refId)}
                          title="Click to copy UTR reference"
                          className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-600 hover:text-slate-900 bg-slate-50 px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <span>{refId}</span>
                          {isCopied ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3 text-slate-400" />
                          )}
                        </button>
                      </td>

                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        {isPaid && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            <span>Successfully Paid</span>
                          </span>
                        )}

                        {isProcessing && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-cyan-50 text-cyan-800 border border-cyan-200">
                            <Clock className="w-3.5 h-3.5 animate-spin text-cyan-600" />
                            <span>Processing Payout</span>
                          </span>
                        )}

                        {isPending && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                            <Clock className="w-3.5 h-3.5 text-amber-600" />
                            <span>Pending Review</span>
                          </span>
                        )}

                        {isRejected && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                            <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                            <span>Rejected</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* 4. POP-UP MODAL: SELECT PAYMENT METHOD (UP TO 4 UPI IDs) */}
      {isSelectMethodModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden space-y-4 p-6 animate-scale-up">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Coins className="w-4 h-4 text-emerald-600" />
                    <span>Select Payment Method</span>
                  </h3>
                  <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                    {savedMethods.length}/4 Linked
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Choose which UPI ID will receive your withdrawal, or manage up to 4 accounts.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsSelectMethodModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body: List of Saved Accounts */}
            <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
              {savedMethods.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-slate-200 bg-slate-50 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-600 flex items-center justify-center mx-auto">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900">No Payout Accounts Linked</p>
                    <p className="text-xs text-slate-500 max-w-xs mx-auto">
                      Link your first Google Pay, PhonePe, Paytm, BHIM, or Bank Account to withdraw your earnings.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSelectMethodModalOpen(false);
                      handleOpenAddModal();
                    }}
                    className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-5 py-2.5 rounded-xl transition-all shadow-md shadow-emerald-600/20 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Link First UPI ID (Slot 1 of 4)</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {savedMethods.map((m) => {
                    const info = getProviderInfo(m);
                    const ProviderIcon = info.icon;
                    const isSelected = selectedMethodId === m.id || (!selectedMethodId && m.isDefault);

                    return (
                      <div
                        key={m.id}
                        onClick={() => setSelectedMethodId(m.id)}
                        className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'bg-emerald-50/60 border-emerald-500 shadow-xs ring-1 ring-emerald-400/30'
                            : 'bg-slate-50/60 border-slate-200 hover:border-slate-300 text-slate-700'
                        }`}
                      >
                        {/* Left: Radio indicator + Provider badge + Details */}
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? 'border-emerald-500 bg-emerald-500 text-white'
                                : 'border-slate-300 bg-transparent'
                            }`}
                          >
                            {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>

                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${info.badgeClass}`}>
                            <ProviderIcon className="w-4 h-4" />
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs sm:text-sm font-semibold text-slate-900 font-mono truncate">
                                {m.accountDetails}
                              </span>
                              {m.isDefault && (
                                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded border border-emerald-200 shrink-0">
                                  Primary
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 truncate">
                              {info.brand} &bull; {m.label || m.beneficiaryName || 'Verified Payout Account'}
                            </p>
                          </div>
                        </div>

                        {/* Right: Actions (Set Primary, Edit, Delete) */}
                        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          {!m.isDefault && (
                            <button
                              type="button"
                              onClick={() => handleSetPrimary(m.id)}
                              className="text-[10px] font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 px-2 py-1 rounded transition-colors cursor-pointer"
                            >
                              Make Primary
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setIsSelectMethodModalOpen(false);
                              handleOpenEditModal(m);
                            }}
                            title="Edit Account Details"
                            className="w-7 h-7 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 hover:text-cyan-700 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteMethod(m.id, m.label || m.accountDetails)}
                            title="Remove Account"
                            className="w-7 h-7 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {/* Add New Slot inside Modal if < 4 */}
                  {savedMethods.length < 4 && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsSelectMethodModalOpen(false);
                        handleOpenAddModal();
                      }}
                      className="w-full p-3 rounded-xl border border-dashed border-slate-200 hover:border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-all flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-4 h-4 text-emerald-600" />
                      <span>Add Another UPI ID (Slot {savedMethods.length + 1} of 4)</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
              <span className="text-slate-500 text-[11px]">
                {savedMethods.length < 4
                  ? `${4 - savedMethods.length} empty slot(s) remaining`
                  : 'All 4 payout slots linked'}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsSelectMethodModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => setIsSelectMethodModalOpen(false)}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-all shadow-md shadow-emerald-600/20 active:scale-95 cursor-pointer"
                >
                  Confirm Selection
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. MODAL / DIALOG: ADD OR EDIT PAYOUT ACCOUNT (UP TO 4 SLOTS) */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden space-y-5 p-6 animate-scale-up">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingMethodId
                    ? 'Edit Payout Account'
                    : `Link Payout Account (Slot ${savedMethods.length + 1} of 4)`}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Save up to 4 UPI IDs or payment accounts for instant withdrawals.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveMethod} className="space-y-4">
              {/* Method Selector Tabs */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
                  Payout Method
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMethodType('UPI')}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                      methodType === 'UPI'
                        ? 'bg-emerald-50 border-emerald-500/50 text-emerald-700'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>UPI (GPay / PhonePe / Paytm)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMethodType('BANK_TRANSFER')}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                      methodType === 'BANK_TRANSFER'
                        ? 'bg-blue-50 border-blue-500/50 text-blue-700'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Building className="w-3.5 h-3.5" />
                    <span>Bank Account (IMPS)</span>
                  </button>
                </div>
              </div>

              {/* UPI ID / Account Details Input */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  {methodType === 'UPI' ? 'UPI ID / VPA' : 'Bank Account & IFSC'}
                </label>
                <input
                  type="text"
                  value={accountDetails}
                  onChange={(e) => setAccountDetails(e.target.value)}
                  placeholder={
                    methodType === 'UPI'
                      ? 'e.g. yourname@okhdfcbank or 9876543210@paytm'
                      : 'Account No., IFSC Code'
                  }
                  required
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-500 focus:bg-white font-mono"
                />

                {/* Quick Handle Chips for UPI */}
                {methodType === 'UPI' && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] text-slate-500">Quick Handle:</span>
                    {COMMON_UPI_HANDLES.map((h) => (
                      <button
                        type="button"
                        key={h.handle}
                        onClick={() => {
                          const prefix = accountDetails.includes('@')
                            ? accountDetails.split('@')[0]
                            : accountDetails || 'user';
                          setAccountDetails(`${prefix}${h.handle}`);
                        }}
                        className="text-[10px] font-mono bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 border border-slate-200 px-2 py-0.5 rounded cursor-pointer transition-colors"
                      >
                        {h.handle}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Account Nickname / Label */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Account Nickname / Label (Optional)
                </label>
                <input
                  type="text"
                  value={accountLabel}
                  onChange={(e) => setAccountLabel(e.target.value)}
                  placeholder="e.g. My Personal GPay, PhonePe Secondary"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              {/* Account Holder Name */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Beneficiary Name (Account Holder Name)
                </label>
                <input
                  type="text"
                  value={beneficiaryName}
                  onChange={(e) => setBeneficiaryName(e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              {/* Default Checkbox */}
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="setAsDefaultCheck"
                  checked={setAsDefault}
                  onChange={(e) => setSetAsDefault(e.target.checked)}
                  className="w-4 h-4 rounded bg-slate-100 border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <label htmlFor="setAsDefaultCheck" className="text-xs text-slate-600 cursor-pointer">
                  Set this as my primary payout account
                </label>
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={savingMethod}
                  className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-6 py-2 rounded-xl transition-all shadow-md shadow-emerald-600/20 active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{savingMethod ? 'Saving Account...' : 'Save Payout Account'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
