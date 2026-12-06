'use client';

import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  Users,
  Clock,
  ShieldCheck,
  Smartphone,
  Monitor,
  Tablet,
  Download,
  ArrowUpRight,
  TrendingUp,
  Activity,
} from 'lucide-react';
import DeveloperLogo from '@/components/ui/DeveloperLogo';

export default function StudioAnalyticsPage() {
  const [timeframe, setTimeframe] = useState<'7d' | '30d' | 'all'>('30d');
  const [selectedGameId, setSelectedGameId] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadAnalytics() {
      setLoading(true);
      setError(null);
      try {
        const query = new URLSearchParams();
        query.set('timeframe', timeframe);
        if (selectedGameId !== 'all') {
          query.set('gameId', selectedGameId);
        }

        // Fetch developer analytics
        const res = await fetch(`/api/developer/analytics?${query.toString()}`);
        const json = await res.json().catch(() => null);
        if (res.ok) {
          setData(json);
        } else {
          setError(json?.error || 'Failed to load studio analytics.');
        }
      } catch {
        setError('Network error while loading studio analytics.');
      } finally {
        setLoading(false);
      }
    }

    loadAnalytics();
  }, [timeframe, selectedGameId]);

  const summary = data?.summary || {
    totalStarts: 0,
    validSessions: 0,
    ivtSessionsCount: 0,
    ivtRate: 0,
    uniquePlayers: 0,
    totalPlayMinutes: 0,
    avgSessionSeconds: 0,
    monetizableSessions: 0,
  };

  const devices = data?.devices || {
    desktop: 0,
    mobile: 0,
    tablet: 0,
    desktopPct: 0,
    mobilePct: 0,
    tabletPct: 0,
  };


  const retention = data?.retention || {
    day1Pct: 0,
    day7Pct: 0,
    day30Pct: 0,
  };

  const timeline = data?.timeline || [];
  const games = data?.games || [];

  const maxStarts = Math.max(...timeline.map((t: any) => t.starts), 1);
  const maxMinutes = Math.max(...timeline.map((t: any) => t.playMinutes), 1);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Studio Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="flex items-center gap-4">
          <DeveloperLogo size="lg" />
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-purple-50 text-purple-700 border border-purple-200 text-[11px] font-semibold px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                Studio Telemetry & Insights
              </span>
            </div>
            <h1 className="font-heading font-black text-2xl sm:text-3xl text-slate-900 mt-1.5">
              Developer Analytics Hub
            </h1>
            <p className="text-slate-600 text-xs sm:text-sm mt-0.5">
              Monitor real-time player telemetry, active playtime, IVT protection metrics, and retention funnels.
            </p>
          </div>
        </div>

        {/* Global Filter & Export Actions */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Timeframe Selector */}
          <div className="bg-slate-100 p-1 rounded-xl border border-slate-200 flex items-center gap-1 text-xs">
            <button
              onClick={() => setTimeframe('7d')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                timeframe === '7d'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              7 Days
            </button>
            <button
              onClick={() => setTimeframe('30d')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                timeframe === '30d'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              30 Days
            </button>
            <button
              onClick={() => setTimeframe('all')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                timeframe === 'all'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Time
            </button>
          </div>

          {/* Game Filter */}
          <select
            value={selectedGameId}
            onChange={(e) => setSelectedGameId(e.target.value)}
            className="bg-white border border-slate-200 text-slate-800 text-xs font-semibold px-3 py-2 rounded-xl focus:outline-none focus:border-indigo-500 shadow-xs"
          >
            <option value="all">All Studio Games</option>
            {games.map((g: any) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>

          {/* Export Actions */}
          <a
            href={`/api/developer/analytics/export?format=csv&timeframe=${timeframe}${
              selectedGameId !== 'all' ? `&gameId=${selectedGameId}` : ''
            }`}
            download
            className="flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3.5 py-2 rounded-xl border border-slate-200 transition-colors shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </a>
          <a
            href={`/api/developer/analytics/export?format=json&timeframe=${timeframe}${
              selectedGameId !== 'all' ? `&gameId=${selectedGameId}` : ''
            }`}
            download
            className="flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3.5 py-2 rounded-xl border border-slate-200 transition-colors shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>JSON</span>
          </a>
        </div>
      </div>

      {/* Primary KPI Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Starts */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2 relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span>Total Gameplay Starts</span>
            <Activity className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="font-heading font-black text-2xl text-slate-900">
            {summary.totalStarts.toLocaleString()}
          </div>
          <div className="flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
            <TrendingUp className="w-3 h-3" />
            <span>{summary.monetizableSessions.toLocaleString()} valid sessions</span>
          </div>
        </div>

        {/* Active Playtime */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2 relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span>Active Playtime</span>
            <Clock className="w-4 h-4 text-cyan-600" />
          </div>
          <div className="font-heading font-black text-2xl text-slate-900">
            {Math.floor(summary.totalPlayMinutes / 60)}h {Math.round(summary.totalPlayMinutes % 60)}m
          </div>
          <div className="text-[11px] text-slate-500 font-medium">
            Avg {Math.round(summary.avgSessionSeconds / 60)}m {summary.avgSessionSeconds % 60}s / session
          </div>
        </div>

        {/* Unique Players */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2 relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span>Unique Players</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="font-heading font-black text-2xl text-emerald-700 font-mono">
            {summary.uniquePlayers.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 font-medium">
            Verified Unique Players
          </div>
        </div>

        {/* IVT Filter Rate */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2 relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span>IVT Bot Filter Rate</span>
            <ShieldCheck className="w-4 h-4 text-amber-600" />
          </div>
          <div className="font-heading font-black text-2xl text-amber-700 font-mono">
            {summary.ivtRate}%
          </div>
          <div className="text-[11px] text-slate-500 font-medium">
            {summary.ivtSessionsCount} automated sessions filtered
          </div>
        </div>
      </div>

      {/* Main Charts Row */}
      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
          {error}
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Daily Activity Timeline (2 cols) */}
        <div className="lg:col-span-2 bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-heading font-bold text-lg text-slate-900">Daily Gameplay Activity Trend</h2>
              <p className="text-slate-500 text-xs">Game starts and active playtime minutes per day</p>
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold">
              <span className="flex items-center gap-1.5 text-indigo-700">
                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600" />
                <span>Starts</span>
              </span>
              <span className="flex items-center gap-1.5 text-cyan-700">
                <span className="w-2.5 h-2.5 rounded-sm bg-cyan-600" />
                <span>Play Minutes</span>
              </span>
            </div>
          </div>

          {/* SVG Bar & Sparkline Trend Chart */}
          <div className="h-64 flex items-end gap-2 pt-6 pb-2 border-b border-slate-200">
            {timeline.length === 0 || timeline.every((p: any) => p.starts === 0 && p.playMinutes === 0) ? (
              <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
                No telemetry recorded for this timeframe yet
              </div>
            ) : (
              timeline.map((point: any, idx: number) => {
                const startsHeight = point.starts > 0 ? Math.max(Math.round((point.starts / maxStarts) * 160), 4) : 0;
                const minutesHeight = point.playMinutes > 0 ? Math.max(Math.round((point.playMinutes / maxMinutes) * 160), 4) : 0;

                return (
                  <div key={idx} className="flex-1 flex flex-col items-center justify-end gap-1 group relative">
                    {/* Hover Tooltip */}
                    <div className="absolute -top-12 z-30 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none bg-slate-900 border border-slate-800 text-white text-[10px] px-2 py-1 rounded-md shadow-xl whitespace-nowrap">
                      <div>{point.date}</div>
                      <div className="text-indigo-400 font-bold">{point.starts} starts</div>
                      <div className="text-cyan-400 font-bold">{point.playMinutes} mins</div>
                    </div>

                    {/* Dual Bars */}
                    <div className="w-full flex items-end justify-center gap-0.5 sm:gap-1">
                      <div
                        style={{ height: `${startsHeight}px` }}
                        className="w-1/2 max-w-[14px] bg-indigo-600 hover:bg-indigo-500 rounded-t-sm transition-all"
                      />
                      <div
                        style={{ height: `${minutesHeight}px` }}
                        className="w-1/2 max-w-[14px] bg-cyan-500 hover:bg-cyan-400 rounded-t-sm transition-all"
                      />
                    </div>
                    <span className="text-[10px] text-slate-400 truncate w-full text-center mt-1">
                      {point.date.split(' ')[1] || point.date}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Device & Platform Breakdown (1 col) */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-6 flex flex-col justify-between">
          <div>
            <h2 className="font-heading font-bold text-lg text-slate-900">Device Breakdown</h2>
            <p className="text-slate-500 text-xs">Player platform distribution</p>
          </div>

          <div className="space-y-4">
            {/* Desktop */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-slate-700">
                  <Monitor className="w-4 h-4 text-indigo-600" />
                  <span>Desktop Web</span>
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {devices.desktopPct}% ({devices.desktop})
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  style={{ width: `${devices.desktopPct}%` }}
                  className="h-full bg-indigo-600 rounded-full"
                />
              </div>
            </div>

            {/* Mobile */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-slate-700">
                  <Smartphone className="w-4 h-4 text-cyan-600" />
                  <span>Mobile Browser</span>
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {devices.mobilePct}% ({devices.mobile})
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  style={{ width: `${devices.mobilePct}%` }}
                  className="h-full bg-cyan-500 rounded-full"
                />
              </div>
            </div>

            {/* Tablet */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-slate-700">
                  <Tablet className="w-4 h-4 text-emerald-600" />
                  <span>Tablet Viewports</span>
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {devices.tabletPct}% ({devices.tablet})
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  style={{ width: `${devices.tabletPct}%` }}
                  className="h-full bg-emerald-500 rounded-full"
                />
              </div>
            </div>
          </div>

          {/* Retention Quick Summary */}
          <div className="pt-4 border-t border-slate-200 space-y-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Player Retention Benchmarks
            </span>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-slate-50 p-2 rounded-xl border border-slate-200">
                <div className="text-[10px] text-slate-500">Day 1</div>
                <div className="font-mono font-bold text-sm text-indigo-700">{retention.day1Pct}%</div>
              </div>
              <div className="bg-slate-50 p-2 rounded-xl border border-slate-200">
                <div className="text-[10px] text-slate-500">Day 7</div>
                <div className="font-mono font-bold text-sm text-cyan-700">{retention.day7Pct}%</div>
              </div>
              <div className="bg-slate-50 p-2 rounded-xl border border-slate-200">
                <div className="text-[10px] text-slate-500">Day 30</div>
                <div className="font-mono font-bold text-sm text-emerald-700">{retention.day30Pct}%</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Per-Game Performance Table */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-heading font-bold text-lg text-slate-900">Per-Game Telemetry Breakdown</h2>
            <p className="text-slate-500 text-xs">Detailed telemetry metrics for each individual game</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-700 font-semibold">
              <tr>
                <th className="py-3 px-4">Game</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Total Starts</th>
                <th className="py-3 px-4">Valid Plays</th>
                <th className="py-3 px-4">Unique Players</th>
                <th className="py-3 px-4">Active Playtime</th>
                <th className="py-3 px-4">Avg Duration</th>
                <th className="py-3 px-4">IVT Filtered</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-700">
              {games.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    No games found for this studio.
                  </td>
                </tr>
              ) : (
                games.map((g: any) => (
                  <tr key={g.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 flex items-center gap-3">
                      {g.thumbnailUrl && (
                        <img
                          src={g.thumbnailUrl}
                          alt={g.title}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = '/images/placeholders/thumb.png';
                          }}
                          className="w-9 h-9 rounded-xl object-cover border border-slate-200"
                        />
                      )}
                      <div>
                        <div className="font-bold text-slate-900">{g.title}</div>
                        <div className="text-[10px] text-slate-500 font-mono">{g.slug}</div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          g.status === 'PUBLISHED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {g.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{g.totalStarts}</td>
                    <td className="py-3 px-4 text-emerald-700 font-semibold">{g.validSessions}</td>
                    <td className="py-3 px-4">{g.uniquePlayers}</td>
                    <td className="py-3 px-4 font-mono">{g.playMinutes} mins</td>
                    <td className="py-3 px-4">
                      {Math.round(g.avgSessionSeconds / 60)}m {g.avgSessionSeconds % 60}s
                    </td>
                    <td className="py-3 px-4 text-amber-700 font-mono">{g.ivtCount}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGameId(g.id);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-700 font-semibold cursor-pointer"
                        title="Filter analytics for this game"
                      >
                        <span>Filter Game</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
