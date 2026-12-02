'use client';

import React, { useState, useEffect } from 'react';
import { HelpCircle, Send, CheckCircle2, MessageSquare, BookOpen, Clock, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import DeveloperLogo from '@/components/ui/DeveloperLogo';

export default function DeveloperSupportPage() {
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<'PUBLISHING' | 'MONETIZATION' | 'TECHNICAL' | 'GENERAL'>('TECHNICAL');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [tickets, setTickets] = useState<any[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(true);

  useEffect(() => {
    fetch('/api/developer/support')
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(data?.error || 'Failed to load support history.');
        }
        return data;
      })
      .then((data) => {
        if (data && Array.isArray(data.data)) {
          setTickets(data.data);
        }
      })
      .catch((err: any) => {
        setErrorMsg(err?.message || 'Unable to load support history right now.');
      })
      .finally(() => setLoadingTickets(false));
  }, []);

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setSubmitted(false);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/developer/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, category, message }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setErrorMsg(data.error || 'Could not submit your support ticket. Please try again.');
        return;
      }

      if (data.data) {
        setTickets((prev) => [data.data, ...prev]);
      }
      setSubject('');
      setMessage('');
      setSubmitted(true);
      setTimeout(() => setSubmitted(false), 4000);
    } catch {
      setErrorMsg('Network error while submitting support ticket. Please check your connection and retry.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header */}
      <div className="flex items-center gap-4 border-b border-slate-200 pb-6">
        <DeveloperLogo size="lg" />
        <div>
          <h1 className="font-heading font-black text-2xl sm:text-3xl text-slate-900">
            Developer Support & Publishing Guides
          </h1>
          <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
            Submit technical inquiries directly to the platform engineering and QA review team.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {submitted && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>Support ticket successfully submitted. Our team typically responds within 24 hours.</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Ticket Submission Form (7 Cols) */}
        <div className="lg:col-span-7 space-y-6">
          <form onSubmit={handleSubmitTicket} className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-xs space-y-5">
            <h2 className="font-heading font-bold text-lg text-slate-900 flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-indigo-600" />
              <span>Open a Support Ticket</span>
            </h2>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Category *</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as any)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500 focus:bg-white"
                >
                  <option value="TECHNICAL">Technical (Sandbox / Audio / Controls)</option>
                  <option value="PUBLISHING">Publishing & QA Review Status</option>
                  <option value="MONETIZATION">Studio Account & Ledger Support</option>
                  <option value="GENERAL">General Developer Question</option>
                </select>
              </div>

              <Input
                label="Ticket Subject"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Audio distortion on Safari iOS in landscape"
              />

              <div className="space-y-1.5 text-left">
                <label className="block text-xs font-semibold text-slate-700">
                  Detailed Message *
                </label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe your question, include game title, browser, and error messages..."
                  className="w-full bg-slate-50 text-slate-900 placeholder-slate-400 text-xs sm:text-sm rounded-xl p-3 border border-slate-200 focus:border-indigo-500 focus:bg-white focus:outline-none transition-colors"
                />
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <Button type="submit" variant="primary" isLoading={loading} rightIcon={<Send className="w-3.5 h-3.5" />}>
                Submit Inquiry
              </Button>
            </div>
          </form>

          {/* Ticket History */}
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
            <h3 className="font-heading font-bold text-base text-slate-900">
              Your Support History
            </h3>

            <div className="space-y-3">
              {loadingTickets ? (
                <div className="text-center py-6 text-xs text-slate-500">Loading tickets...</div>
              ) : tickets.length === 0 ? (
                <div className="text-center py-8 px-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="text-xs text-slate-700 font-medium">No support tickets yet.</div>
                  <div className="text-[11px] text-slate-500">Submit an inquiry on the left whenever you need assistance.</div>
                </div>
              ) : (
                tickets.map((t) => (
                  <div key={t.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 text-sm">{t.subject}</span>
                      <Badge variant={t.status === 'RESOLVED' ? 'success' : 'warning'}>
                        {t.status}
                      </Badge>
                    </div>
                    <p className="text-slate-600 text-xs leading-relaxed">{t.message}</p>
                    <div className="text-[10px] text-slate-400 flex items-center justify-between pt-1">
                      <span>Category: {t.category}</span>
                      <span>{new Date(t.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Developer FAQ & Knowledge Base (5 Cols) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
            <h3 className="font-heading font-bold text-base text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-cyan-600" />
              <span>Developer Knowledge Base</span>
            </h3>

            <div className="space-y-3 text-xs leading-relaxed text-slate-700">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                <div className="font-semibold text-slate-900">How long does QA review take?</div>
                <p className="text-slate-600 text-[11px]">
                  Manual review and automated sandboxing usually complete within 24–48 hours of ZIP submission.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                <div className="font-semibold text-slate-900">What are the archive upload limits?</div>
                <p className="text-slate-600 text-[11px]">
                  Maximum compressed size is 100 MB (350 MB decompressed). The root directory must contain index.html.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                <div className="font-semibold text-slate-900">How can I test my uploaded ZIP build before publishing?</div>
                <p className="text-slate-600 text-[11px]">
                  Every uploaded build gets a dedicated Sandbox Test URL on your My Games page so you can verify viewport sizing, controls, and SDK handshakes immediately.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                <div className="font-semibold text-slate-900">What happens when an admin requests build updates?</div>
                <p className="text-slate-600 text-[11px]">
                  You will receive a change request alert on your Developer Studio Home with a direct link to edit metadata or upload a patched ZIP version.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
