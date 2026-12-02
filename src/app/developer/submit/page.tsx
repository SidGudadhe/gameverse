'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  UploadCloud,
  CheckCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Shield,
  FileArchive,
  Sparkles,
  Bot,
  User,
  Layers,
  Gamepad2,
  Image as ImageIcon,
  Check,
  Hash,
  Terminal,
  Users,
  Film,
  Play,
  Video,
  Loader2,
  Sliders,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import DeveloperLogo from '@/components/ui/DeveloperLogo';

export default function GameSubmitPage() {
  // Build & File state
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStage, setUploadStage] = useState<'IDLE' | 'SESSION' | 'UPLOADING' | 'SCANNING' | 'COMPLETE' | 'FAILED'>('IDLE');
  const [uploadSessionId, setUploadSessionId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<any>(null);
  const [tempUploadId, setTempUploadId] = useState<string | null>(null);

  // Metadata state
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [mainCategory, setMainCategory] = useState<'VEG' | 'NON_VEG'>('VEG');
  const [category, setCategory] = useState('cat-arcade');
  const [categoryName, setCategoryName] = useState('Arcade');
  const [engine, setEngine] = useState('HTML5 Canvas / Custom JS');
  const [orientation, setOrientation] = useState<'LANDSCAPE' | 'PORTRAIT' | 'ANY'>('LANDSCAPE');
  const [shortDescription, setShortDescription] = useState('');
  const [fullDescription, setFullDescription] = useState('');
  const [controls, setControls] = useState('WASD / Arrow Keys: Move\nSpace: Action\nP: Pause');
  const [versionNumber, setVersionNumber] = useState('1.0.0');
  const [changelog, setChangelog] = useState('Initial public release build.');

  // Visual Assets state
  const [thumbnailUrl, setThumbnailUrl] = useState(
    'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=800&q=80'
  );
  const [bannerUrl, setBannerUrl] = useState(
    'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1600&q=80'
  );
  const [gameplayVideoUrl, setGameplayVideoUrl] = useState('');
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [videoDurationSecs, setVideoDurationSecs] = useState<number | null>(null);
  const [videoUploadError, setVideoUploadError] = useState<string | null>(null);

  // Legal & AI state
  const [aiDisclosure, setAiDisclosure] = useState<'NONE_HUMAN_ONLY' | 'AI_ASSISTED' | 'AI_GENERATED'>('NONE_HUMAN_ONLY');
  const [developedBy, setDevelopedBy] = useState<'AI Developed' | 'Human Developed' | 'AI + Human Developed'>('Human Developed');
  const [playerMode, setPlayerMode] = useState<'SINGLEPLAYER' | 'MULTIPLAYER' | 'BOTH'>('SINGLEPLAYER');
  const [licensingNotes, setLicensingNotes] = useState('');
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [prohibitedConfirmed, setProhibitedConfirmed] = useState(false);
  const [termsAgreed, setTermsAgreed] = useState(false);

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedData, setSubmittedData] = useState<any>(null);

  // Draft persistence & Submissions Status tab
  const [showDraftBanner, setShowDraftBanner] = useState(false);
  const [activeTab, setActiveTab] = useState<'upload' | 'status'>('upload');
  const [statusGames, setStatusGames] = useState<any[]>([]);
  const [editingGame, setEditingGame] = useState<any>(null);
  const [requestRef, setRequestRef] = useState<string | null>(null);

  // Load existing draft and catalog status on mount
  React.useEffect(() => {
    fetch('/api/developer/games')
      .then((r) => r.json())
      .then((data) => {
        const games = data.games || data.data || [];
        setStatusGames(games);

        // Pre-fill form if URL includes edit parameter (?edit=game-id)
        let isEditingExisting = false;
        if (typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          const editId = params.get('edit');
          const reqRef = params.get('requestRef') || params.get('requestId');
          if (reqRef) setRequestRef(reqRef);
          if (editId) {
            const target = games.find((g: any) => g.id === editId || g.slug === editId);
            if (target) {
              isEditingExisting = true;
              setShowDraftBanner(false);
              setEditingGame(target);
              setTitle(target.title || '');
              setSlug(target.slug || '');
              if (target.mainCategory) setMainCategory(target.mainCategory === 'NON_VEG' ? 'NON_VEG' : 'VEG');
              if (target.categoryId) setCategory(target.categoryId);
              if (target.categoryName) setCategoryName(target.categoryName);
              if (target.engine) setEngine(target.engine);
              if (target.orientation) setOrientation(target.orientation);
              if (target.shortDescription) setShortDescription(target.shortDescription);
              if (target.fullDescription) setFullDescription(target.fullDescription);
              if (target.controlsGuide) setControls(target.controlsGuide);
              if (target.thumbnailUrl) setThumbnailUrl(target.thumbnailUrl);
              if (target.bannerUrl) setBannerUrl(target.bannerUrl);
              setChangelog(
                reqRef
                  ? 'Updated game details and build in response to Admin Change / Update Request.'
                  : 'Updated game information and metadata.'
              );
              if (target.developedBy) {
                setDevelopedBy(target.developedBy);
                if (target.developedBy === 'AI Developed') setAiDisclosure('AI_GENERATED');
                else if (target.developedBy === 'AI + Human Developed') setAiDisclosure('AI_ASSISTED');
                else setAiDisclosure('NONE_HUMAN_ONLY');
              }
              if (target.playerMode) setPlayerMode(target.playerMode);
              if (target.gameplayVideoUrl || target.previewVideoUrl) setGameplayVideoUrl(target.gameplayVideoUrl || target.previewVideoUrl);
            }
          }
        }

        if (!isEditingExisting) {
          try {
            const saved = localStorage.getItem('gv_pending_game_draft');
            if (saved) {
              const parsed = JSON.parse(saved);
              if (parsed.title || parsed.shortDescription) {
                setShowDraftBanner(true);
              }
            }
          } catch {}
        }
      })
      .catch(() => {});
  }, []);

  // Auto-save draft whenever user fills information
  React.useEffect(() => {
    if (title || shortDescription || fullDescription) {
      const draft = {
        title,
        slug,
        category,
        categoryName,
        engine,
        orientation,
        shortDescription,
        fullDescription,
        controls,
        versionNumber,
        changelog,
        thumbnailUrl,
        bannerUrl,
        gameplayVideoUrl,
        playerMode,
        aiDisclosure,
        developedBy,
        licensingNotes,
        savedAt: new Date().toLocaleTimeString(),
      };
      localStorage.setItem('gv_pending_game_draft', JSON.stringify(draft));
    }
  }, [
    title,
    slug,
    category,
    categoryName,
    engine,
    orientation,
    shortDescription,
    fullDescription,
    controls,
    versionNumber,
    changelog,
    thumbnailUrl,
    bannerUrl,
    gameplayVideoUrl,
    playerMode,
    aiDisclosure,
    developedBy,
    licensingNotes,
  ]);

  const handleResumeDraft = () => {
    try {
      const saved = localStorage.getItem('gv_pending_game_draft');
      if (saved) {
        const d = JSON.parse(saved);
        if (d.title) setTitle(d.title);
        if (d.slug) setSlug(d.slug);
        if (d.category) setCategory(d.category);
        if (d.categoryName) setCategoryName(d.categoryName);
        if (d.engine) setEngine(d.engine);
        if (d.orientation) setOrientation(d.orientation);
        if (d.shortDescription) setShortDescription(d.shortDescription);
        if (d.fullDescription) setFullDescription(d.fullDescription);
        if (d.controls) setControls(d.controls);
        if (d.versionNumber) setVersionNumber(d.versionNumber);
        if (d.changelog) setChangelog(d.changelog);
        if (d.thumbnailUrl) setThumbnailUrl(d.thumbnailUrl);
        if (d.bannerUrl) setBannerUrl(d.bannerUrl);
        if (d.gameplayVideoUrl) setGameplayVideoUrl(d.gameplayVideoUrl);
        if (d.playerMode) setPlayerMode(d.playerMode);
        if (d.aiDisclosure) setAiDisclosure(d.aiDisclosure);
        if (d.developedBy) {
          setDevelopedBy(d.developedBy);
        } else if (d.aiDisclosure) {
          if (d.aiDisclosure === 'AI_GENERATED') setDevelopedBy('AI Developed');
          else if (d.aiDisclosure === 'AI_ASSISTED') setDevelopedBy('AI + Human Developed');
          else setDevelopedBy('Human Developed');
        }
        if (d.licensingNotes) setLicensingNotes(d.licensingNotes);
        setShowDraftBanner(false);
      }
    } catch {}
  };

  const handleDiscardDraft = () => {
    localStorage.removeItem('gv_pending_game_draft');
    setShowDraftBanner(false);
  };

  // Auto-generate slug from title (preserve existing canonical URL slug in edit mode)
  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!editingGame) {
      const generated = val
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '');
      setSlug(generated);
    }
  };

  // Real Presigned Direct Upload & Security Scanning Pipeline
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    setFile(selected);
    setUploading(true);
    setUploadError(null);
    setScanResult(null);
    setUploadProgress(0);
    setUploadStage('SESSION');

    try {
      // Step 1: Create Secure Presigned Upload Session
      const sessionRes = await fetch('/api/developer/upload/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: selected.name,
          fileSizeBytes: selected.size,
          versionNumber: versionNumber || '1.0.0',
        }),
      });

      const sessionData = await sessionRes.json();
      if (!sessionRes.ok) {
        throw new Error(sessionData.error || 'Failed to initialize upload session.');
      }

      setUploadSessionId(sessionData.session.id);
      setUploadStage('UPLOADING');

      // Step 2: Direct Upload with Real Progress Tracking
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', sessionData.uploadUrl);

        if (sessionData.headers) {
          Object.entries(sessionData.headers).forEach(([k, v]) => {
            xhr.setRequestHeader(k, v as string);
          });
        }

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            const percent = Math.round((event.loaded / event.total) * 100);
            setUploadProgress(percent);
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve();
          } else {
            reject(new Error(`Storage rejected upload with status ${xhr.status}`));
          }
        };

        xhr.onerror = () => reject(new Error('Network error during upload.'));
        xhr.send(selected);
      });

      setUploadProgress(100);
      setUploadStage('SCANNING');

      // Step 3: Deep Security Verification & Manifest Calculation
      const processRes = await fetch('/api/developer/upload/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: sessionData.session.id,
          versionNumber: versionNumber || '1.0.0',
          entryPoint: 'index.html',
        }),
      });

      const processData = await processRes.json();
      if (!processRes.ok) {
        setUploadStage('FAILED');
        setUploadError(processData.error || 'Security verification failed.');
        if (processData.scanResult) setScanResult(processData.scanResult);
      } else {
        setUploadStage('COMPLETE');
        setTempUploadId('');
        setScanResult(processData.scanResult);
      }
    } catch {
      // Graceful fallback to legacy /api/developer/upload if presigned fails
      try {
        setUploadSessionId('');
        const formData = new FormData();
        formData.append('file', selected);
        const res = await fetch('/api/developer/upload', {
          method: 'POST',
          body: formData,
        });
        const data = await res.json();
        if (!res.ok) {
          setUploadStage('FAILED');
          setUploadError(data.error || 'Upload failed security scan.');
          if (data.scanResult) setScanResult(data.scanResult);
        } else {
          setUploadStage('COMPLETE');
          setScanResult(data.scanResult);
          setTempUploadId(data.tempUploadId);
        }
      } catch {
        setUploadStage('FAILED');
        setUploadError('Upload connection error. Please check your archive and retry.');
      }
    } finally {
      setUploading(false);
    }
  };

  // Video file upload handler for 30-50s gameplay preview
  const handleVideoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    setUploadingVideo(true);
    setVideoUploadError(null);

    // Pre-read duration using temporary video object
    try {
      const tempUrl = URL.createObjectURL(selectedFile);
      const tempVideo = document.createElement('video');
      tempVideo.preload = 'metadata';
      tempVideo.src = tempUrl;
      tempVideo.onloadedmetadata = () => {
        setVideoDurationSecs(Math.round(tempVideo.duration));
        URL.revokeObjectURL(tempUrl);
      };
    } catch {}

    const formData = new FormData();
    formData.append('video', selectedFile);

    try {
      const res = await fetch('/api/developer/upload/video', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setVideoUploadError(data.error || 'Failed to upload gameplay video.');
      } else {
        setGameplayVideoUrl(data.videoUrl);
      }
    } catch (err: any) {
      setVideoUploadError(err.message || 'Network error uploading gameplay video.');
    } finally {
      setUploadingVideo(false);
    }
  };

  // Submit complete metadata to /api/developer/submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!rightsConfirmed || !prohibitedConfirmed || !termsAgreed) {
      setSubmitError('You must confirm copyright ownership, certify no prohibited content, and agree to distribution terms.');
      return;
    }

    if (editingGame?.status === 'REJECTED' && !uploadSessionId && !tempUploadId) {
      setSubmitError(
        'This game was rejected by Admin. Please upload a fresh game ZIP build archive before resubmitting.'
      );
      return;
    }

    setSubmitting(true);

    try {
      const payload = {
        title,
        slug,
        shortDescription,
        fullDescription,
        mainCategory,
        categoryId: category,
        categoryName,
        engine,
        orientation,
        controlsGuide: controls,
        versionNumber,
        changelog,
        thumbnailUrl,
        bannerUrl,
        screenshots: [thumbnailUrl],
        aiDisclosure,
        developedBy,
        developmentType: developedBy,
        playerMode,
        gameplayVideoUrl,
        previewVideoUrl: gameplayVideoUrl,
        licensingNotes,
        rightsConfirmed: true,
        prohibitedContentConfirmed: true,
        tempUploadId: tempUploadId || undefined,
        uploadSessionId: uploadSessionId || undefined,
        editingGameId: editingGame?.id || undefined,
        requestRef: requestRef || undefined,
      };

      const res = await fetch('/api/developer/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || 'Failed to submit game build.');
      } else {
        localStorage.removeItem('gv_pending_game_draft');
        setSubmittedData(data);
      }
    } catch (err: any) {
      setSubmitError(`Submission request error: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedData) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-6">
        <DeveloperLogo size="xl" className="mx-auto mb-2 shadow-xl shadow-purple-600/30" />
        <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 mx-auto flex items-center justify-center shadow-sm">
          <CheckCircle className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <Badge variant="success">
            {editingGame ? 'Sent to Admin for Verification' : 'Build Queued for QA Review'}
          </Badge>
          <h1 className="font-heading font-black text-3xl sm:text-4xl text-slate-900">
            {editingGame ? 'Update Submitted to Admin!' : 'Submission Received!'}
          </h1>
          <p className="text-slate-600 text-sm max-w-xl mx-auto leading-relaxed">
            Your game <span className="font-semibold text-slate-900">{submittedData.game?.title || title}</span> (v{submittedData.version?.versionNumber || versionNumber}) has been stored cleanly and routed directly to the GameVerse Admin QA Queue for review.
          </p>
        </div>

        {/* Build Verification Summary Card */}
        <div className="bg-white border border-slate-200 shadow-xs rounded-2xl p-6 text-left max-w-xl mx-auto space-y-3 font-mono text-xs">
          <div className="flex justify-between items-center text-slate-500 border-b border-slate-200 pb-2">
            <span>Reference ID</span>
            <span className="text-indigo-600 font-bold">{submittedData.submission?.id}</span>
          </div>
          <div className="flex justify-between items-center text-slate-500 border-b border-slate-200 pb-2">
            <span>SHA-256 Checksum</span>
            <span className="text-emerald-700 truncate max-w-[260px] font-bold">
              {submittedData.version?.archiveChecksum || 'Computed'}
            </span>
          </div>
          <div className="flex justify-between items-center text-slate-500 border-b border-slate-200 pb-2">
            <span>Developed by</span>
            <span className="text-indigo-700 font-bold">
              {submittedData.game?.developedBy || submittedData.rights?.developedBy || developedBy}
            </span>
          </div>
          <div className="flex justify-between items-center text-slate-500 border-b border-slate-200 pb-2">
            <span>Player Mode</span>
            <span className="text-purple-700 font-bold">
              {submittedData.game?.playerMode || playerMode}
            </span>
          </div>
          <div className="flex justify-between items-center text-slate-500 border-b border-slate-200 pb-2">
            <span>Gameplay Video Preview</span>
            <span className="text-emerald-700 font-bold">
              {(submittedData.game?.gameplayVideoUrl || gameplayVideoUrl) ? 'Configured (30-50s)' : 'None'}
            </span>
          </div>
          <div className="flex justify-between items-center text-slate-500 border-b border-slate-200 pb-2">
            <span>AI Disclosure</span>
            <span className="text-cyan-700 font-bold">{submittedData.rights?.aiDisclosure || aiDisclosure}</span>
          </div>
          <div className="flex justify-between items-center text-slate-500">
            <span>Current State</span>
            <span className="text-amber-800 font-bold">SUBMITTED (Pending Operations QA)</span>
          </div>
        </div>

        <div className="pt-4 flex flex-wrap justify-center gap-4">
          <Link
            href="/developer/games"
            className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs px-6 py-3 rounded-xl transition-all shadow-xs"
          >
            View in My Games
          </Link>
          <Link
            href="/developer"
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold px-6 py-3 rounded-xl border border-slate-200 transition-colors"
          >
            Return to Studio Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Navigation Breadcrumbs */}
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/developer" className="hover:text-slate-900 transition-colors flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Studio Hub</span>
        </Link>
        <span>/</span>
        <Link href="/developer/games" className="hover:text-slate-900 transition-colors">
          My Games
        </Link>
        <span>/</span>
        <span className="text-slate-800 font-medium">Submit New Build</span>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-4">
          <DeveloperLogo size="lg" />
          <div>
            <h1 className="font-heading font-black text-3xl text-slate-900">
              Game Upload & Review Pipeline
            </h1>
            <p className="text-slate-600 text-xs sm:text-sm mt-1">
              Upload HTML5/WebGL ZIP archives, monitor review stages, and resume pending drafts.
            </p>
          </div>
        </div>

        {/* Tab Switcher (Upload vs Status Pipeline) */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-2xl border border-slate-200 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className={`px-4 py-2 rounded-xl transition-all cursor-pointer ${
              activeTab === 'upload'
                ? 'bg-white text-indigo-700 font-bold shadow-xs border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Upload New Build
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('status')}
            className={`px-4 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'status'
                ? 'bg-white text-indigo-700 font-bold shadow-xs border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Submissions & Status</span>
            <span className="px-1.5 py-0.2 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-mono font-bold">
              {statusGames.length}
            </span>
          </button>
        </div>
      </div>

      {/* Draft Persistence Banner (Requested by User) */}
      {showDraftBanner && activeTab === 'upload' && (
        <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/80 border border-amber-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-in fade-in">
          <div className="flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h4 className="text-sm font-bold text-amber-950">
                Pending Draft Found!
              </h4>
              <p className="text-xs text-amber-900 leading-relaxed">
                You have an unfinished draft from your previous session. Resume editing or discard to start fresh.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center">
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleResumeDraft}
              className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-xs transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
            >
              <span>Continue Draft</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* SUBMISSIONS & STATUS VIEW (When on 'status' tab) */}
      {activeTab === 'status' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-xs">
            <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase">Live in Catalog</span>
              <div className="font-heading font-black text-2xl text-emerald-600">
                {statusGames.filter((g) => g.status === 'PUBLISHED').length}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase">Under Review (QA)</span>
              <div className="font-heading font-black text-2xl text-amber-600">
                {statusGames.filter((g) => g.status === 'QA_TESTING').length}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase">Drafts & Pending</span>
              <div className="font-heading font-black text-2xl text-indigo-600">
                {statusGames.filter((g) => g.status === 'DRAFT').length + (showDraftBanner ? 1 : 0)}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase">Suspended / Action</span>
              <div className="font-heading font-black text-2xl text-rose-600">
                {statusGames.filter((g) => g.status === 'SUSPENDED' || g.status === 'REJECTED').length}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-200">
              <h3 className="font-heading font-bold text-base text-slate-900">
                All Submissions & Review Pipeline
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Track whether each title is Live, Pending Review, in Draft state, or Suspended.
              </p>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              {showDraftBanner && (
                <div className="p-5 bg-amber-50/50 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
                      <FileArchive className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-bold text-slate-900 text-sm">
                        Unsaved Local Draft (Incomplete Submission)
                      </div>
                      <span className="text-[11px] text-amber-800 font-medium">
                        You left this draft unfinished — click Continue Draft to resume upload
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      handleResumeDraft();
                      setActiveTab('upload');
                    }}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-xs transition-all cursor-pointer"
                  >
                    Continue Draft
                  </button>
                </div>
              )}

              {statusGames.map((game) => (
                <div key={game.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 transition-colors">
                  <div className="flex items-center gap-3.5">
                    <img
                      src={game.thumbnailUrl || '/images/placeholders/thumb.png'}
                      alt=""
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = '/images/placeholders/thumb.png';
                      }}
                      className="w-14 h-9 rounded-lg object-cover bg-slate-100 border border-slate-200"
                    />
                    <div>
                      <div className="font-bold text-slate-900 text-sm">{game.title}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {game.categoryName} &bull; {game.engine} &bull; {game.currentVersionId || 'v1.0.0'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-center">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                        game.status === 'PUBLISHED'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : game.status === 'QA_TESTING'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : game.status === 'SUSPENDED' || game.status === 'REJECTED'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {game.status === 'PUBLISHED'
                        ? 'Live in Catalog'
                        : game.status === 'QA_TESTING'
                        ? 'Pending Review'
                        : game.status}
                    </span>

                    <Link
                      href={`/developer/submit?edit=${game.id}`}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-semibold text-xs transition-colors"
                    >
                      Update Build
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {activeTab === 'upload' && submitError && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-rose-600" />
          <div>
            <p className="font-bold">Submission Incomplete</p>
            <p>{submitError}</p>
          </div>
        </div>
      )}

      {activeTab === 'upload' && (
        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Active Edit Mode Banner */}
          {editingGame && (
            <div className="p-5 rounded-2xl bg-indigo-50/90 border border-indigo-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-in fade-in">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0 mt-0.5">
                  <Sliders className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-indigo-200/80 text-indigo-900 uppercase">
                      {editingGame.status === 'REJECTED' ? 'Rejected Build Re-upload' : 'Game Update Mode'}
                    </span>
                    {editingGame.status === 'PUBLISHED' ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Live on GameVerse • Editable Anytime
                      </span>
                    ) : editingGame.status === 'REJECTED' ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200">
                        Rejected • New ZIP Upload Required
                      </span>
                    ) : editingGame.status === 'UNPUBLISHED' ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300">
                        Paused from Player Site by Admin
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200">
                        Status: {editingGame.status}
                      </span>
                    )}
                  </div>
                  <h3 className="font-heading font-black text-base text-slate-900">
                    {editingGame.status === 'REJECTED'
                      ? `Re-upload New Build Archive for: ${editingGame.title}`
                      : `Modifying Details & Assets for: ${editingGame.title}`}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                    {editingGame.status === 'REJECTED'
                      ? 'This game was rejected by Admin and removed from the Player website. Upload a fresh game ZIP build archive below (along with any metadata fixes) to submit again for QA review.'
                      : requestRef
                      ? 'Admin requested adjustments for this title. Update required information, media preview, or build bundle below. Submitting will send your update directly to Admin for verification.'
                      : 'You are modifying details for this title. You can update titles, descriptions, player modes, gameplay video, or upload an updated ZIP bundle. Submitting will route your updates directly to Admin for verification.'}
                  </p>
                </div>
              </div>
              <Link
                href="/developer"
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold border border-slate-200 shrink-0 self-end sm:self-center transition-colors shadow-2xs"
              >
                Return to Studio
              </Link>
            </div>
          )}
        {/* ================= SECTION 1: ARCHIVE UPLOAD ================= */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6 shadow-xs">
          <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center font-bold text-sm">
              1
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <span>Game Build Package</span>
                <span className="text-xs font-normal text-slate-500">
                  {editingGame && editingGame.status !== 'REJECTED'
                    ? '(Upload New ZIP Optional for Metadata Edits)'
                    : '(Required ZIP Bundle)'}
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                Must contain an <code className="text-indigo-700 bg-indigo-50 px-1 py-0.5 rounded border border-indigo-200">index.html</code> at the root or main folder. Limit 100MB (max 350MB uncompressed).
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <label className="block border-2 border-dashed border-slate-300 hover:border-indigo-400 rounded-2xl p-8 text-center cursor-pointer transition-colors bg-slate-50 hover:bg-slate-100/60">
              <input
                type="file"
                accept=".zip"
                onChange={handleFileSelect}
                className="hidden"
                disabled={uploading}
              />
              <div className="space-y-3">
                <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200 mx-auto flex items-center justify-center">
                  <UploadCloud className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {uploading
                      ? uploadStage === 'SESSION'
                        ? 'Creating secure upload session...'
                        : uploadStage === 'UPLOADING'
                        ? `Direct uploading to storage (${uploadProgress}%)...`
                        : 'Scanning & verifying archive integrity...'
                      : file
                      ? file.name
                      : 'Choose or drag & drop game ZIP archive'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Accepts HTML5, WebGL, Phaser, Godot, and Unity WebGL exports (.zip)
                  </p>
                </div>
              </div>
            </label>

            {/* Live Upload Progress Bar */}
            {uploading && (
              <div className="space-y-1.5 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span className="flex items-center gap-1.5 text-indigo-700">
                    <span className="inline-block w-2 h-2 rounded-full bg-indigo-600 animate-ping" />
                    {uploadStage === 'SESSION'
                      ? 'Generating Presigned Session...'
                      : uploadStage === 'UPLOADING'
                      ? 'Uploading bundle to Cloud Object Storage...'
                      : 'Running Deep Security & Manifest Scan...'}
                  </span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-indigo-500 via-cyan-500 to-indigo-600 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {uploadError && (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-3">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-rose-600" />
                <div className="space-y-1">
                  <p className="font-bold">Security Scan Rejected Archive</p>
                  <p>{uploadError}</p>
                  {scanResult?.scanErrors && scanResult.scanErrors.length > 0 && (
                    <ul className="list-disc pl-4 mt-1 space-y-0.5 text-rose-700">
                      {scanResult.scanErrors.map((err: string, i: number) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {scanResult && scanResult.passed && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs space-y-2">
                <div className="flex items-center gap-2 font-bold text-emerald-700">
                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                  <span>Archive Verified & Scanned Successfully (Cloud Stored)</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-emerald-200 text-slate-700 font-mono text-[11px]">
                  <div>
                    <span className="text-slate-500 block">Entry Point:</span>
                    <span className="text-emerald-700 font-bold">{scanResult.entryPoint || 'index.html'} (OK)</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Files Count:</span>
                    <span>{scanResult.totalFilesCount || scanResult.extractedFilesCount} files</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Decompressed:</span>
                    <span>{(scanResult.uncompressedSizeBytes / 1024 / 1024).toFixed(2)} MB</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">SHA-256:</span>
                    <span className="truncate block" title={scanResult.sha256}>
                      {scanResult.sha256.substring(0, 12)}...
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ================= SECTION 2: GAME METADATA ================= */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6 shadow-xs">
          <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center font-bold text-sm">
              2
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Game Details & Discovery Metadata</h2>
              <p className="text-xs text-slate-500">Configure how players find and read about your game.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Game Title <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="e.g. Skyward Drift"
                required
                className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                URL Slug <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="neon-cyber-runner-2088"
                required
                readOnly={Boolean(editingGame)}
                title={editingGame ? 'Existing game URL slug is locked so player bookmarks and leaderboards stay intact' : undefined}
                className={`w-full border border-slate-300 rounded-xl px-4 py-2.5 text-xs text-indigo-700 font-mono placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-xs ${
                  editingGame ? 'bg-slate-100 cursor-not-allowed' : 'bg-white'
                }`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Main Category (Classification) <span className="text-rose-600">*</span>
              </label>
              <select
                value={mainCategory}
                onChange={(e) => setMainCategory(e.target.value as 'VEG' | 'NON_VEG')}
                className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-xs text-slate-800 font-semibold focus:outline-none focus:border-indigo-500 shadow-xs"
              >
                <option value="VEG">🟢 Veg Category (All Ages / Family Friendly)</option>
                <option value="NON_VEG">🔴 Non-Veg Category (Intense / Action / 16+)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Sub-Category (Genre) <span className="text-rose-600">*</span>
              </label>
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  const names: Record<string, string> = {
                    'cat-arcade': 'Arcade',
                    'cat-action': 'Action',
                    'cat-puzzle': 'Puzzle',
                    'cat-strategy': 'Strategy',
                    'cat-rpg': 'RPG',
                    'cat-sports': 'Sports',
                    'cat-casual': 'Casual',
                  };
                  setCategoryName(names[e.target.value] || 'Arcade');
                }}
                className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-indigo-500 shadow-xs"
              >
                <option value="cat-arcade">Arcade (Retro, Endless Runner, 2D)</option>
                <option value="cat-action">Action (Shooter, Combat, Platformer)</option>
                <option value="cat-puzzle">Puzzle (Match-3, Brain, Physics)</option>
                <option value="cat-strategy">Strategy (Tower Defense, Tactical)</option>
                <option value="cat-rpg">RPG (Adventures, Dungeons, Stats)</option>
                <option value="cat-sports">Sports & Racing</option>
                <option value="cat-casual">Casual (Hypercasual, Relaxing)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Version Release String <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={versionNumber}
                onChange={(e) => setVersionNumber(e.target.value)}
                placeholder="1.0.0"
                required
                className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-xs text-slate-900 font-mono placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Short Pitch / Tagline (Max 160 characters)
            </label>
            <input
              type="text"
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              placeholder="Dash, jump, and dodge laser barriers in this synthwave endless runner."
              maxLength={160}
              className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Full Game Description
            </label>
            <textarea
              rows={4}
              value={fullDescription}
              onChange={(e) => setFullDescription(e.target.value)}
              placeholder="Detailed description of lore, gameplay mechanics, and objective..."
              className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-xs"
            />
          </div>
        </div>

        {/* ================= SECTION 3: SPECS & CONTROLS ================= */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6 shadow-xs">
          <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center font-bold text-sm">
              3
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Technical Specs & Controls</h2>
              <p className="text-xs text-slate-500">Configure viewport orientation and player inputs.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Game Engine / Framework
              </label>
              <select
                value={engine}
                onChange={(e) => setEngine(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-indigo-500 shadow-xs"
              >
                <option value="HTML5 Canvas / Custom JS">HTML5 Canvas / Custom JS</option>
                <option value="Phaser 3 / HTML5 Canvas">Phaser 3</option>
                <option value="Godot 4 / WebGL">Godot 4 (WASM / WebGL)</option>
                <option value="Unity 2022+ / WebGL">Unity WebGL (WASM)</option>
                <option value="Three.js / WebGL">Three.js / WebGL 2.0</option>
                <option value="Construct 3 / HTML5">Construct 3</option>
                <option value="PlayCanvas / WebGL">PlayCanvas</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Target Orientation
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['LANDSCAPE', 'PORTRAIT', 'ANY'] as const).map((orient) => (
                  <button
                    key={orient}
                    type="button"
                    onClick={() => setOrientation(orient)}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                      orientation === orient
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-300 font-semibold'
                        : 'bg-slate-100 text-slate-600 border-slate-200 hover:text-slate-900 hover:bg-slate-200'
                    }`}
                  >
                    {orient}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Player Controls Guide
            </label>
            <textarea
              rows={3}
              value={controls}
              onChange={(e) => setControls(e.target.value)}
              placeholder="e.g. WASD: Move&#10;Spacebar: Jump / Boost&#10;Mouse Click: Attack / Interact"
              className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 font-mono shadow-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Release Notes / Changelog
            </label>
            <textarea
              rows={2}
              value={changelog}
              onChange={(e) => setChangelog(e.target.value)}
              placeholder="What changes or improvements are in this version?"
              className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-xs"
            />
          </div>
        </div>

        {/* ================= SECTION 4: VISUAL ASSETS ================= */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6 shadow-xs">
          <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center font-bold text-sm">
              4
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Visual Branding & Thumbnails</h2>
              <p className="text-xs text-slate-500">High-res artwork ensures maximum player click-through rates.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Thumbnail Image URL (1:1 Ratio, 512x512)
              </label>
              <input
                type="url"
                value={thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
                placeholder="https://..."
                className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2 text-xs text-slate-900 focus:outline-none focus:border-indigo-500 shadow-xs"
              />
              <div className="w-24 h-24 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shadow-xs">
                <img
                  src={thumbnailUrl || '/images/placeholders/thumb.png'}
                  alt="Thumbnail Preview"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = '/images/placeholders/thumb.png';
                  }}
                />
              </div>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Banner Artwork URL (16:9 Ratio, 1920x1080)
              </label>
              <input
                type="url"
                value={bannerUrl}
                onChange={(e) => setBannerUrl(e.target.value)}
                placeholder="https://..."
                className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2 text-xs text-slate-900 focus:outline-none focus:border-indigo-500 shadow-xs"
              />
              <div className="w-48 h-24 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shadow-xs">
                <img
                  src={bannerUrl || '/images/placeholders/banner.png'}
                  alt="Banner Preview"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = '/images/placeholders/banner.png';
                  }}
                />
              </div>
            </div>
          </div>

          {/* 30-50s Gameplay Video Preview (GameVerse Catalog Hover Action) */}
          <div className="pt-6 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-xs font-bold text-slate-800">
                  30–50 Second Gameplay Preview Video
                </label>
                <p className="text-[11px] text-slate-500">
                  Provide an authentic 30–50 second gameplay video (MP4/WebM). When players hover over your game card in the catalog, this video autoplays silently so players can see your game in action before playing.
                </p>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                GameVerse Studio Feature
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <div className="space-y-3">
                {/* Direct Video URL input */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Option A: Gameplay Video URL (.mp4 / .webm)
                  </label>
                  <input
                    type="url"
                    value={gameplayVideoUrl}
                    onChange={(e) => setGameplayVideoUrl(e.target.value)}
                    placeholder="https://.../gameplay-preview.mp4"
                    className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2 text-xs text-slate-900 focus:outline-none focus:border-indigo-500 shadow-xs"
                  />
                </div>

                {/* Video File Upload */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Option B: Upload 30–50s Video File (MP4, WebM)
                  </label>
                  <label className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50/50 hover:bg-indigo-50/20 cursor-pointer transition-colors text-xs font-semibold text-slate-700">
                    {uploadingVideo ? (
                      <>
                        <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />
                        <span>Uploading Video...</span>
                      </>
                    ) : (
                      <>
                        <Film className="w-4 h-4 text-indigo-600" />
                        <span>Choose Video File (30-50s)</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/ogg"
                      onChange={handleVideoFileUpload}
                      disabled={uploadingVideo}
                      className="hidden"
                    />
                  </label>
                  {videoUploadError && (
                    <p className="text-[11px] text-rose-600 mt-1 font-medium">{videoUploadError}</p>
                  )}
                  {videoDurationSecs !== null && (
                    <p className={`text-[11px] mt-1 font-semibold ${
                      videoDurationSecs >= 25 && videoDurationSecs <= 60 ? 'text-emerald-600' : 'text-amber-600'
                    }`}>
                      Video Duration: {videoDurationSecs}s {videoDurationSecs >= 30 && videoDurationSecs <= 50 ? '(Perfect 30-50s length)' : '(Recommended: 30-50s)'}
                    </p>
                  )}
                </div>
              </div>

              {/* Live Preview Player */}
              <div className="w-full">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Card Hover Preview Player
                </label>
                <div className="aspect-video w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-950 flex items-center justify-center relative shadow-xs">
                  {gameplayVideoUrl ? (
                    <video
                      src={gameplayVideoUrl}
                      controls
                      muted
                      loop
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-4">
                      <Film className="w-8 h-8 text-slate-600 mx-auto mb-1.5" />
                      <p className="text-xs text-slate-400 font-medium">No gameplay preview video set</p>
                      <p className="text-[10px] text-slate-500 mt-0.5">Upload a clip or paste a video URL above</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ================= SECTION 5: LEGAL & AI DISCLOSURES ================= */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6 shadow-xs">
          <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center font-bold text-sm">
              5
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Developed By & Legal Warranties</h2>
              <p className="text-xs text-slate-500">Choose who developed your game for the player catalog.</p>
            </div>
          </div>

          {/* Developed By Options */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Developed by <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500 mb-2">
              Select one option. This choice is displayed under Game Information on the player website.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  id: 'Human Developed',
                  aiId: 'NONE_HUMAN_ONLY',
                  title: 'Human Developed',
                  desc: 'Zero AI tools used for assets, sound, or code. 100% human-crafted.',
                  icon: User,
                  color: 'text-emerald-700',
                  badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                },
                {
                  id: 'AI + Human Developed',
                  aiId: 'AI_ASSISTED',
                  title: 'AI + Human Developed',
                  desc: 'AI assisted with drafting or concept art with human polishing & coding.',
                  icon: Sparkles,
                  color: 'text-indigo-700',
                  badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
                },
                {
                  id: 'AI Developed',
                  aiId: 'AI_GENERATED',
                  title: 'AI Developed',
                  desc: 'Visuals, sound, or code predominantly synthesized by AI generators.',
                  icon: Bot,
                  color: 'text-cyan-700',
                  badgeBg: 'bg-cyan-50 text-cyan-700 border-cyan-200',
                },
              ].map((tier) => {
                const Icon = tier.icon;
                const isSelected = developedBy === tier.id || aiDisclosure === tier.aiId;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => {
                      setDevelopedBy(tier.id as any);
                      setAiDisclosure(tier.aiId as any);
                    }}
                    className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-50 border-indigo-400 shadow-xs ring-1 ring-indigo-500'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <Icon className={`w-5 h-5 ${tier.color}`} />
                      {isSelected ? (
                        <Check className="w-4 h-4 text-indigo-600 font-bold" />
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full border border-slate-300" />
                      )}
                    </div>
                    <p className="text-xs font-bold text-slate-900">{tier.title}</p>
                    <p className="text-[11px] text-slate-500 mt-1 leading-snug">{tier.desc}</p>
                    <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-[10px] text-slate-400">Player Badge:</span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${tier.badgeBg}`}>
                        {tier.title}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Player Mode Selection: Singleplayer, Multiplayer, Single + Multiplayer (Directly below Human Developer / AI Developed options) */}
          <div className="space-y-2 pt-4 border-t border-slate-200">
            <label className="block text-xs font-semibold text-slate-700">
              Player Mode (Single / Multiplayer) <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500 mb-2">
              Select game mode. A badge (Singleplayer, Multiplayer, or both) will appear next to the Veg/Non-Veg tag across all GameVerse game cards.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  id: 'SINGLEPLAYER',
                  title: 'Single Player',
                  desc: 'Solo player gameplay, campaign puzzles, or endless runner.',
                  icon: User,
                  color: 'text-blue-600',
                  badgeBg: 'bg-blue-50 text-blue-700 border-blue-200',
                },
                {
                  id: 'MULTIPLAYER',
                  title: 'Multiplayer',
                  desc: 'Real-time or turn-based PvP, co-op lobbies, or online rooms.',
                  icon: Users,
                  color: 'text-purple-600',
                  badgeBg: 'bg-purple-50 text-purple-700 border-purple-200',
                },
                {
                  id: 'BOTH',
                  title: 'Single + Multiplayer',
                  desc: 'Supports both solo play and multiplayer battle/co-op matches.',
                  icon: Gamepad2,
                  color: 'text-indigo-600',
                  badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
                },
              ].map((modeOption) => {
                const Icon = modeOption.icon;
                const isSelected = playerMode === modeOption.id;
                return (
                  <button
                    key={modeOption.id}
                    type="button"
                    onClick={() => setPlayerMode(modeOption.id as any)}
                    className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-50 border-indigo-400 shadow-xs ring-1 ring-indigo-500'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <Icon className={`w-5 h-5 ${modeOption.color}`} />
                      {isSelected ? (
                        <Check className="w-4 h-4 text-indigo-600 font-bold" />
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full border border-slate-300" />
                      )}
                    </div>
                    <p className="text-xs font-bold text-slate-900">{modeOption.title}</p>
                    <p className="text-[11px] text-slate-500 mt-1 leading-snug">{modeOption.desc}</p>
                    <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-[10px] text-slate-400">Card Badge:</span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${modeOption.badgeBg}`}>
                        {modeOption.title}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Third-Party Asset & Music Licensing Proofs (Optional)
            </label>
            <input
              type="text"
              value={licensingNotes}
              onChange={(e) => setLicensingNotes(e.target.value)}
              placeholder="e.g. Kenney.nl CC0 assets; Incompetech Kevin MacLeod CC-BY 3.0"
              className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-xs"
            />
          </div>

          {/* Legal Warranties Checkboxes */}
          <div className="space-y-3 pt-2 border-t border-slate-200">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={rightsConfirmed}
                onChange={(e) => setRightsConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                <strong className="text-slate-900">Copyright & IP Warranty:</strong> I certify that our studio owns or holds valid commercial distribution licenses for all code, graphics, audio, fonts, and assets in this package.
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={prohibitedConfirmed}
                onChange={(e) => setProhibitedConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                <strong className="text-slate-900">Safety & Prohibited Content Certification:</strong> This build contains no malware, cryptominers, real-money gambling, adult/NSFW content, or hate speech.
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={termsAgreed}
                onChange={(e) => setTermsAgreed(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                I agree to the <strong className="text-slate-900">Gameverse Creator Distribution Agreement v1.0-2026</strong> and certify all build compliance disclosures above.
              </span>
            </label>
          </div>
        </div>

        {/* Submit Action Bar */}
        <div className="flex items-center justify-between pt-4">
          <Link
            href="/developer/games"
            className="text-xs text-slate-500 hover:text-slate-900 transition-colors"
          >
            Cancel and Discard
          </Link>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            isLoading={submitting}
            disabled={submitting || uploading}
          >
            {editingGame
              ? editingGame.status === 'REJECTED'
                ? 'Re-upload New Build & Resubmit to Admin'
                : 'Save Changes & Submit to Admin for Review'
              : 'Submit Build for QA Review'}
          </Button>
        </div>
      </form>
      )}
    </div>
  );
}
