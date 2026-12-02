'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Mail, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import GameVerseLogo from '@/components/ui/GameVerseLogo';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, portal: 'PLAYER' }),
      });
      const data = await res.json().catch(() => ({}));
      setLoading(false);
      if (!res.ok) {
        setErrorMsg(data.error || 'Unable to process password recovery request right now.');
        return;
      }
      setSubmitted(true);
      if (data.resetToken) {
        setResetToken(data.resetToken);
      }
    } catch {
      setLoading(false);
      setErrorMsg('Network error while requesting password recovery.');
    }
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6 bg-white p-8 rounded-3xl border border-slate-200 shadow-xl">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Link href="/auth/login" className="hover:text-slate-900 transition-colors flex items-center gap-1 font-medium">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Sign In</span>
          </Link>
        </div>

        <div className="space-y-2 text-center">
          <GameVerseLogo size="xl" className="mx-auto shadow-lg shadow-indigo-500/25 mb-2" />
          <h1 className="font-heading font-black text-2xl text-slate-900">
            Reset Password
          </h1>
          <p className="text-xs text-slate-500">
            Enter your registered email address to receive password recovery instructions.
          </p>
        </div>

        {submitted ? (
          <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs space-y-3">
            <div className="flex items-center gap-2 text-emerald-700 font-bold">
              <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-600" />
              <span>Password Recovery Dispatched</span>
            </div>
            <p className="text-slate-600 leading-relaxed">
              If an account with <span className="font-semibold text-slate-900">{email}</span> exists, you will receive recovery instructions.
            </p>
            {resetToken && (
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
                <div className="font-mono text-[11px] text-cyan-800 break-all">
                  Test Token: {resetToken}
                </div>
                <Link
                  href={`/auth/reset-password?token=${encodeURIComponent(resetToken)}`}
                  className="inline-block text-xs font-bold text-indigo-600 hover:text-indigo-800 underline underline-offset-2"
                >
                  Open Reset Password Page &rarr;
                </Link>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            <Input
              label="Account Email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.com"
              leftIcon={<Mail className="w-4 h-4" />}
            />
            <Button type="submit" variant="primary" className="w-full" isLoading={loading}>
              Send Recovery Link
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
