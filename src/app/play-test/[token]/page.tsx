'use client';

import React, { useEffect, useState, useRef } from 'react';
import {
  Gamepad2,
  Monitor,
  Smartphone,
  RefreshCw,
  Maximize2,
  ShieldCheck,
  Users,
  AlertTriangle,
  Keyboard,
} from 'lucide-react';

interface TestBuildPayload {
  token: string;
  submissionId: string;
  submissionStatus: string;
  gameId: string;
  gameTitle: string;
  developerName: string;
  categoryName: string;
  engine: string;
  orientation: string;
  controlsGuide: string;
  shortDescription: string;
  versionId: string;
  versionNumber: string;
  gameStatus: string;
  sandboxUrl: string;
  testedUsersCount: number;
  testPlaysCount: number;
}

function getOrCreateVisitorId(): string {
  try {
    const existing = localStorage.getItem('gv_qa_tester_id');
    if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? `t_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
        : `t_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem('gv_qa_tester_id', generated);
    return generated;
  } catch {
    return `t_${Date.now().toString(36)}guest`;
  }
}

export default function PlayTestPage({ params }: { params: { token: string } }) {
  const [testBuild, setTestBuild] = useState<TestBuildPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewportMode, setViewportMode] = useState<'DESKTOP' | 'MOBILE'>('DESKTOP');
  const [iframeKey, setIframeKey] = useState(0);
  const [testedUsersCount, setTestedUsersCount] = useState(0);
  const [testPlaysCount, setTestPlaysCount] = useState(0);
  const frameContainerRef = useRef<HTMLDivElement>(null);
  const trackedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function loadAndTrackTestBuild() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/play-test/${encodeURIComponent(params.token)}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok || !data?.testBuild) {
          if (!cancelled) {
            setErrorMsg(data?.error || 'Game test build not available.');
          }
          return;
        }
        if (cancelled) return;

        setTestBuild(data.testBuild);
        setTestedUsersCount(data.testBuild.testedUsersCount || 0);
        setTestPlaysCount(data.testBuild.testPlaysCount || 0);

        if (!trackedRef.current) {
          trackedRef.current = true;
          const visitorId = getOrCreateVisitorId();
          const trackRes = await fetch(
            `/api/play-test/${encodeURIComponent(params.token)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ visitorId }),
            }
          );
          if (trackRes.ok) {
            const trackData = await trackRes.json();
            if (!cancelled) {
              setTestedUsersCount(trackData.testedUsersCount ?? data.testBuild.testedUsersCount);
              setTestPlaysCount(trackData.testPlaysCount ?? data.testBuild.testPlaysCount);
            }
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          setErrorMsg(err?.message || 'Unable to load play-test session.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadAndTrackTestBuild();
    return () => {
      cancelled = true;
    };
  }, [params.token]);

  const handleFullscreen = () => {
    const el = frameContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <RefreshCw className="w-8 h-8 text-indigo-400 animate-spin mx-auto" />
          <p className="text-sm text-slate-300 font-medium">
            Loading isolated QA play-test sandbox...
          </p>
        </div>
      </div>
    );
  }

  if (errorMsg || !testBuild) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="font-heading font-bold text-xl text-white">
            Play-Test Link Unavailable
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            {errorMsg || 'This pre-release game testing link is invalid or no longer active.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Compact Play-Test Top Bar */}
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/40 text-indigo-400 flex items-center justify-center shrink-0">
              <Gamepad2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-heading font-bold text-base sm:text-lg text-white truncate">
                  {testBuild.gameTitle}
                </h1>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 uppercase">
                  Pre-Release Test Build
                </span>
                <span className="text-[11px] font-mono text-indigo-300 font-semibold">
                  v{testBuild.versionNumber}
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                By {testBuild.developerName} · {testBuild.categoryName} · {testBuild.engine}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
              <Users className="w-3.5 h-3.5" />
              <span>
                {testedUsersCount} {testedUsersCount === 1 ? 'User Tested' : 'Users Tested'}
              </span>
              <span className="text-emerald-400/70 text-[10px] font-mono">
                ({testPlaysCount} runs)
              </span>
            </div>

            <button
              type="button"
              onClick={() => setViewportMode('DESKTOP')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                viewportMode === 'DESKTOP'
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Desktop</span>
            </button>

            <button
              type="button"
              onClick={() => setViewportMode('MOBILE')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                viewportMode === 'MOBILE'
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Mobile</span>
            </button>

            <button
              type="button"
              onClick={() => setIframeKey((k) => k + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
              title="Restart game build"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Restart</span>
            </button>

            <button
              type="button"
              onClick={handleFullscreen}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
              title="Toggle fullscreen"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Fullscreen</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Playable Test Frame */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-4">
        <div
          ref={frameContainerRef}
          className="flex justify-center items-center bg-black rounded-2xl border border-slate-800 p-3 sm:p-4 shadow-2xl"
        >
          <div
            className={`transition-all duration-300 overflow-hidden rounded-xl bg-black border border-slate-800 ${
              viewportMode === 'DESKTOP'
                ? 'w-full aspect-[16/9] max-h-[640px]'
                : 'w-[360px] max-w-full aspect-[9/16] max-h-[680px]'
            }`}
          >
            <iframe
              key={iframeKey}
              src={testBuild.sandboxUrl}
              title={`Play Test: ${testBuild.gameTitle}`}
              sandbox="allow-scripts allow-same-origin allow-pointer-lock"
              className="w-full h-full border-0"
            />
          </div>
        </div>

        {/* Controls & Sandbox Notice */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 flex items-start gap-3">
            <Keyboard className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-white mb-0.5">Game Controls</div>
              <p className="text-slate-400 leading-relaxed">
                {testBuild.controlsGuide || 'Keyboard & Mouse / Touch'}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-white mb-0.5">Isolated QA Play-Test Mode</div>
              <p className="text-slate-400 leading-relaxed">
                Running inside an isolated pre-release sandbox before public catalog launch.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
