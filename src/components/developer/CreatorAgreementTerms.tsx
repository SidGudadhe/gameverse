'use client';

import React from 'react';

interface CreatorAgreementTermsProps {
  className?: string;
}

/**
 * Shared legal terms body for the GameVerse Creator Distribution & Publishing Agreement.
 */
export default function CreatorAgreementTerms({ className = 'h-64' }: CreatorAgreementTermsProps) {
  return (
    <div
      className={`${className} overflow-y-auto bg-slate-50 p-5 rounded-2xl border border-slate-200 text-xs text-slate-700 space-y-3 font-mono leading-relaxed`}
    >
      <div className="font-bold text-slate-900 text-sm">
        GAMEVERSE CREATOR DISTRIBUTION &amp; PUBLISHING AGREEMENT
      </div>
      <div className="text-slate-500">Version: 1.0-2026</div>

      <div className="font-semibold text-indigo-700 pt-2">
        1. SANDBOXED HOSTING &amp; DISTRIBUTION LICENSE
      </div>
      <p>
        GameVerse provides multi-region edge CDN asset delivery and isolated iframe runtime
        sandboxing for approved HTML5, WebGL, and WebAssembly game builds. Every upload undergoes
        automated ZIP manifest scanning and administrator QA verification prior to public catalog
        listing.
      </p>

      <div className="font-semibold text-indigo-700 pt-2">
        2. INTELLECTUAL PROPERTY &amp; AI DISCLOSURES
      </div>
      <p>
        The Creator retains 100% intellectual property ownership of their games. The Creator grants
        GameVerse a non-exclusive license to host, display, and promote the build. The Creator
        explicitly warrants that they possess commercial licenses for all third-party fonts, audio,
        and textures, and agrees to truthfully declare any AI-generated components.
      </p>

      <div className="font-semibold text-indigo-700 pt-2">
        3. CATALOG UPDATES &amp; VERSION ROLLBACKS
      </div>
      <p>
        Creators may submit new ZIP versions, update descriptions, controls guidance, category
        classifications, and preview videos at any time from their studio workspace, subject to QA
        approval where required.
      </p>

      <div className="font-semibold text-indigo-700 pt-2">
        4. PROHIBITED CONTENT &amp; SECURITY
      </div>
      <p>
        Builds containing malware, cryptominers, unauthorized tracking pixels, or offensive hate
        speech will be immediately unpublished and quarantined from the catalog.
      </p>
    </div>
  );
}
