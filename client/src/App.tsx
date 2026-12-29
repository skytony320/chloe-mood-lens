import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import {
  BookOpen,
  Camera,
  Clapperboard,
  Download,
  Film,
  FolderUp,
  ImageDown,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  SunDim,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { BestShotItem, InputMode, MoodAccent, MoodAssessment, MoodRibbonSample } from './types/hud';
import { MoodCatalogModal } from './components/MoodCatalogModal';
import { AiAnalyzeModal } from './components/AiAnalyzeModal';
import { VideoExportModal } from './components/VideoExportModal';

const MOOD_RIBBON_BG: Record<MoodAccent, string> = {
  emerald: 'bg-emerald-400',
  cyan: 'bg-teal-300',
  sky: 'bg-sky-400',
  indigo: 'bg-indigo-400',
  amber: 'bg-amber-400',
  rose: 'bg-rose-400',
  violet: 'bg-violet-400',
  slate: 'bg-slate-400',
};

const MOOD_CARD_STYLES: Record<MoodAccent, { border: string; badge: string }> = {
  emerald: {
    border: 'border-emerald-400/45',
    badge: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35',
  },
  cyan: {
    border: 'border-teal-300/45',
    badge: 'bg-teal-400/20 text-teal-200 border-teal-300/35',
  },
  sky: {
    border: 'border-sky-400/45',
    badge: 'bg-sky-500/20 text-sky-200 border-sky-400/35',
  },
  indigo: {
    border: 'border-indigo-400/45',
    badge: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/35',
  },
  amber: {
    border: 'border-amber-400/50',
    badge: 'bg-amber-500/20 text-amber-200 border-amber-400/35',
  },
  rose: {
    border: 'border-rose-400/50',
    badge: 'bg-rose-500/20 text-rose-200 border-rose-400/35',
  },
  violet: {
    border: 'border-violet-400/50',
    badge: 'bg-violet-500/20 text-violet-200 border-violet-400/35',
  },
  slate: {
    border: 'border-slate-400/35',
    badge: 'bg-slate-500/20 text-slate-200 border-slate-400/30',
  },
};
import { formatChloeDayBadge } from './lib/dayAge';
import { captureHudSnapshot, renderHudOverlay } from './lib/hudRenderer';
import { useFaceLandmarker } from './hooks/useFaceLandmarker';
import { useAudioMonitor } from './hooks/useAudioMonitor';

function formatTimer(seconds: number): string {
  const safe = Math.max(0, seconds);
  return `${safe.toFixed(2).padStart(5, '0')}s`;
}

function formatClipTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const dayBadge = useMemo(() => formatChloeDayBadge(), []);

  const [mode, setMode] = useState<InputMode>('idle');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [clipTime, setClipTime] = useState(0);
  const [clipDuration, setClipDuration] = useState(0);
  const [clipName, setClipName] = useState<string | null>(null);
  const [timerText, setTimerText] = useState('00.00s');
  const [fpsText, setFpsText] = useState('--');
  const [toast, setToast] = useState<string | null>(null);
  const [cinemaMode, setCinemaMode] = useState(false);
  const [autoCaptureEnabled, setAutoCaptureEnabled] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [bestShots, setBestShots] = useState<BestShotItem[]>([]);
  const [previewShot, setPreviewShot] = useState<BestShotItem | null>(null);

  const cinemaModeRef = useRef(false);
  const isLowLightRef = useRef(false);
  const latestMoodRef = useRef<MoodAssessment | null>(null);
  const prevClipTimeRef = useRef(0);
  const lastAutoShotAtRef = useRef(0);
  const autoShotInFlightRef = useRef(false);
  const bestShotsRef = useRef<BestShotItem[]>([]);

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const clipVideoRef = useRef<HTMLVideoElement | null>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const clipUrlRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const timerStartRef = useRef<number>(performance.now());
  const rafRef = useRef<number | null>(null);
  const fpsAccumRef = useRef<{ frames: number; lastTs: number }>({
    frames: 0,
    lastTs: performance.now(),
  });
  const timerTextRef = useRef('00.00s');

  const {
    modelStatus,
    modelError,
    runtimeError,
    delegate,
    activeAngle,
    isZoomAssist,
    didAutoFallbackCpu,
    isLowLight,
    currentMood,
    moodSensitivity,
    moodRibbon,
    unlockedMoodIds,
    detectedFaceCount,
    isCurrentFaceLikelyAdult,
    strictBabyOnly,
    didAutoSwitchToBaby,
    setMoodSensitivity,
    setStrictBabyOnly,
    consumeAutoSwitchFlag,
    initModel,
    toggleDelegate,
    consumeAutoFallbackFlag,
    processFrame,
    lockFaceAtPoint,
    switchToNextFace,
    ignoreCurrentFace,
    focusSearchAtPoint,
    resetTracking,
    resetMoodTimeline,
  } = useFaceLandmarker();

  const {
    telemetry,
    telemetryRef,
    sensitivityLabel,
    ensureAudioContext,
    attachMediaStream,
    attachVideoElement,
    detach,
    cycleSensitivity,
    resetSilenceTimer,
    resetMonitorState,
    getCaptureAudioStream,
  } = useAudioMonitor();

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2200);
  }, []);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = null;
    }
  }, []);

  const cleanupClipUrl = useCallback(() => {
    if (clipVideoRef.current) {
      clipVideoRef.current.pause();
      clipVideoRef.current.removeAttribute('src');
      clipVideoRef.current.load();
    }
    if (clipUrlRef.current) {
      URL.revokeObjectURL(clipUrlRef.current);
      clipUrlRef.current = null;
    }
    setClipName(null);
    setClipTime(0);
    setClipDuration(0);
    setIsPlaying(false);
  }, []);

  const clearBestShots = useCallback(() => {
    for (const item of bestShotsRef.current) {
      URL.revokeObjectURL(item.previewUrl);
    }
    bestShotsRef.current = [];
    lastAutoShotAtRef.current = 0;
    setBestShots([]);
    setPreviewShot(null);
  }, []);

  const resetTimer = useCallback(() => {
    timerStartRef.current = performance.now();
    timerTextRef.current = '00.00s';
    setTimerText('00.00s');
    resetSilenceTimer();
  }, [resetSilenceTimer]);

  const startCamera = useCallback(
    async (targetFacing: 'user' | 'environment' = facingMode) => {
      setCameraError(null);
      await ensureAudioContext();
      void initModel();

      stopCameraStream();
      cleanupClipUrl();
      resetTracking();
      clearBestShots();
      resetMonitorState();
      prevClipTimeRef.current = 0;

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('此瀏覽器唔支援鏡頭 API，請用 HTTPS 開啟並使用新版 Chrome／Safari。');
        setMode('idle');
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: targetFacing },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: true,
            },
          });
        } catch {
          // Fallback: video-only if mic denied or unavailable
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: targetFacing } },
            audio: false,
          });
          showToast('未取得麥克風權限，僅啟用畫面 HUD');
        }

        streamRef.current = stream;
        setFacingMode(targetFacing);
        setMode('camera');
        resetTimer();

        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          await liveVideoRef.current.play();
        }
        await attachMediaStream(stream);
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? '請允許瀏覽器存取鏡頭同麥克風權限。'
            : '未能開啟鏡頭，請確認冇其他 App 佔用鏡頭，或用相簿匯入測試。';
        setCameraError(msg);
        setMode('idle');
      }
    },
    [
      attachMediaStream,
      cleanupClipUrl,
      clearBestShots,
      ensureAudioContext,
      facingMode,
      initModel,
      resetMonitorState,
      resetTimer,
      resetTracking,
      showToast,
      stopCameraStream,
    ]
  );

  const handleFlipCamera = useCallback(async () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    await startCamera(next);
    showToast(next === 'user' ? '已切換至前置鏡頭' : '已切換至後置鏡頭');
  }, [facingMode, showToast, startCamera]);

  const handleImportClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      await ensureAudioContext();
      void initModel();

      stopCameraStream();
      cleanupClipUrl();
      resetTracking();
      clearBestShots();
      resetMonitorState();
      prevClipTimeRef.current = 0;
      setCameraError(null);

      const url = URL.createObjectURL(file);
      clipUrlRef.current = url;
      setClipName(file.name);
      setMode('video');
      resetTimer();

      const vid = clipVideoRef.current;
      if (vid) {
        vid.src = url;
        vid.currentTime = 0;
        vid.loop = true;
        vid.muted = false;
        try {
          await attachVideoElement(vid);
          await vid.play();
          setIsPlaying(true);
        } catch (err) {
          console.warn('[App] Video autoplay blocked or audio error:', err);
          setIsPlaying(false);
          showToast('已載入短片，請按播放鍵開始分析');
        }
      }
    },
    [
      attachVideoElement,
      cleanupClipUrl,
      clearBestShots,
      ensureAudioContext,
      initModel,
      resetMonitorState,
      resetTimer,
      resetTracking,
      showToast,
      stopCameraStream,
    ]
  );

  const handleTogglePlay = useCallback(async () => {
    const vid = clipVideoRef.current;
    if (!vid) return;
    await ensureAudioContext();
    if (vid.paused) {
      try {
        await vid.play();
        setIsPlaying(true);
      } catch {
        showToast('瀏覽器阻擋播放，請再按一次');
      }
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  }, [ensureAudioContext, showToast]);

  const handleScrub = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const vid = clipVideoRef.current;
      if (!vid) return;
      const nextTime = Number(e.target.value);
      vid.currentTime = nextTime;
      prevClipTimeRef.current = nextTime;
      setClipTime(nextTime);
      resetMonitorState();
      resetMoodTimeline();
    },
    [resetMonitorState, resetMoodTimeline]
  );

  useEffect(() => {
    cinemaModeRef.current = cinemaMode;
  }, [cinemaMode]);

  useEffect(() => {
    isLowLightRef.current = isLowLight;
  }, [isLowLight]);

  useEffect(() => {
    bestShotsRef.current = bestShots;
  }, [bestShots]);

  useEffect(() => {
    latestMoodRef.current = currentMood;
  }, [currentMood]);

  const handleBackToIdle = useCallback(() => {
    detach();
    stopCameraStream();
    cleanupClipUrl();
    resetTracking();
    clearBestShots();
    setSettingsOpen(false);
    setCatalogOpen(false);
    setAiModalOpen(false);
    setExportModalOpen(false);
    setIsExportingVideo(false);
    setMode('idle');
  }, [cleanupClipUrl, clearBestShots, detach, resetTracking, stopCameraStream]);

  useEffect(() => {
    if (didAutoFallbackCpu) {
      showToast('偵測引擎已自動切換為 CPU 模式');
      consumeAutoFallbackFlag();
    }
  }, [consumeAutoFallbackFlag, didAutoFallbackCpu, showToast]);

  useEffect(() => {
    if (didAutoSwitchToBaby) {
      showToast('👶 已自動優先鎖定嵐嵐');
      consumeAutoSwitchFlag();
    }
  }, [consumeAutoSwitchFlag, didAutoSwitchToBaby, showToast]);

  const handleSwitchFace = useCallback(() => {
    if (switchToNextFace()) {
      showToast('已切換鎖定人臉');
    }
  }, [showToast, switchToNextFace]);

  const handleIgnoreCurrentFace = useCallback(() => {
    ignoreCurrentFace();
    showToast('已暫時略過此人臉，繼續搵嵐嵐');
  }, [ignoreCurrentFace, showToast]);

  const handleToggleDelegate = useCallback(async () => {
    const next = await toggleDelegate();
    showToast(`已切換偵測引擎為 ${next}`);
  }, [showToast, toggleDelegate]);

  const handleCanvasPointerDown = useCallback(
    (e: PointerEvent<HTMLCanvasElement>) => {
      if (mode === 'idle') return;
      const canvas = hudCanvasRef.current;
      const activeVideo = mode === 'camera' ? liveVideoRef.current : clipVideoRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (lockFaceAtPoint(x, y)) {
        showToast('已鎖定追蹤目標人臉');
      } else if (activeVideo && activeVideo.videoWidth > 0 && activeVideo.videoHeight > 0) {
        const fit = mode === 'camera' ? 'cover' : 'contain';
        const mirrorX = mode === 'camera' && facingMode === 'user';
        focusSearchAtPoint(
          x,
          y,
          activeVideo.videoWidth,
          activeVideo.videoHeight,
          rect.width,
          rect.height,
          fit,
          mirrorX
        );
        showToast('已聚焦點選位置多角度搜尋');
      }
    },
    [facingMode, focusSearchAtPoint, lockFaceAtPoint, mode, showToast]
  );

  const triggerDownloadBlob = useCallback((blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, []);

  const handleSnapshot = useCallback(async () => {
    const activeVideo = mode === 'camera' ? liveVideoRef.current : clipVideoRef.current;
    const hudCanvas = hudCanvasRef.current;
    if (!activeVideo || !hudCanvas || activeVideo.readyState < 2) {
      showToast('畫面未準備好，請稍候再截圖');
      return;
    }

    try {
      const blob = await captureHudSnapshot({
        videoEl: activeVideo,
        hudCanvas,
        fit: mode === 'camera' ? 'cover' : 'contain',
        mirrorX: mode === 'camera' && facingMode === 'user',
        timerText: timerTextRef.current,
        dayBadge,
        audioBanner: telemetryRef.current.statusBanner,
        audioState: telemetryRef.current.state,
        mood: currentMood,
      });

      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      triggerDownloadBlob(blob, `chloe-mood-hud-${dayBadge}-${stamp}.png`);
      showToast(`已儲存 HUD 截圖（CHLOE • ${dayBadge}）`);
    } catch (err) {
      console.error('[Snapshot] Failed:', err);
      showToast('截圖失敗，請再試一次');
    }
  }, [currentMood, dayBadge, facingMode, mode, showToast, telemetryRef, triggerDownloadBlob]);

  const handleRibbonSeek = useCallback(
    (sample: MoodRibbonSample) => {
      if (mode !== 'video' || sample.clipTimeSec === null) return;
      const vid = clipVideoRef.current;
      if (!vid) return;
      vid.currentTime = sample.clipTimeSec;
      setClipTime(sample.clipTimeSec);
      resetSilenceTimer();
      showToast(`已跳至 ${sample.emoji} ${sample.labelZh} 瞬間`);
    },
    [mode, resetSilenceTimer, showToast]
  );

  const handleDeleteBestShot = useCallback((id: string) => {
    setBestShots((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
    setPreviewShot((curr) => (curr && curr.id === id ? null : curr));
  }, []);

  // Auto Best-Shot watcher (captures sweetest smile >= 84% or yawn automatically)
  useEffect(() => {
    if (!autoCaptureEnabled || isExportingVideo || mode === 'idle' || !currentMood?.autoCaptureReason) return;
    const now = performance.now();
    if (now - lastAutoShotAtRef.current < 3500 || autoShotInFlightRef.current) return;

    const activeVideo = mode === 'camera' ? liveVideoRef.current : clipVideoRef.current;
    const hudCanvas = hudCanvasRef.current;
    if (!activeVideo || !hudCanvas || activeVideo.paused || activeVideo.readyState < 2) return;

    lastAutoShotAtRef.current = now;
    autoShotInFlightRef.current = true;
    const reason = currentMood.autoCaptureReason;
    const reasonLabel = reason === 'smile' ? '最甜笑容' : '打喊露';

    void (async () => {
      try {
        const blob = await captureHudSnapshot({
          videoEl: activeVideo,
          hudCanvas,
          fit: mode === 'camera' ? 'cover' : 'contain',
          mirrorX: mode === 'camera' && facingMode === 'user',
          timerText: timerTextRef.current,
          dayBadge,
          audioBanner: telemetryRef.current.statusBanner,
          audioState: telemetryRef.current.state,
          mood: currentMood,
        });
        const previewUrl = URL.createObjectURL(blob);
        const capturedAt = timerTextRef.current;
        const item: BestShotItem = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          blob,
          previewUrl,
          labelZh: currentMood.labelZh,
          emoji: currentMood.emoji,
          reasonLabel,
          confidence: currentMood.confidence,
          capturedAt,
          dayBadge,
        };
        setBestShots((prev) => {
          const next = [item, ...prev];
          if (next.length > 3) {
            for (const dropped of next.slice(3)) {
              URL.revokeObjectURL(dropped.previewUrl);
            }
          }
          return next.slice(0, 3);
        });
        showToast(`✨ 已自動抓拍：${reasonLabel}`);
      } catch (err) {
        console.warn('[AutoBestShot] Failed:', err);
      } finally {
        autoShotInFlightRef.current = false;
      }
    })();
  }, [autoCaptureEnabled, currentMood, dayBadge, facingMode, isExportingVideo, mode, showToast, telemetryRef]);

  // Summarize up to 3 distinct mood transitions inside the 15s ribbon
  const ribbonJourney = useMemo(() => {
    const out: Array<{ id: string; emoji: string; labelZh: string }> = [];
    for (const s of moodRibbon) {
      if (out.length === 0 || out[out.length - 1].id !== s.id) {
        out.push({ id: s.id, emoji: s.emoji, labelZh: s.labelZh });
      }
    }
    return out.slice(-3);
  }, [moodRibbon]);

  // Main HUD render loop
  useEffect(() => {
    if (mode === 'idle') {
      const canvas = hudCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    let running = true;

    const tick = (nowMs: number) => {
      if (!running) return;
      const canvas = hudCanvasRef.current;
      const activeVideo = mode === 'camera' ? liveVideoRef.current : clipVideoRef.current;

      if (canvas && activeVideo) {
        const cssW = canvas.clientWidth;
        const cssH = canvas.clientHeight;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const targetW = Math.round(cssW * dpr);
        const targetH = Math.round(cssH * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          const fit = mode === 'camera' ? 'cover' : 'contain';
          const mirrorX = mode === 'camera' && facingMode === 'user';
          const clipTimeSec = mode === 'video' ? activeVideo.currentTime || 0 : null;
          const snapshot = processFrame(
            activeVideo,
            cssW,
            cssH,
            fit,
            mirrorX,
            nowMs,
            telemetryRef.current.state,
            clipTimeSec
          );

          renderHudOverlay(ctx, {
            width: cssW,
            height: cssH,
            snapshot,
            audio: telemetryRef.current,
            nowMs,
            cinemaMode: cinemaModeRef.current,
            topSafeInset: isLowLightRef.current ? 132 : 102,
            bottomSafeInset:
              mode === 'video'
                ? cinemaModeRef.current
                  ? 255
                  : 340
                : cinemaModeRef.current
                  ? 215
                  : 285,
          });
        }
      }

      // Update timer display
      if (mode === 'video' && activeVideo) {
        const nextText = formatTimer(activeVideo.currentTime || 0);
        if (nextText !== timerTextRef.current) {
          timerTextRef.current = nextText;
          setTimerText(nextText);
        }
      } else {
        const elapsed = (nowMs - timerStartRef.current) / 1000;
        const nextText = formatTimer(elapsed);
        if (nextText !== timerTextRef.current) {
          timerTextRef.current = nextText;
          setTimerText(nextText);
        }
      }

      // Update FPS counter roughly every 0.8s
      fpsAccumRef.current.frames += 1;
      const fpsDelta = nowMs - fpsAccumRef.current.lastTs;
      if (fpsDelta >= 800) {
        const fps = Math.round((fpsAccumRef.current.frames * 1000) / fpsDelta);
        setFpsText(`${fps}`);
        fpsAccumRef.current.frames = 0;
        fpsAccumRef.current.lastTs = nowMs;
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      running = false;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [facingMode, mode, processFrame, telemetryRef]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      detach();
      stopCameraStream();
      cleanupClipUrl();
      clearBestShots();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [cleanupClipUrl, clearBestShots, detach, stopCameraStream]);

  const audioAccentClass =
    telemetry.state === 'CRYING_PEAK'
      ? 'text-amber-300 border-amber-400/50'
      : telemetry.state === 'VOCALIZING'
        ? 'text-teal-300 border-teal-400/50'
        : 'text-slate-200 border-slate-400/25';

  const barColorClass =
    telemetry.state === 'CRYING_PEAK'
      ? 'bg-amber-400'
      : telemetry.state === 'VOCALIZING'
        ? 'bg-teal-300'
        : 'bg-slate-400/50';

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#050811] text-slate-100">
      {/* Hidden file picker for album video import */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Dedicated live camera video element */}
      <video
        ref={liveVideoRef}
        playsInline
        muted
        autoPlay
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
          mode === 'camera' ? 'opacity-100' : 'opacity-0 pointer-events-none'
        } ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
      />

      {/* Dedicated imported clip video element (separate element avoids AudioContext source conflicts) */}
      <video
        ref={clipVideoRef}
        playsInline
        loop={!isExportingVideo}
        onLoadedMetadata={(e) => {
          const vid = e.currentTarget;
          setClipDuration(vid.duration || 0);
        }}
        onTimeUpdate={(e) => {
          const curr = e.currentTarget.currentTime || 0;
          if (!isExportingVideo && curr < prevClipTimeRef.current - 1.0) {
            resetMonitorState();
            resetMoodTimeline();
          }
          prevClipTimeRef.current = curr;
          setClipTime(curr);
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        className={`absolute inset-0 h-full w-full object-contain bg-[#050811] transition-opacity duration-200 ${
          mode === 'video' ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Subtle vignette for HUD readability */}
      {mode !== 'idle' && (
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#050811]/60 via-transparent to-[#050811]/75" />
      )}

      {/* Real-time MediaPipe HUD Canvas (never CSS mirrored so text always reads left-to-right) */}
      <canvas
        ref={hudCanvasRef}
        onPointerDown={handleCanvasPointerDown}
        className={`absolute inset-0 h-full w-full ${
          mode === 'idle' ? 'pointer-events-none' : 'pointer-events-auto touch-none'
        }`}
      />

      {/* Top status bar */}
      {mode !== 'idle' && (
        <header className="pointer-events-none absolute inset-x-0 top-0 z-20 px-4 pt-[max(0.85rem,env(safe-area-inset-top))]">
          <div className="flex items-start justify-between gap-2">
            <div className="pointer-events-auto flex flex-col gap-1.5">
              <div className="glass-panel flex items-center gap-2 rounded-full px-3 py-1.5">
                <span
                  className={`h-2 w-2 rounded-full ${
                    mode === 'camera' ? 'bg-teal-300 animate-pulse' : 'bg-sky-300'
                  }`}
                />
                <span className="font-mono-hud text-[11px] font-bold tracking-wider text-white">
                  CHLOE MOOD LENS
                </span>
                <span className="rounded-full bg-teal-400/20 px-2 py-0.5 font-mono-hud text-[10px] font-semibold text-teal-300 border border-teal-300/30">
                  {dayBadge}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pl-1">
                <span className="rounded-md bg-black/50 px-2 py-0.5 font-mono-hud text-[10px] text-slate-300 border border-white/10">
                  {mode === 'camera' ? 'LIVE' : 'CLIP'} • {fpsText} FPS
                </span>
                <button
                  type="button"
                  onClick={() => void handleToggleDelegate()}
                  title="點擊切換 GPU / CPU 偵測引擎"
                  className={`rounded-md px-2 py-0.5 font-mono-hud text-[10px] font-semibold border active:scale-95 transition ${
                    delegate === 'CPU'
                      ? 'bg-sky-950/75 text-sky-300 border-sky-400/40'
                      : 'bg-black/50 text-teal-300 border-teal-400/30'
                  }`}
                >
                  {delegate}
                </button>
                {(activeAngle !== 0 || isZoomAssist) && (
                  <span className="rounded-md bg-amber-950/75 px-2 py-0.5 font-mono-hud text-[10px] text-amber-300 border border-amber-400/35">
                    {isZoomAssist ? 'ZOOM ' : ''}
                    {activeAngle}°
                  </span>
                )}
                {modelStatus === 'loading' && (
                  <span className="rounded-md bg-teal-950/80 px-2 py-0.5 font-mono-hud text-[10px] text-teal-300 border border-teal-400/30">
                    載入 AI 模型...
                  </span>
                )}
                {(modelStatus === 'error' || runtimeError) && (
                  <span className="max-w-[42vw] truncate rounded-md bg-rose-950/85 px-2 py-0.5 text-[10px] text-rose-300 border border-rose-400/40">
                    {modelError || runtimeError}
                  </span>
                )}
                {mode === 'video' && clipName && (
                  <span className="max-w-[115px] truncate rounded-md bg-black/45 px-2 py-0.5 text-[10px] text-slate-300 border border-white/10">
                    {clipName}
                  </span>
                )}
                {detectedFaceCount >= 2 && (
                  <button
                    type="button"
                    onClick={handleSwitchFace}
                    className="rounded-md bg-teal-400/20 px-2 py-0.5 text-[10px] font-bold text-teal-200 border border-teal-300/45 active:scale-95 transition"
                  >
                    換人臉 ({detectedFaceCount})
                  </button>
                )}
                {currentMood && !strictBabyOnly && (
                  <button
                    type="button"
                    onClick={handleIgnoreCurrentFace}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold border active:scale-95 transition ${
                      isCurrentFaceLikelyAdult
                        ? 'bg-amber-500/25 text-amber-200 border-amber-400/50'
                        : 'bg-black/50 text-slate-300 border-white/20'
                    }`}
                  >
                    唔係嵐嵐
                  </button>
                )}
              </div>
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={resetTimer}
                title="重設計時"
                className="glass-panel flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-white active:scale-95 transition"
              >
                <span className="font-mono-hud text-sm font-bold tracking-tight">{timerText}</span>
                <RotateCcw className="h-3.5 w-3.5 text-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                aria-label="顯示與靈敏度設定"
                className={`flex h-8 w-8 items-center justify-center rounded-xl active:scale-95 transition ${
                  settingsOpen || cinemaMode
                    ? 'glass-cyan text-teal-200'
                    : 'glass-panel text-slate-300'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleBackToIdle}
                aria-label="返回主畫面"
                className="glass-panel flex h-8 w-8 items-center justify-center rounded-xl text-slate-300 active:scale-95 transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Quick Settings Popover */}
          {settingsOpen && (
            <div className="pointer-events-auto mt-2 ml-auto w-64 glass-panel rounded-2xl p-3.5 shadow-2xl border-white/20">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-bold text-white">快速設定</span>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="text-slate-400 hover:text-white"
                  aria-label="關閉設定"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex flex-col gap-3 text-[11px]">
                {/* Cinema mode */}
                <div className="flex flex-col gap-1">
                  <span className="text-slate-400">畫面風格</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCinemaMode(false)}
                      className={`rounded-lg py-1.5 font-semibold border transition ${
                        !cinemaMode
                          ? 'bg-teal-300/20 text-teal-200 border-teal-300/50'
                          : 'bg-white/5 text-slate-300 border-white/10'
                      }`}
                    >
                      科幻 HUD
                    </button>
                    <button
                      type="button"
                      onClick={() => setCinemaMode(true)}
                      className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-semibold border transition ${
                        cinemaMode
                          ? 'bg-teal-300/20 text-teal-200 border-teal-300/50'
                          : 'bg-white/5 text-slate-300 border-white/10'
                      }`}
                    >
                      <Film className="h-3 w-3" />
                      <span>純淨電影</span>
                    </button>
                  </div>
                </div>

                {/* Baby sensitivity */}
                <div className="flex flex-col gap-1">
                  <span className="text-slate-400">表情靈敏度</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMoodSensitivity('baby_soft');
                        showToast('表情靈敏度：BB 柔和（推薦）');
                      }}
                      className={`rounded-lg py-1.5 font-semibold border transition ${
                        moodSensitivity === 'baby_soft'
                          ? 'bg-emerald-400/20 text-emerald-200 border-emerald-400/50'
                          : 'bg-white/5 text-slate-300 border-white/10'
                      }`}
                    >
                      BB 柔和
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoodSensitivity('standard');
                        showToast('表情靈敏度：標準');
                      }}
                      className={`rounded-lg py-1.5 font-semibold border transition ${
                        moodSensitivity === 'standard'
                          ? 'bg-sky-400/20 text-sky-200 border-sky-400/50'
                          : 'bg-white/5 text-slate-300 border-white/10'
                      }`}
                    >
                      標準
                    </button>
                  </div>
                </div>

                {/* Auto best-shot */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-300">自動抓拍笑容／喊露</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAutoCaptureEnabled((prev) => {
                        const next = !prev;
                        showToast(next ? '已開啟自動抓拍' : '已關閉自動抓拍');
                        return next;
                      });
                    }}
                    className={`rounded-full px-3 py-1 text-[10.5px] font-bold border transition ${
                      autoCaptureEnabled
                        ? 'bg-teal-300/25 text-teal-200 border-teal-300/50'
                        : 'bg-white/5 text-slate-400 border-white/15'
                    }`}
                  >
                    {autoCaptureEnabled ? '開' : '關'}
                  </button>
                </div>

                {/* Strict baby-only filter */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-300">只鎖定 BB（過濾大人頭）</span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !strictBabyOnly;
                      setStrictBabyOnly(next);
                      showToast(
                        next ? '已開啟：只鎖定 BB（忽略大人頭）' : '已關閉：允許手動鎖定大人'
                      );
                    }}
                    className={`rounded-full px-3 py-1 text-[10.5px] font-bold border transition ${
                      strictBabyOnly
                        ? 'bg-emerald-400/25 text-emerald-200 border-emerald-400/50'
                        : 'bg-white/5 text-slate-400 border-white/15'
                    }`}
                  >
                    {strictBabyOnly ? '開' : '關'}
                  </button>
                </div>

                {/* Delegate toggle */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-300">追蹤偵測引擎</span>
                  <button
                    type="button"
                    onClick={() => void handleToggleDelegate()}
                    className="rounded-full bg-white/10 px-3 py-1 font-mono-hud text-[10.5px] font-bold text-teal-200 border border-white/15 active:scale-95 transition"
                  >
                    {delegate}
                  </button>
                </div>

                {/* 40-mood catalog button */}
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    setCatalogOpen(true);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-teal-300/35 bg-teal-400/15 px-3 py-2 font-semibold text-teal-100 active:scale-95 transition"
                >
                  <span className="flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 text-teal-300" />
                    <span>40 種心情圖鑑</span>
                  </span>
                  <span className="font-mono-hud text-[10px] text-teal-200">
                    {unlockedMoodIds.length}/40
                  </span>
                </button>

                {mode === 'video' && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      setExportModalOpen(true);
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-sky-400/35 bg-sky-500/15 px-3 py-2 font-semibold text-sky-100 active:scale-95 transition"
                  >
                    <span className="flex items-center gap-1.5">
                      <Clapperboard className="h-3.5 w-3.5 text-sky-300" />
                      <span>匯出字幕短片</span>
                    </span>
                    <span className="font-mono-hud text-[9.5px] text-sky-200">MP4</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Gentle low-light notice */}
          {isLowLight && (
            <div className="mt-2 flex justify-center">
              <div className="glass-panel flex items-center gap-1.5 rounded-full border-amber-400/40 bg-amber-950/65 px-3 py-1 text-[11px] text-amber-200">
                <SunDim className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span>環境偏暗，建議開微光（勿用閃光燈直射 BB 眼睛）</span>
              </div>
            </div>
          )}
        </header>
      )}

      {/* Toast feedback */}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 top-[112px] z-40 flex justify-center px-4">
          <div className="glass-cyan rounded-full px-4 py-1.5 text-xs font-medium text-teal-100 shadow-lg">
            {toast}
          </div>
        </div>
      )}

      {/* Idle Welcome Screen */}
      {mode === 'idle' && (
        <main className="relative z-30 flex h-full flex-col justify-between px-5 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
          {/* Decorative sci-fi grid glow */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="absolute -top-24 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-teal-400/15 blur-3xl" />
            <div className="absolute bottom-12 right-[-4rem] h-64 w-64 rounded-full bg-sky-500/10 blur-3xl" />
          </div>

          <div className="relative flex flex-col items-start gap-3">
            <div className="glass-cyan inline-flex items-center gap-2 rounded-full px-3 py-1">
              <Sparkles className="h-3.5 w-3.5 text-teal-300" />
              <span className="font-mono-hud text-[11px] font-semibold tracking-wider text-teal-200">
                PHASE 1 • LOCAL HUD ENGINE
              </span>
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-white">
              嵐嵐心聲鏡
              <span className="mt-1 block font-mono-hud text-sm font-medium tracking-[0.2em] text-teal-300/90">
                CHLOE MOOD LENS • {dayBadge}
              </span>
            </h1>
            <p className="max-w-sm text-sm leading-relaxed text-slate-300">
              即時偵測 40 種無聲表情心情、眼神與哭叫停頓節奏，並可一鍵匯入舊片重溫加裝科技感 HUD。
            </p>
          </div>

          <div className="relative flex flex-col gap-3">
            {cameraError && (
              <div className="rounded-2xl border border-rose-400/40 bg-rose-950/70 px-4 py-3 text-xs leading-relaxed text-rose-200">
                {cameraError}
              </div>
            )}

            <div className="glass-panel rounded-2xl p-3.5 flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
              <p className="text-xs leading-relaxed text-slate-300">
                <strong className="text-white">100% 本機即時運算：</strong>
                臉部追蹤與音量偵測完全喺手機瀏覽器執行，畫面唔會上傳至任何伺服器，亦唔會改動成長檔案數據。
              </p>
            </div>

            <button
              type="button"
              onClick={() => void startCamera(facingMode)}
              className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-teal-300 px-5 py-4 text-base font-bold text-[#041114] shadow-[0_0_28px_rgba(56,242,216,0.35)] active:scale-[0.98] transition"
            >
              <Camera className="h-5 w-5" />
              <span>開啟即時鏡頭 HUD</span>
            </button>

            <button
              type="button"
              onClick={handleImportClick}
              className="glass-panel flex w-full items-center justify-center gap-2.5 rounded-2xl px-5 py-3.5 text-sm font-semibold text-slate-100 active:scale-[0.98] transition"
            >
              <FolderUp className="h-4.5 w-4.5 text-teal-300" />
              <span>從相簿匯入短片測試</span>
            </button>

            <button
              type="button"
              onClick={() => setCatalogOpen(true)}
              className="glass-panel flex w-full items-center justify-center gap-2 rounded-2xl border-teal-300/30 px-5 py-2.5 text-xs font-semibold text-teal-200 active:scale-[0.98] transition"
            >
              <BookOpen className="h-4 w-4 text-teal-300" />
              <span>瀏覽 40 種心情圖鑑</span>
            </button>

            <p className="text-center font-mono-hud text-[10px] tracking-wider text-slate-500">
              TAP FACE TO LOCK TARGET • EMA α=0.35 • WEB AUDIO RMS
            </p>
          </div>
        </main>
      )}

      {/* Bottom single-hand dock (Active Camera / Clip Mode) */}
      {mode !== 'idle' && (
        <footer className="absolute inset-x-0 bottom-0 z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-md flex-col gap-2">
            {/* Live Silent Facial Mood Card */}
            {currentMood ? (
              <div
                className={`glass-panel rounded-2xl border px-3.5 py-2.5 transition-colors duration-300 ${
                  MOOD_CARD_STYLES[currentMood.accent].border
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="text-lg leading-none" aria-hidden="true">
                      {currentMood.emoji}
                    </span>
                    <span className="truncate text-sm font-bold text-white">
                      {currentMood.labelZh}
                    </span>
                    <span className="font-mono-hud text-[9.5px] font-semibold tracking-wider text-slate-400">
                      {currentMood.labelEn}
                    </span>
                    <span
                      className={`rounded-full border px-1.5 py-0.5 font-mono-hud text-[9.5px] font-bold ${
                        MOOD_CARD_STYLES[currentMood.accent].badge
                      }`}
                    >
                      {currentMood.confidence}%
                    </span>
                  </div>
                  {currentMood.changeTag && (
                    <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-teal-200 border border-white/15">
                      {currentMood.changeTag}
                    </span>
                  )}
                </div>
                <p className="mt-1 truncate text-xs text-slate-100/95">
                  「{currentMood.innerVoiceZh}」
                </p>
                <p className="mt-0.5 truncate text-[10px] text-slate-400">
                  {currentMood.cueZh}
                </p>

                {/* 15-Second Colored Mood Ribbon */}
                {moodRibbon.length > 0 && (
                  <div className="mt-2 pt-1.5 border-t border-white/10">
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/10 gap-[1px]">
                      {moodRibbon.map((sample, idx) => (
                        <button
                          key={`${sample.ts}-${idx}`}
                          type="button"
                          onClick={() => handleRibbonSeek(sample)}
                          disabled={mode !== 'video'}
                          title={`${sample.emoji} ${sample.labelZh} ${sample.confidence}%`}
                          aria-label={`${sample.labelZh} ${sample.confidence}%`}
                          className={`h-full flex-1 transition-all duration-150 ${
                            MOOD_RIBBON_BG[sample.accent]
                          } ${mode === 'video' ? 'cursor-pointer hover:brightness-125' : 'cursor-default'}`}
                        />
                      ))}
                    </div>
                    {ribbonJourney.length > 0 && (
                      <div className="mt-1 flex items-center justify-between gap-2 text-[9.5px] text-slate-300/85">
                        <span className="truncate">
                          {ribbonJourney.map((step) => `${step.emoji}${step.labelZh}`).join(' → ')}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="font-mono-hud text-[9px] text-slate-500">
                            {mode === 'video' ? '點帶跳轉' : '15s'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setCatalogOpen(true)}
                            className="rounded-full border border-teal-300/35 bg-teal-400/15 px-1.5 py-0 font-mono-hud text-[9px] font-semibold leading-tight text-teal-200 active:scale-95 transition"
                          >
                            圖鑑 {unlockedMoodIds.length}/40
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="glass-panel rounded-2xl px-3.5 py-2 text-center text-[11px] text-slate-300">
                等待鎖定嵐嵐表情以即時分析心情（無聲都分析到）
              </div>
            )}

            {/* Audio Rhythm Status Strip (hidden in Cinema Mode for ultra-clean framing) */}
            {!cinemaMode && (
              <div
                className={`glass-panel flex items-center gap-2.5 rounded-full border px-3.5 py-2 ${audioAccentClass}`}
              >
                {/* 16-bar mini equalizer */}
                <div className="flex h-5 items-end gap-[2px] shrink-0" aria-hidden="true">
                  {telemetry.waveformBars.map((bar, i) => (
                    <span
                      key={i}
                      className={`w-[2.5px] rounded-full transition-all duration-75 ${barColorClass}`}
                      style={{ height: `${Math.round(bar * 100)}%` }}
                    />
                  ))}
                </div>

                <span className="min-w-0 flex-1 truncate font-mono-hud text-[11px] font-bold tracking-wide">
                  {telemetry.statusBanner}
                </span>

                <button
                  type="button"
                  onClick={cycleSensitivity}
                  className="flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-slate-200 active:scale-95 transition"
                  title="切換收音靈敏度"
                >
                  <Volume2 className="h-3 w-3 text-teal-300" />
                  <span>{sensitivityLabel}</span>
                </button>
              </div>
            )}

            {/* Video playback scrubber */}
            {mode === 'video' && (
              <div className="glass-panel flex items-center gap-2 rounded-2xl px-3 py-2">
                <span className="font-mono-hud text-[10px] text-slate-300 w-8">
                  {formatClipTime(clipTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, clipDuration)}
                  step={0.05}
                  value={Math.min(clipTime, clipDuration || 0.1)}
                  onChange={handleScrub}
                  className="hud-slider flex-1"
                  aria-label="短片進度"
                />
                <span className="font-mono-hud text-[10px] text-slate-400 w-8 text-right">
                  {formatClipTime(clipDuration)}
                </span>
                <button
                  type="button"
                  onClick={() => setExportModalOpen(true)}
                  aria-label="匯出字幕短片"
                  className="flex shrink-0 items-center gap-1 rounded-full border border-teal-300/50 bg-teal-400/20 px-2.5 py-0.5 text-[10px] font-bold text-teal-100 active:scale-95 transition"
                >
                  <Clapperboard className="h-3 w-3 text-teal-300" />
                  <span>匯出</span>
                </button>
              </div>
            )}

            {/* Thumb-zone Action Bar */}
            <div className="flex items-center justify-around gap-2 pt-1">
              {mode === 'camera' ? (
                <>
                  <button
                    type="button"
                    onClick={handleImportClick}
                    className="glass-panel flex h-14 w-16 flex-col items-center justify-center gap-1 rounded-2xl text-slate-200 active:scale-95 transition"
                  >
                    <FolderUp className="h-5 w-5 text-teal-300" />
                    <span className="text-[10px] font-medium">相簿</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAiModalOpen(true)}
                    aria-label="AI 深度讀心"
                    className="glass-cyan flex h-14 w-16 flex-col items-center justify-center gap-1 rounded-2xl text-teal-100 active:scale-95 transition"
                  >
                    <Sparkles className="h-5 w-5 text-teal-300" />
                    <span className="text-[10px] font-bold">AI 讀心</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSnapshot()}
                    aria-label="儲存 HUD 截圖"
                    className="group relative flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full border-2 border-teal-300 bg-teal-300/15 shadow-[0_0_24px_rgba(56,242,216,0.3)] active:scale-95 transition"
                  >
                    <span className="flex h-14 w-14 flex-col items-center justify-center rounded-full bg-teal-300 text-[#041114] group-active:bg-teal-200">
                      <ImageDown className="h-5 w-5" />
                      <span className="text-[9px] font-bold leading-none mt-0.5">截圖</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleFlipCamera()}
                    className="glass-panel flex h-14 w-16 flex-col items-center justify-center gap-1 rounded-2xl text-slate-200 active:scale-95 transition"
                  >
                    <RefreshCw className="h-5 w-5 text-teal-300" />
                    <span className="text-[10px] font-medium">換鏡</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void startCamera(facingMode)}
                    className="glass-panel flex h-14 w-16 flex-col items-center justify-center gap-1 rounded-2xl text-slate-200 active:scale-95 transition"
                  >
                    <Camera className="h-5 w-5 text-teal-300" />
                    <span className="text-[10px] font-medium">鏡頭</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAiModalOpen(true)}
                      aria-label="AI 深度讀心"
                      className="glass-cyan flex h-12 w-12 items-center justify-center rounded-full text-teal-200 active:scale-95 transition"
                      title="AI 深度讀心"
                    >
                      <Sparkles className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTogglePlay()}
                      aria-label={isPlaying ? '暫停' : '播放'}
                      className="flex h-[68px] w-[68px] items-center justify-center rounded-full border-2 border-teal-300 bg-teal-300 text-[#041114] shadow-[0_0_24px_rgba(56,242,216,0.3)] active:scale-95 transition"
                    >
                      {isPlaying ? <Pause className="h-7 w-7" /> : <Play className="h-7 w-7 ml-0.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSnapshot()}
                      aria-label="截圖"
                      className="glass-cyan flex h-12 w-12 items-center justify-center rounded-full text-teal-200 active:scale-95 transition"
                      title="儲存 HUD 截圖"
                    >
                      <ImageDown className="h-5 w-5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleImportClick}
                    className="glass-panel flex h-14 w-16 flex-col items-center justify-center gap-1 rounded-2xl text-slate-200 active:scale-95 transition"
                  >
                    <FolderUp className="h-5 w-5 text-teal-300" />
                    <span className="text-[10px] font-medium">換片</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </footer>
      )}

      {/* Floating Auto Best-Shot Thumbnail Tray (top-right safe zone, clear of Live Mood Card) */}
      {mode !== 'idle' && bestShots.length > 0 && (
        <aside className="fixed right-3 top-[104px] z-30 flex flex-col items-end gap-1.5">
          <span className="rounded-full bg-black/65 px-2 py-0.5 text-[9px] font-semibold text-teal-200 border border-teal-400/30">
            抓拍 {bestShots.length}/3
          </span>
          {bestShots.map((shot) => (
            <button
              key={shot.id}
              type="button"
              onClick={() => setPreviewShot(shot)}
              className="relative h-14 w-11 overflow-hidden rounded-xl border border-teal-300/60 bg-black/70 shadow-lg active:scale-95 transition"
              title={`${shot.emoji} ${shot.reasonLabel} ${shot.confidence}%`}
            >
              <img
                src={shot.previewUrl}
                alt={shot.reasonLabel}
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[9px] leading-tight">
                {shot.emoji}
              </span>
            </button>
          ))}
        </aside>
      )}

      {/* Best-Shot Preview Modal */}
      {previewShot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setPreviewShot(null)}
        >
          <div
            className="glass-panel flex max-h-[90dvh] w-full max-w-sm flex-col gap-3 rounded-3xl p-4 border-white/20"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-lg">{previewShot.emoji}</span>
                <div className="leading-tight">
                  <div className="text-sm font-bold text-white">{previewShot.reasonLabel}</div>
                  <div className="font-mono-hud text-[10px] text-slate-400">
                    {previewShot.dayBadge} • {previewShot.capturedAt} • {previewShot.confidence}%
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewShot(null)}
                aria-label="關閉預覽"
                className="glass-panel flex h-8 w-8 items-center justify-center rounded-full text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-black">
              <img
                src={previewShot.previewUrl}
                alt={previewShot.reasonLabel}
                className="max-h-[58dvh] w-full object-contain"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleDeleteBestShot(previewShot.id)}
                className="glass-panel flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold text-rose-300 border-rose-400/30 active:scale-95 transition"
              >
                <Trash2 className="h-4 w-4" />
                <span>刪除這張</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
                  triggerDownloadBlob(
                    previewShot.blob,
                    `chloe-bestshot-${previewShot.dayBadge}-${stamp}.png`
                  );
                  showToast(`已儲存：${previewShot.reasonLabel}`);
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-teal-300 py-2.5 text-xs font-bold text-[#041114] active:scale-95 transition"
              >
                <Download className="h-4 w-4" />
                <span>儲存落相簿</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 40-Mood Encyclopedia Modal */}
      <MoodCatalogModal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        unlockedMoodIds={unlockedMoodIds}
        activeMoodId={currentMood?.id ?? null}
      />

      {/* Phase 2 AI Multimodal Mind-Reading Modal */}
      <AiAnalyzeModal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        mode={mode}
        getVideoEl={() => (mode === 'camera' ? liveVideoRef.current : clipVideoRef.current)}
        mirrorX={mode === 'camera' && facingMode === 'user'}
        getMediaStream={() => streamRef.current}
        currentMood={currentMood}
        moodRibbon={moodRibbon}
      />

      {/* Phase 3B Imported Clip HUD + Subtitle Burn-In Export Studio */}
      {mode === 'video' && (
        <VideoExportModal
          open={exportModalOpen}
          onClose={() => setExportModalOpen(false)}
          clipName={clipName}
          clipDuration={clipDuration}
          dayBadge={dayBadge}
          cinemaMode={cinemaMode}
          onSetCinemaMode={setCinemaMode}
          ensureAudioContext={ensureAudioContext}
          getVideoEl={() => clipVideoRef.current}
          getHudCanvas={() => hudCanvasRef.current}
          getAudioCaptureStream={getCaptureAudioStream}
          getLatestMood={() => latestMoodRef.current}
          getLatestTelemetry={() => telemetryRef.current}
          onPreparePlaybackFromStart={() => {
            prevClipTimeRef.current = 0;
            resetMonitorState();
            resetMoodTimeline();
          }}
          onRecordingStateChange={setIsExportingVideo}
          onToast={showToast}
        />
      )}
    </div>
  );
}
