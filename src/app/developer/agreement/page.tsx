import React from 'react';
import Link from 'next/link';
import { Sparkles, ShieldAlert, ArrowRight, ShieldCheck } from 'lucide-react';
import DeveloperLogo from '@/components/ui/DeveloperLogo';

export const metadata = {
  title: 'GameVerse Creator Publishing Agreement • Developer Studio',
  description: 'Official independent creator terms governing game distribution, intellectual property protection, and sandbox compliance.',
};

export default function DeveloperAgreementPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-5 border-b border-slate-200 pb-6">
        <DeveloperLogo size="xl" className="shadow-lg shadow-purple-600/30" />
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 bg-purple-50 border border-purple-200 text-purple-700 text-xs font-semibold px-3 py-1 rounded-full font-mono">
            <Sparkles className="w-3.5 h-3.5 text-purple-600" />
            <span>Developer Studio • Creator Publishing Agreement v1.0-2026</span>
          </div>
          <h1 className="font-heading font-black text-3xl sm:text-4xl text-slate-900 tracking-tight">
            GameVerse Creator Agreement
          </h1>
          <p className="text-slate-600 text-sm">
            Legally binding terms governing HTML5/WebGL game distribution, developer intellectual property protection, and sandbox security rules.
          </p>
        </div>
      </div>

      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        {/* Section 1 */}
        <section className="space-y-3 bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
          <h2 className="font-heading font-bold text-lg text-slate-900 flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center text-xs font-mono font-bold">1</span>
            Creator Onboarding & Intellectual Property Rights
          </h2>
          <p>
            By uploading HTML5, WebGL, or WebAssembly game archives to the GameVerse Developer Studio, the creator (&quot;Developer&quot;) certifies that they own or hold valid commercial licenses for all submitted code, artwork, audio assets, and fonts.
          </p>
          <div className="p-4 rounded-xl bg-indigo-50/60 border border-indigo-200 text-indigo-900 text-xs leading-relaxed space-y-1">
            <strong>100% IP Ownership:</strong> Creators permanently retain 100% intellectual property ownership of their games, source code, and assets. GameVerse only receives a non-exclusive license to host, display, and deliver the build on the platform.
          </div>
          <p>
            Developers must transparently disclose any AI-generated or AI-assisted content during game build submission (&quot;Human Developed&quot;, &quot;AI Developed&quot;, or &quot;AI + Human Developed&quot;).
          </p>
        </section>

        {/* Section 2 */}
        <section className="space-y-3 bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
          <h2 className="font-heading font-bold text-lg text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-600" />
            <span className="text-slate-900">2. Sandbox Security & Invalid Traffic (IVT) Zero Tolerance</span>
          </h2>
          <p>
            All submitted game builds are automatically scanned for ZIP bombs (10:1 ratio limit, 100 MB compressed / 350 MB decompressed ceiling) and prohibited executables (<code className="text-xs bg-slate-100 text-amber-800 px-1 py-0.5 rounded font-mono border border-slate-200">.exe, .dll, .bat, .sh</code>).
          </p>
          <p>
            Any attempt to bypass iframe sandboxing, inject cross-domain sniffers, simulate automated bot plays, or tamper with the 15-second heartbeat telemetry will result in immediate build quarantine, catalog removal, and permanent developer ban.
          </p>
        </section>

        {/* Section 3 */}
        <section className="space-y-3 bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
          <h2 className="font-heading font-bold text-lg text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-indigo-600" />
            <span className="text-slate-900">3. Role & Portal Isolation Guarantee</span>
          </h2>
          <p>
            The Developer Studio is an autonomous environment completely isolated from player gaming accounts and platform administration. Even if a user registers both a Player account and a Developer account with the same email, each role operates independently with separate credentials, session tokens, permissions, and build queues.
          </p>
        </section>
      </div>

      {/* Developer Realm Footer Navigation */}
      <div className="pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
        <Link href="/developer" className="text-indigo-600 hover:text-indigo-700 hover:underline flex items-center gap-1 font-semibold">
          <span>Go to Developer Studio Dashboard</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
        <div className="flex items-center gap-5">
          <Link href="/developer/terms" className="text-slate-600 hover:text-indigo-600 hover:underline">
            Developer Terms
          </Link>
          <Link href="/developer/privacy" className="text-slate-600 hover:text-indigo-600 hover:underline">
            Studio Privacy
          </Link>
          <Link href="/developer/docs" className="text-slate-600 hover:text-indigo-600 hover:underline">
            Documentation & SDK
          </Link>
        </div>
      </div>
    </div>
  );
}
