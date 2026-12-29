import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  Download,
  Film,
  ImageDown,
  RotateCcw,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type { AudioTelemetry, MoodAssessment } from '../types/hud';
import {
  captureExportPosterPng,
  computeExportDimensions,
  pickSupportedVideoFormat,
  renderExportCompositeFrame,
  waitForVideoSeek,
  type ExportStyle,
  type ExportSubtitleLang,
  type ExportVideoResult,
} from '../lib/videoExporter';

interface VideoExportModalProps {
  open: boolean;
  onClose: () => void;
  clipName: string | null;
  clipDuration: number;
  dayBadge: string;
  cinemaMode: boolean;
  onSetCinemaMode: (val: boolean) => void;
  ensureAudioContext: () => Promise<unknown>;
  getVideoEl: () => HTMLVideoElement | null;
  getHudCanvas: () => HTMLCanvasElement | null;
  getAudioCaptureStream: () => MediaStream | null;
  getLatestMood: () => MoodAssessment | null;
  getLatestTelemetry: () => AudioTelemetry;
  onPreparePlaybackFromStart: () => void;
  onRecordingStateChange: (recording: boolean) => void;
  onToast: (msg: string) => void;
}

type Stage = 'setup' | 'recording' | 'done';

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function VideoExportModal({
  open,
  onClose,
  clipName,
  clipDuration,
  dayBadge,
  cinemaMode,
  onSetCinemaMode,
  ensureAudioContext,
  getVideoEl,
  getHudCanvas,
  getAudioCaptureStream,
  getLatestMood,
  getLatestTelemetry,
  onPreparePlaybackFromStart,
  onRecordingStateChange,
  onToast,
}: VideoExportModalProps) {
  const [stage, setStage] = useState<Stage>('setup');
  const [style, setStyle] = useState<ExportStyle>(cinemaMode ? 'cinema' : 'hud');
  const [subtitleLang, setSubtitleLang] = useState<ExportSubtitleLang>('zh');
  const [startFromBeginning, setStartFromBeginning] = useState(true);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [showAudioBar, setShowAudioBar] = useState(true);
  const [customCaptionZh, setCustomCaptionZh] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [recElapsedSec, setRecElapsedSec] = useState(0);
  const [recProgress, setRecProgress] = useState(0);
  const [result, setResult] = useState<ExportVideoResult | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const canvasStreamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const cancelledRef = useRef(false);
  const recorderErrorRef = useRef<string | null>(null);
  const resultUrlRef = useRef<string | null>(null);
  const recStartWallRef = useRef(0);
  const recordStartClipTimeRef = useRef(0);
  const recordEndClipTimeRef = useRef(0);
  const prevLoopRef = useRef(true);
  const endedHandlerRef = useRef<(() => void) | null>(null);
  const activeVideoRef = useRef<HTMLVideoElement | null>(null);
  const onRecordingStateChangeRef = useRef(onRecordingStateChange);

  useEffect(() => {
    onRecordingStateChangeRef.current = onRecordingStateChange;
  }, [onRecordingStateChange]);

  const supportedFormat = useMemo(() => pickSupportedVideoFormat(), []);

  const dims = useMemo(() => {
    const v = getVideoEl();
    if (!v || v.videoWidth === 0 || v.videoHeight === 0) return { width: 720, height: 1280 };
    return computeExportDimensions(v.videoWidth, v.videoHeight, 1280);
  }, [getVideoEl, open]);

  const cleanupResultUrl = useCallback(() => {
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setResult(null);
  }, []);

  const cleanupRecordingHandles = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (canvasStreamRef.current) {
      for (const track of canvasStreamRef.current.getTracks()) {
        track.stop();
      }
      canvasStreamRef.current = null;
    }
    const vid = activeVideoRef.current;
    if (vid) {
      if (endedHandlerRef.current) {
        vid.removeEventListener('ended', endedHandlerRef.current);
        endedHandlerRef.current = null;
      }
      vid.loop = prevLoopRef.current;
      activeVideoRef.current = null;
    }
    onRecordingStateChangeRef.current(false);
  }, []);

  useEffect(() => {
    if (open && stage === 'setup') {
      setStyle(cinemaMode ? 'cinema' : 'hud');
      setErrorMsg(null);
    }
  }, [cinemaMode, open, stage]);

  // Strictly unmount-only cleanup so parent re-renders never abort an active recording!
  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (canvasStreamRef.current) {
        for (const track of canvasStreamRef.current.getTracks()) {
          track.stop();
        }
        canvasStreamRef.current = null;
      }
      if (activeVideoRef.current) {
        if (endedHandlerRef.current) {
          activeVideoRef.current.removeEventListener('ended', endedHandlerRef.current);
          endedHandlerRef.current = null;
        }
        activeVideoRef.current.loop = prevLoopRef.current;
        activeVideoRef.current = null;
      }
      if (resultUrlRef.current) {
        URL.revokeObjectURL(resultUrlRef.current);
        resultUrlRef.current = null;
      }
      onRecordingStateChangeRef.current(false);
    };
  }, []);

  const stopRecording = useCallback((cancel = false) => {
    cancelledRef.current = cancel;
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        cleanupRecordingHandles();
        setStage('setup');
      }
    } else {
      cleanupRecordingHandles();
      setStage('setup');
    }
    const vid = activeVideoRef.current;
    if (vid) {
      try {
        vid.pause();
      } catch {
        // ignore
      }
    }
  }, [cleanupRecordingHandles]);

  const handleStartExport = useCallback(async () => {
    setErrorMsg(null);
    cleanupResultUrl();

    const videoEl = getVideoEl();
    if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth === 0) {
      setErrorMsg('短片尚未準備好，請先載入並播放短片。');
      return;
    }
    if (!supportedFormat) {
      setErrorMsg('此瀏覽器唔支援 MediaRecorder 短片匯出，請改用新版 Chrome／Safari。');
      return;
    }

    // 1. Resume AudioContext inside user gesture so Web Audio capture streams continuously
    await ensureAudioContext();

    // Align live HUD style to chosen export style so the overlay matches!
    onSetCinemaMode(style === 'cinema');

    const { width, height } = computeExportDimensions(videoEl.videoWidth, videoEl.videoHeight, 1280);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = width;
    outCanvas.height = height;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) {
      setErrorMsg('無法建立匯出畫布。');
      return;
    }

    // 2. Disable loop both imperatively & declaratively BEFORE seeking/playing
    prevLoopRef.current = videoEl.loop;
    videoEl.loop = false;
    activeVideoRef.current = videoEl;
    onRecordingStateChangeRef.current(true);

    try {
      videoEl.pause();
    } catch {
      // ignore
    }

    // 3. Await true seek to 0.00s so export never starts near the end (e.g. last 4s!)
    if (startFromBeginning) {
      onPreparePlaybackFromStart();
      await waitForVideoSeek(videoEl, 0, 2500);
    }

    recordStartClipTimeRef.current = videoEl.currentTime || 0;
    recordEndClipTimeRef.current = recordStartClipTimeRef.current;
    recorderErrorRef.current = null;

    // 4. Draw initial frame onto canvas BEFORE starting MediaRecorder
    renderExportCompositeFrame(outCtx, {
      videoEl,
      hudCanvas: getHudCanvas(),
      width,
      height,
      dayBadge,
      mood: getLatestMood(),
      telemetry: getLatestTelemetry(),
      style,
      subtitleLang,
      showAudioBar,
      customCaptionZh,
    });

    // Combine canvas video track + optional Web Audio capture track
    const canvasStream = outCanvas.captureStream(30);
    canvasStreamRef.current = canvasStream;
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    let hasAudio = false;
    if (includeAudio) {
      const audioStream = getAudioCaptureStream();
      const audioTracks = audioStream ? audioStream.getAudioTracks() : [];
      if (audioTracks.length > 0 && audioTracks[0].readyState === 'live') {
        tracks.push(audioTracks[0]);
        hasAudio = true;
      }
    }
    const mixedStream = new MediaStream(tracks);

    chunksRef.current = [];
    cancelledRef.current = false;

    let recorder: MediaRecorder;
    try {
      recorder = supportedFormat.mimeType
        ? new MediaRecorder(mixedStream, {
            mimeType: supportedFormat.mimeType,
            videoBitsPerSecond: 3_000_000,
          })
        : new MediaRecorder(mixedStream);
    } catch {
      recorder = new MediaRecorder(mixedStream);
    }

    const actualMime = recorder.mimeType || supportedFormat.mimeType || 'video/webm';
    const actualExt: 'mp4' | 'webm' = actualMime.includes('mp4') ? 'mp4' : 'webm';
    recorderRef.current = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
    };

    recorder.onerror = (ev) => {
      const errObj = (ev as unknown as { error?: Error }).error;
      recorderErrorRef.current = errObj?.message || '錄影編碼器發生錯誤';
    };

    recorder.onstop = () => {
      const wasCancelled = cancelledRef.current;
      const errMessage = recorderErrorRef.current;
      const wallElapsedSec = Math.max(0.1, (performance.now() - recStartWallRef.current) / 1000);
      const clipSpanSec = Math.max(0, recordEndClipTimeRef.current - recordStartClipTimeRef.current);
      const durationSec = Math.max(wallElapsedSec, clipSpanSec);
      cleanupRecordingHandles();
      recorderRef.current = null;

      if (wasCancelled) {
        chunksRef.current = [];
        setStage('setup');
        onToast('已取消短片匯出');
        return;
      }

      if (errMessage) {
        chunksRef.current = [];
        setErrorMsg(`短片編碼失敗：${errMessage}`);
        setStage('setup');
        return;
      }

      if (chunksRef.current.length === 0) {
        setErrorMsg('未錄到有效影片內容，請再試一次。');
        setStage('setup');
        return;
      }

      const blob = new Blob(chunksRef.current, { type: actualMime });
      chunksRef.current = [];
      const url = URL.createObjectURL(blob);
      resultUrlRef.current = url;
      setResult({
        blob,
        url,
        mimeType: actualMime,
        ext: actualExt,
        durationSec,
        width,
        height,
        hasAudio,
      });
      setStage('done');
      onToast(`匯出完成（${actualExt.toUpperCase()}，${durationSec.toFixed(1)}s）！`);
    };

    const onEnded = () => {
      const curDuration = videoEl.duration || clipDuration;
      if (!videoEl.ended && curDuration > 0 && videoEl.currentTime < curDuration - 0.15) {
        return;
      }
      recordEndClipTimeRef.current = curDuration || videoEl.currentTime || recordEndClipTimeRef.current;
      // Draw final composite frame right before finalizing recorder
      renderExportCompositeFrame(outCtx, {
        videoEl,
        hudCanvas: getHudCanvas(),
        width,
        height,
        dayBadge,
        mood: getLatestMood(),
        telemetry: getLatestTelemetry(),
        style,
        subtitleLang,
        showAudioBar,
        customCaptionZh,
      });
      stopRecording(false);
    };
    endedHandlerRef.current = onEnded;
    videoEl.addEventListener('ended', onEnded, { once: true });

    // 5. Start playback & recorder cleanly (NO timeslice so MP4 moov header has full duration!)
    try {
      await videoEl.play();
    } catch {
      cleanupRecordingHandles();
      setErrorMsg('瀏覽器阻擋播放，請先喺畫面按播放鍵後再匯出。');
      return;
    }

    recStartWallRef.current = performance.now();
    setRecElapsedSec(0);
    setRecProgress(0);
    setStage('recording');
    recorder.start();

    const drawLoop = () => {
      if (cancelledRef.current || !recorderRef.current || recorderRef.current.state === 'inactive') {
        return;
      }
      recordEndClipTimeRef.current = Math.max(recordEndClipTimeRef.current, videoEl.currentTime || 0);
      renderExportCompositeFrame(outCtx, {
        videoEl,
        hudCanvas: getHudCanvas(),
        width,
        height,
        dayBadge,
        mood: getLatestMood(),
        telemetry: getLatestTelemetry(),
        style,
        subtitleLang,
        showAudioBar,
        customCaptionZh,
      });
      const elapsed = (performance.now() - recStartWallRef.current) / 1000;
      setRecElapsedSec(elapsed);
      if (clipDuration > 0) {
        setRecProgress(Math.min(1, videoEl.currentTime / clipDuration));
      }
      rafRef.current = window.requestAnimationFrame(drawLoop);
    };
    rafRef.current = window.requestAnimationFrame(drawLoop);
  }, [
    cleanupRecordingHandles,
    cleanupResultUrl,
    clipDuration,
    customCaptionZh,
    dayBadge,
    ensureAudioContext,
    getAudioCaptureStream,
    getHudCanvas,
    getLatestMood,
    getLatestTelemetry,
    getVideoEl,
    includeAudio,
    onPreparePlaybackFromStart,
    onSetCinemaMode,
    onToast,
    showAudioBar,
    startFromBeginning,
    stopRecording,
    style,
    subtitleLang,
    supportedFormat,
  ]);

  const handleDownloadPoster = useCallback(async () => {
    const videoEl = getVideoEl();
    if (!videoEl || videoEl.readyState < 2) {
      setErrorMsg('畫面尚未準備好，請稍候再匯出海報。');
      return;
    }
    try {
      const blob = await captureExportPosterPng({
        videoEl,
        hudCanvas: getHudCanvas(),
        dayBadge,
        mood: getLatestMood(),
        telemetry: getLatestTelemetry(),
        style,
        subtitleLang,
        showAudioBar,
        customCaptionZh,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      a.href = url;
      a.download = `chloe-poster-${dayBadge}-${stamp}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      onToast('已匯出高清海報 PNG');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '匯出海報失敗');
    }
  }, [
    customCaptionZh,
    dayBadge,
    getHudCanvas,
    getLatestMood,
    getLatestTelemetry,
    getVideoEl,
    onToast,
    showAudioBar,
    style,
    subtitleLang,
  ]);

  const handleDownloadVideo = useCallback(() => {
    if (!result) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const a = document.createElement('a');
    a.href = result.url;
    a.download = `chloe-mood-${dayBadge}-${stamp}.${result.ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onToast(`已開始下載 ${result.ext.toUpperCase()} 短片`);
  }, [dayBadge, onToast, result]);

  const handleClose = useCallback(() => {
    if (stage === 'recording') return;
    cleanupResultUrl();
    setStage('setup');
    onClose();
  }, [cleanupResultUrl, onClose, stage]);

  if (!open && stage !== 'recording') return null;

  // Compact top floating banner while recording (keeps full video + HUD visible!)
  if (stage === 'recording') {
    return (
      <div className="pointer-events-auto fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-50 px-3">
        <div className="mx-auto max-w-md glass-panel rounded-2xl border border-rose-400/60 bg-[#12070c]/90 p-3 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500 animate-pulse" />
              <span className="truncate text-xs font-bold text-white">
                正在本機燒錄字幕短片
              </span>
              <span className="shrink-0 font-mono-hud text-[10.5px] text-rose-200">
                {formatSec(recElapsedSec)} / {formatSec(clipDuration)}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => stopRecording(false)}
                className="flex items-center gap-1 rounded-lg bg-teal-300 px-2.5 py-1 text-[10.5px] font-bold text-[#041114] active:scale-95 transition"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>完成</span>
              </button>
              <button
                type="button"
                onClick={() => stopRecording(true)}
                className="rounded-lg border border-white/20 bg-white/10 px-2 py-1 text-[10.5px] text-slate-200 active:scale-95 transition"
              >
                取消
              </button>
            </div>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full bg-rose-400 transition-all duration-150"
              style={{ width: `${Math.round(recProgress * 100)}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
      onClick={handleClose}
    >
      <div
        className="glass-panel flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border-white/20 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <Clapperboard className="h-4 w-4 shrink-0 text-teal-300" />
            <h2 className="truncate text-sm font-bold text-white">
              {stage === 'done' ? '短片匯出完成' : '短片字幕燒錄工作坊'}
            </h2>
            {supportedFormat && (
              <span className="shrink-0 rounded-full border border-teal-300/35 bg-teal-400/15 px-2 py-0.5 font-mono-hud text-[9.5px] font-semibold text-teal-200">
                {supportedFormat.label}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="關閉匯出面板"
            className="glass-panel flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-300 active:scale-95 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-xs">
          {stage === 'setup' && (
            <>
              {/* Clip summary */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-2.5 text-[11px] text-slate-300">
                <div className="truncate font-semibold text-white">
                  {clipName || '已匯入短片'}
                </div>
                <div className="mt-0.5 font-mono-hud text-[10px] text-slate-400">
                  長度 {formatSec(clipDuration)} • 輸出 {dims.width}×{dims.height} • 100% 本機合成零上傳
                </div>
              </div>

              {/* Style */}
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-200">畫面風格</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStyle('hud')}
                    className={`rounded-xl border py-2 font-semibold transition ${
                      style === 'hud'
                        ? 'border-teal-300/60 bg-teal-300/20 text-teal-100'
                        : 'border-white/10 bg-white/5 text-slate-300'
                    }`}
                  >
                    科幻 HUD
                  </button>
                  <button
                    type="button"
                    onClick={() => setStyle('cinema')}
                    className={`flex items-center justify-center gap-1 rounded-xl border py-2 font-semibold transition ${
                      style === 'cinema'
                        ? 'border-teal-300/60 bg-teal-300/20 text-teal-100'
                        : 'border-white/10 bg-white/5 text-slate-300'
                    }`}
                  >
                    <Film className="h-3.5 w-3.5" />
                    <span>純淨電影</span>
                  </button>
                </div>
              </div>

              {/* Subtitle language */}
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-200">字幕語言</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'zh', label: '廣東話' },
                      { id: 'en', label: 'English' },
                      { id: 'bilingual', label: '中英雙語' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSubtitleLang(opt.id)}
                      className={`rounded-xl border py-1.5 font-semibold transition ${
                        subtitleLang === opt.id
                          ? 'border-sky-400/60 bg-sky-400/20 text-sky-100'
                          : 'border-white/10 bg-white/5 text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Start point */}
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-200">燒錄範圍</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStartFromBeginning(true)}
                    className={`rounded-xl border py-1.5 font-semibold transition ${
                      startFromBeginning
                        ? 'border-teal-300/60 bg-teal-300/20 text-teal-100'
                        : 'border-white/10 bg-white/5 text-slate-300'
                    }`}
                  >
                    由頭燒錄整條片
                  </button>
                  <button
                    type="button"
                    onClick={() => setStartFromBeginning(false)}
                    className={`rounded-xl border py-1.5 font-semibold transition ${
                      !startFromBeginning
                        ? 'border-teal-300/60 bg-teal-300/20 text-teal-100'
                        : 'border-white/10 bg-white/5 text-slate-300'
                    }`}
                  >
                    由現時位置開始
                  </button>
                </div>
              </div>

              {/* Audio & bar toggles */}
              <div className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5 text-[11px]">
                <label className="flex cursor-pointer items-center justify-between">
                  <span className="flex items-center gap-1.5 text-slate-200">
                    <Volume2 className="h-3.5 w-3.5 text-teal-300" />
                    <span>保留原片聲音</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={includeAudio}
                    onChange={(e) => setIncludeAudio(e.target.checked)}
                    className="h-4 w-4 accent-teal-400"
                  />
                </label>
                {style === 'hud' && (
                  <label className="flex cursor-pointer items-center justify-between">
                    <span className="text-slate-200">顯示底部聲音狀態條</span>
                    <input
                      type="checkbox"
                      checked={showAudioBar}
                      onChange={(e) => setShowAudioBar(e.target.checked)}
                      className="h-4 w-4 accent-teal-400"
                    />
                  </label>
                )}
              </div>

              {/* Optional custom subtitle */}
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  自訂固定心聲對白（留空＝自動跟隨 40 心情）
                </span>
                <input
                  type="text"
                  value={customCaptionZh}
                  onChange={(e) => setCustomCaptionZh(e.target.value)}
                  maxLength={60}
                  placeholder="例如：嵐嵐第一個聖誕節快樂～"
                  className="w-full rounded-xl border border-white/15 bg-black/35 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-teal-300/60 focus:outline-none"
                />
              </div>

              {errorMsg && (
                <div className="rounded-2xl border border-rose-400/50 bg-rose-950/60 p-2.5 text-[11px] text-rose-200">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleStartExport()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-300 py-3 text-sm font-bold text-[#041114] shadow-[0_0_22px_rgba(56,242,216,0.3)] active:scale-[0.98] transition"
              >
                <Clapperboard className="h-4 w-4" />
                <span>開始燒錄匯出短片</span>
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadPoster()}
                className="glass-panel flex w-full items-center justify-center gap-2 rounded-2xl py-2.5 text-xs font-semibold text-teal-200 active:scale-[0.98] transition"
              >
                <ImageDown className="h-4 w-4 text-teal-300" />
                <span>匯出當前高清海報 PNG</span>
              </button>

              <p className="text-center text-[10px] text-slate-400">
                匯出速度約為 1× 即時播放；錄製期間請保持螢幕亮著。
              </p>
            </>
          )}

          {stage === 'done' && result && (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-2xl border border-white/15 bg-black">
                <video
                  src={result.url}
                  controls
                  playsInline
                  className="max-h-[48dvh] w-full object-contain"
                />
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-2.5 text-center font-mono-hud text-[10.5px] text-slate-300">
                {result.ext.toUpperCase()} • {result.width}×{result.height} •{' '}
                {(result.blob.size / (1024 * 1024)).toFixed(2)} MB •{' '}
                {result.durationSec.toFixed(1)}s •{' '}
                {result.hasAudio ? '有聲' : '無聲'}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    cleanupResultUrl();
                    setStage('setup');
                  }}
                  className="glass-panel flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold text-slate-200 active:scale-95 transition"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>再匯出一次</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadVideo}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-teal-300 py-2.5 text-xs font-bold text-[#041114] active:scale-95 transition"
                >
                  <Download className="h-4 w-4" />
                  <span>儲存短片</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
