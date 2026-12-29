import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Loader2,
  Mic,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  X,
} from 'lucide-react';
import type {
  AiAnalyzeResponse,
  ChloeContextSummary,
  ContextPillId,
  InputMode,
  MoodAssessment,
  MoodRibbonSample,
  RedFlagId,
} from '../types/hud';
import {
  ApiError,
  fetchChloeContext,
  fetchPhase2Health,
  getStoredPasscode,
  requestAiAnalysis,
  setStoredPasscode,
} from '../lib/phase2Api';
import {
  collectMultimodalClip,
  summarizeMoodTimeline,
  type CapturedFrame,
} from '../lib/phase2Capture';

const CONTEXT_PILL_OPTIONS: Array<{ id: ContextPillId; labelZh: string; emoji: string }> = [
  { id: 'just_fed', labelZh: '剛飲奶', emoji: '🍼' },
  { id: 'diaper_pending', labelZh: '未換片', emoji: '💧' },
  { id: 'sleepy_time', labelZh: '想瞓覺', emoji: '😴' },
  { id: 'vaccine_48h', labelZh: '48h內打咗針', emoji: '💉' },
  { id: 'just_burped', labelZh: '剛掃風', emoji: '💨' },
];

const RED_FLAG_OPTIONS: Array<{ id: RedFlagId; labelZh: string }> = [
  { id: 'fever_38', labelZh: '發燒 ≥ 38.0°C' },
  { id: 'projectile_or_bilious_vomit', labelZh: '噴射性或黃綠色嘔吐' },
  { id: 'blood_or_clay_stool', labelZh: '血便或陶土色便' },
  { id: 'milk_drop_30pct', labelZh: '奶量急跌 > 30%' },
  { id: 'wet_diapers_low', labelZh: '有效濕尿片 < 5 片/日' },
  { id: 'lethargic_unresponsive', labelZh: '異常嗜睡難喚醒' },
  { id: 'high_pitched_cry', labelZh: '異常尖聲持續哭鬧' },
];

interface AiAnalyzeModalProps {
  open: boolean;
  onClose: () => void;
  mode: InputMode;
  getVideoEl: () => HTMLVideoElement | null;
  mirrorX: boolean;
  getMediaStream: () => MediaStream | null;
  currentMood: MoodAssessment | null;
  moodRibbon: MoodRibbonSample[];
}

function formatModelBadge(modelId: string): string {
  if (modelId.includes('gemma-4-26b')) return 'Gemma 4 26B';
  if (modelId.includes('llama-4-scout')) return 'Llama 4 Scout';
  if (modelId.includes('mistral-small-3.1')) return 'Mistral Small 3.1';
  return modelId;
}

type Stage = 'setup' | 'capturing' | 'analyzing' | 'result';

export function AiAnalyzeModal({
  open,
  onClose,
  mode,
  getVideoEl,
  mirrorX,
  getMediaStream,
  currentMood,
  moodRibbon,
}: AiAnalyzeModalProps) {
  const [stage, setStage] = useState<Stage>('setup');
  const [passcode, setPasscode] = useState(() => getStoredPasscode());
  const [passcodeRequired, setPasscodeRequired] = useState(true);
  const [passcodeExpanded, setPasscodeExpanded] = useState(false);
  const [passcodeError, setPasscodeError] = useState<string | null>(null);
  const [context, setContext] = useState<ChloeContextSummary | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [geminiReady, setGeminiReady] = useState<boolean | null>(null);
  const [activeModel, setActiveModel] = useState<string>('gemini-helium');

  const [selectedPills, setSelectedPills] = useState<ContextPillId[]>([]);
  const [selectedRedFlags, setSelectedRedFlags] = useState<RedFlagId[]>([]);
  const [redFlagOpen, setRedFlagOpen] = useState(false);
  const [userNote, setUserNote] = useState('');

  const [captureProgress, setCaptureProgress] = useState(0);
  const [remainingSec, setRemainingSec] = useState(6);
  const [captureHasAudio, setCaptureHasAudio] = useState(false);
  const [capturedFrames, setCapturedFrames] = useState<CapturedFrame[]>([]);

  const [result, setResult] = useState<AiAnalyzeResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      return;
    }

    setStage('setup');
    setErrorMsg(null);
    setPasscodeError(null);
    setPasscodeExpanded(false);
    setSelectedRedFlags([]);
    setRedFlagOpen(false);
    setResult(null);
    setCapturedFrames([]);

    let cancelled = false;
    void (async () => {
      const health = await fetchPhase2Health();
      if (cancelled) return;
      if (health) {
        setGeminiReady(health.geminiConfigured);
        setPasscodeRequired(health.passcodeRequired);
        setActiveModel(health.model);
        if (!health.passcodeRequired || getStoredPasscode()) {
          setContextLoading(true);
          try {
            const ctx = await fetchChloeContext(getStoredPasscode());
            if (!cancelled) {
              setContext(ctx);
              if (ctx.vaccineWithin72h) {
                setSelectedPills((prev) =>
                  prev.includes('vaccine_48h') ? prev : [...prev, 'vaccine_48h']
                );
              }
            }
          } catch (err) {
            if (!cancelled && err instanceof ApiError && err.status === 401) {
              setPasscodeError('請輸入正確嘅家庭通關碼');
            }
          } finally {
            if (!cancelled) setContextLoading(false);
          }
        }
      } else {
        setGeminiReady(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const togglePill = (id: ContextPillId) => {
    setSelectedPills((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleRedFlag = (id: RedFlagId) => {
    setSelectedRedFlags((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleLoadContext = async () => {
    setPasscodeError(null);
    setErrorMsg(null);
    setStoredPasscode(passcode);
    setContextLoading(true);
    try {
      const ctx = await fetchChloeContext(passcode);
      setContext(ctx);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setPasscodeError(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : '未能連線至後端 API');
      }
    } finally {
      setContextLoading(false);
    }
  };

  const activeVideoForLabel = getVideoEl();
  const isPausedVideo = mode === 'video' && Boolean(activeVideoForLabel?.paused);

  const handleStartAnalyze = async () => {
    setErrorMsg(null);
    setPasscodeError(null);
    setStoredPasscode(passcode);

    const hasRedFlags = selectedRedFlags.length > 0;
    const videoEl = getVideoEl();

    // If parent ticked red flags, skip long capture and run immediate safe triage
    if (hasRedFlags) {
      setStage('analyzing');
      try {
        const res = await requestAiAnalysis(
          {
            mode: mode === 'video' ? 'video' : 'camera',
            frames: [],
            audio: null,
            contextPills: selectedPills,
            redFlags: selectedRedFlags,
            moodTimelineSummary: summarizeMoodTimeline(moodRibbon, currentMood),
            userNote,
          },
          passcode
        );
        setResult(res);
        setContext(res.context);
        setStage('result');
      } catch (err) {
        // Offline / passcode fail fallback: ALWAYS show deterministic crimson alert card locally!
        const labels = RED_FLAG_OPTIONS.filter((r) => selectedRedFlags.includes(r.id)).map(
          (r) => r.labelZh
        );
        setResult({
          ok: true,
          model: 'local-safety-circuit-breaker',
          context: context ?? {
            source: 'local_fallback',
            todayHkt: new Date().toISOString().slice(0, 10),
            dayAge: 0,
            dayBadge: 'CHLOE',
            birthDate: '2026-08-26',
            netWeightKg: null,
            netWeightDate: null,
            netWeightConditionZh: null,
            milkTargetMl: null,
            dailyLog: null,
            recentVaccineNoteZh: null,
            vaccineWithin72h: false,
            dataUpdatedAt: null,
          },
          analysis: {
            headlineZh: '⚠️ 偵測到兒科紅旗警號，建議盡快求醫',
            innerVoiceZh: '',
            audioObservationZh: '已啟動本機安全熔斷，停止娛樂性解讀。',
            visualObservationZh: '已啟動本機安全熔斷，停止娛樂性解讀。',
            topCauses: [
              {
                labelZh: '需由兒科醫生即時臨床評估',
                probabilityPct: 100,
                rationaleZh: labels.join('、'),
              },
            ],
            careStepsZh: [
              '立即記錄體溫、症狀開始時間、最近飲奶量與今日有效濕片數。',
              '盡快聯絡註冊兒科醫生；如伴隨呼吸困難、抽搐或難以喚醒請立即前往急症室。',
              '等待求醫期間切勿自行餵服成藥或偏方。',
            ],
            redFlagTriggered: true,
            redFlagReasonsZh: labels,
            disclaimerZh:
              err instanceof Error
                ? `已優先啟用安全提醒（${err.message}）。本工具不取代註冊兒科醫生之臨床診斷。`
                : '本工具不取代註冊兒科醫生之臨床診斷。',
          },
        });
        setStage('result');
      }
      return;
    }

    if (!videoEl || videoEl.readyState < 2) {
      setErrorMsg('畫面尚未準備好，請返回先開啟鏡頭或播放短片。');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setStage('capturing');
    setCaptureProgress(0);
    setRemainingSec(6);
    setCapturedFrames([]);

    try {
      const clip = await collectMultimodalClip({
        videoEl,
        mirrorX,
        mediaStream: mode === 'camera' ? getMediaStream() : null,
        durationMs: isPausedVideo ? 0 : 6000,
        frameCount: isPausedVideo ? 1 : 4,
        signal: controller.signal,
        onProgress: (progress, remSec, hasAudio) => {
          setCaptureProgress(progress);
          setRemainingSec(remSec);
          setCaptureHasAudio(hasAudio);
        },
      });

      setCapturedFrames(clip.frames);
      setStage('analyzing');

      const res = await requestAiAnalysis(
        {
          mode: mode === 'video' ? 'video' : 'camera',
          frames: clip.frames.map((f) => ({ mimeType: f.mimeType, data: f.data })),
          audio: clip.audio ? { mimeType: clip.audio.mimeType, data: clip.audio.data } : null,
          contextPills: selectedPills,
          redFlags: selectedRedFlags,
          moodTimelineSummary: summarizeMoodTimeline(moodRibbon, currentMood),
          userNote,
        },
        passcode
      );

      setResult(res);
      setContext(res.context);
      setStage('result');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof ApiError && err.status === 401) {
        setPasscodeError(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : '分析失敗，請再試一次。');
      }
      setStage('setup');
    } finally {
      abortRef.current = null;
    }
  };

  const isRedFlagResult = Boolean(result?.analysis.redFlagTriggered);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border shadow-2xl ${
          isRedFlagResult
            ? 'border-rose-500/80 bg-[#1a070b]/95'
            : 'glass-panel border-white/20'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between gap-2 border-b px-4 py-3 ${
            isRedFlagResult ? 'border-rose-500/40 bg-rose-950/60' : 'border-white/10'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            {isRedFlagResult ? (
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
            ) : (
              <Sparkles className="h-4 w-4 shrink-0 text-teal-300" />
            )}
            <h2 className="truncate text-sm font-bold text-white">
              {isRedFlagResult ? '兒科紅旗安全熔斷' : 'AI 多模態深度讀心'}
            </h2>
            {!isRedFlagResult && (
              <span className="shrink-0 rounded-full border border-teal-300/35 bg-teal-400/15 px-2 py-0.5 font-mono-hud text-[9.5px] font-semibold text-teal-200">
                {formatModelBadge(activeModel)}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉 AI 深度讀心"
            className="glass-panel flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-300 active:scale-95 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-xs">
          {/* Read-only Chloe context chip */}
          {context && (
            <div
              className={`rounded-2xl border p-2.5 text-[11px] leading-relaxed ${
                isRedFlagResult
                  ? 'border-rose-400/40 bg-rose-950/40 text-rose-100'
                  : 'border-white/10 bg-white/[0.04] text-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-semibold text-white">
                <span>
                  嵐嵐 {context.dayBadge}（{context.todayHkt}）
                </span>
                <span className="font-mono-hud text-[9.5px] text-teal-300">
                  {context.source === 'local_file'
                    ? '本機唯讀'
                    : context.source === 'github_raw'
                      ? '雲端唯讀'
                      : '基本檔案'}
                </span>
              </div>
              {context.netWeightKg !== null && context.milkTargetMl && (
                <div className="mt-0.5">
                  推算淨重 <strong className="text-white">{context.netWeightKg.toFixed(2)} kg</strong>
                  （目標奶量 {context.milkTargetMl.min}–{context.milkTargetMl.max} mL/日）
                </div>
              )}
              {context.dailyLog && (
                <div className="mt-0.5 text-[10.5px]">
                  {context.dailyLog.isToday ? '今日' : `最近(${context.dailyLog.date})參考`}：奶量{' '}
                  {context.dailyLog.milkMl ?? '未記'} mL・有效濕片{' '}
                  {context.dailyLog.effectiveWetDiapers ?? '未記'} 片
                  {!context.dailyLog.isToday && (
                    <span className="ml-1 text-amber-300">（今日未紀錄）</span>
                  )}
                </div>
              )}
              {context.recentVaccineNoteZh && (
                <div className="mt-0.5 text-[10.5px] text-amber-200">
                  疫苗近況：{context.recentVaccineNoteZh}
                </div>
              )}
            </div>
          )}

          {/* Setup stage */}
          {stage === 'setup' && (
            <>
              {/* Passcode row (collapses neatly once verified!) */}
              {passcodeRequired && (
                context && !passcodeError && !passcodeExpanded ? (
                  <div className="flex items-center justify-between rounded-xl border border-teal-300/25 bg-teal-400/10 px-3 py-1.5 text-[10.5px]">
                    <span className="flex items-center gap-1.5 text-teal-100">
                      <KeyRound className="h-3.5 w-3.5 text-teal-300" />
                      <span>家庭通關碼已驗證</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setPasscodeExpanded(true)}
                      className="text-teal-300 underline-offset-2 hover:underline"
                    >
                      更改
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5">
                    <label className="flex items-center justify-between gap-1.5 text-[11px] font-semibold text-slate-200">
                      <span className="flex items-center gap-1.5">
                        <KeyRound className="h-3.5 w-3.5 text-teal-300" />
                        <span>家庭通關碼（記於本機）</span>
                      </span>
                      {context && !passcodeError && (
                        <button
                          type="button"
                          onClick={() => setPasscodeExpanded(false)}
                          className="text-[10px] font-normal text-slate-400"
                        >
                          收起
                        </button>
                      )}
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="password"
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        placeholder="輸入 FAMILY_PASSCODE"
                        className="flex-1 rounded-xl border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-teal-300/60 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setPasscodeExpanded(false);
                          void handleLoadContext();
                        }}
                        disabled={contextLoading}
                        className="shrink-0 rounded-xl border border-teal-300/40 bg-teal-400/15 px-3 py-1.5 text-[11px] font-semibold text-teal-100 active:scale-95 transition"
                      >
                        {contextLoading ? '載入中' : '驗證'}
                      </button>
                    </div>
                    {passcodeError && (
                      <p className="text-[10.5px] text-rose-300">{passcodeError}</p>
                    )}
                  </div>
                )
              )}

              {/* Context pills */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-200">
                  情境膠囊（可選，幫助 AI 更準確判斷）
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {CONTEXT_PILL_OPTIONS.map((pill) => {
                    const active = selectedPills.includes(pill.id);
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => togglePill(pill.id)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                          active
                            ? 'border-teal-300/60 bg-teal-300/20 text-teal-100'
                            : 'border-white/10 bg-white/5 text-slate-300'
                        }`}
                      >
                        {pill.emoji} {pill.labelZh}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional parent note */}
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  補充備註（可留空）
                </span>
                <input
                  type="text"
                  value={userNote}
                  onChange={(e) => setUserNote(e.target.value)}
                  maxLength={120}
                  placeholder="例如：啱啱醒咗喊咗 3 分鐘…"
                  className="w-full rounded-xl border border-white/15 bg-black/35 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-teal-300/60 focus:outline-none"
                />
              </div>

              {/* Collapsible Red-Flag self-check */}
              <div className="overflow-hidden rounded-2xl border border-rose-400/35 bg-rose-950/25">
                <button
                  type="button"
                  onClick={() => setRedFlagOpen((prev) => !prev)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-semibold text-rose-200"
                >
                  <span className="flex items-center gap-1.5">
                    <Stethoscope className="h-3.5 w-3.5 text-rose-400" />
                    <span>
                      兒科紅旗自檢
                      {selectedRedFlags.length > 0 && `（已勾選 ${selectedRedFlags.length} 項）`}
                    </span>
                  </span>
                  {redFlagOpen ? (
                    <ChevronUp className="h-4 w-4 text-rose-300" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-rose-300" />
                  )}
                </button>
                {redFlagOpen && (
                  <div className="grid grid-cols-1 gap-1.5 border-t border-rose-400/20 px-3 py-2.5">
                    {RED_FLAG_OPTIONS.map((item) => {
                      const checked = selectedRedFlags.includes(item.id);
                      return (
                        <label
                          key={item.id}
                          className="flex cursor-pointer items-center gap-2 text-[11px] text-rose-100"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRedFlag(item.id)}
                            className="h-3.5 w-3.5 rounded border-rose-400/60 accent-rose-500"
                          />
                          <span>{item.labelZh}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedRedFlags.length > 0 && (
                <div className="flex items-start gap-2 rounded-2xl border border-rose-400/60 bg-rose-950/70 p-2.5 text-[11px] text-rose-100">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>
                    你已勾選紅旗警號。系統會即時啟用<strong>安全熔斷</strong>，隱藏娛樂性心聲並整理就醫重點清單。
                  </span>
                </div>
              )}

              {geminiReady === false && selectedRedFlags.length === 0 && (
                <div className="rounded-2xl border border-amber-400/40 bg-amber-950/40 p-2.5 text-[10.5px] text-amber-200">
                  提示：目前端點未偵測到雲端 API 設定；如喺靜態站開啟，請先於 Cloudflare Pages Secrets 設定環境變數。
                </div>
              )}

              {errorMsg && (
                <div className="rounded-2xl border border-rose-400/50 bg-rose-950/60 p-2.5 text-[11px] text-rose-200">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleStartAnalyze()}
                className={`flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold active:scale-[0.98] transition ${
                  selectedRedFlags.length > 0
                    ? 'bg-rose-500 text-white shadow-[0_0_20px_rgba(244,63,94,0.45)]'
                    : 'bg-teal-300 text-[#041114] shadow-[0_0_22px_rgba(56,242,216,0.3)]'
                }`}
              >
                {selectedRedFlags.length > 0 ? (
                  <>
                    <ShieldAlert className="h-4 w-4" />
                    <span>立即啟用紅旗就醫評估</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>
                      {isPausedVideo
                        ? '分析當前靜止畫面'
                        : '採集 6 秒畫面＋聲音並深度讀心'}
                    </span>
                  </>
                )}
              </button>
              <p className="text-center text-[10px] text-slate-400">
                無雲端留存（即時分析完即棄，不保存影像／音訊）
              </p>
            </>
          )}

          {/* Capturing stage */}
          {stage === 'capturing' && (
            <div className="space-y-3 py-4 text-center">
              <div className="mx-auto flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 border-teal-300 bg-teal-400/15">
                <span className="font-mono-hud text-xl font-bold text-teal-200">
                  {remainingSec.toFixed(1)}s
                </span>
              </div>
              <p className="text-xs font-semibold text-white">
                正在本機採集 4 張 512px 縮圖{captureHasAudio ? '＋壓縮音訊' : ''}…
              </p>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-teal-300 transition-all duration-150"
                  style={{ width: `${Math.round(captureProgress * 100)}%` }}
                />
              </div>
              <div className="flex items-center justify-center gap-1.5 text-[10.5px] text-slate-400">
                <Mic className="h-3.5 w-3.5 text-teal-300" />
                <span>
                  {captureHasAudio
                    ? '已同步錄製即時環境聲音'
                    : mode === 'video'
                      ? '舊片模式：僅擷取關鍵畫面＋微表情時間線'
                      : '未取得即時音軌：僅擷取關鍵畫面＋微表情時間線'}
                </span>
              </div>
            </div>
          )}

          {/* Analyzing stage */}
          {stage === 'analyzing' && (
            <div className="space-y-3 py-6 text-center">
              <Loader2 className="mx-auto h-9 w-9 animate-spin text-teal-300" />
              <p className="text-xs font-semibold text-white">
                AI 正在綜合表情、聲音與嵐嵐照顧紀錄分析中…
              </p>
              {capturedFrames.length > 0 && (
                <div className="flex justify-center gap-1.5">
                  {capturedFrames.map((f, i) => (
                    <img
                      key={i}
                      src={f.previewUrl}
                      alt={`關鍵畫面 ${i + 1}`}
                      className="h-14 w-12 rounded-lg border border-white/20 object-cover"
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Result stage */}
          {stage === 'result' && result && (
            <div className="space-y-3">
              {isRedFlagResult ? (
                <div className="space-y-2.5 rounded-2xl border-2 border-rose-500 bg-rose-950/80 p-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-rose-200">
                    <ShieldAlert className="h-5 w-5 shrink-0 text-rose-400" />
                    <span>{result.analysis.headlineZh}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {result.analysis.redFlagReasonsZh.map((r, i) => (
                      <span
                        key={i}
                        className="rounded-full border border-rose-400/60 bg-rose-500/25 px-2.5 py-0.5 text-[10.5px] font-semibold text-rose-100"
                      >
                        {r}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-2 rounded-2xl border border-teal-300/40 bg-teal-400/10 p-3">
                  <div className="text-sm font-bold text-white">{result.analysis.headlineZh}</div>
                  {result.analysis.innerVoiceZh && (
                    <p className="text-xs leading-relaxed text-teal-100">
                      「{result.analysis.innerVoiceZh}」
                    </p>
                  )}
                </div>
              )}

              {/* Top Causes */}
              <div className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                <div className="text-[11px] font-bold text-white">
                  {isRedFlagResult ? '優先評估事項' : '最可能原因 Top 3'}
                </div>
                {result.analysis.topCauses.map((cause, i) => (
                  <div key={i} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-100">{cause.labelZh}</span>
                      <span className="font-mono-hud text-[10.5px] text-teal-200">
                        {cause.probabilityPct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full ${
                          isRedFlagResult ? 'bg-rose-400' : 'bg-teal-300'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(4, cause.probabilityPct))}%` }}
                      />
                    </div>
                    <p className="text-[10.5px] text-slate-400">{cause.rationaleZh}</p>
                  </div>
                ))}
              </div>

              {/* Care steps */}
              <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                <div className="text-[11px] font-bold text-white">
                  {isRedFlagResult ? '就醫前安全建議' : '即時安撫／照顧建議'}
                </div>
                <ul className="space-y-1 text-[11px] leading-relaxed text-slate-200">
                  {result.analysis.careStepsZh.map((step, i) => (
                    <li key={i} className="flex gap-1.5">
                      <span className={isRedFlagResult ? 'text-rose-400' : 'text-teal-300'}>•</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Audio & visual observations */}
              {!isRedFlagResult && (
                <div className="grid grid-cols-1 gap-1.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-[10.5px] text-slate-300">
                  <div>
                    <strong className="text-slate-100">聲音觀察：</strong>
                    {result.analysis.audioObservationZh}
                  </div>
                  <div>
                    <strong className="text-slate-100">表情觀察：</strong>
                    {result.analysis.visualObservationZh}
                  </div>
                </div>
              )}

              {/* Disclaimer */}
              <p className="text-[10px] leading-relaxed text-slate-400">
                {result.analysis.disclaimerZh}
                {result.remaining && (
                  <span className="ml-1 font-mono-hud text-slate-500">
                    （剩餘額度：{result.remaining.hour}/時・{result.remaining.day}/日）
                  </span>
                )}
              </p>

              <button
                type="button"
                onClick={() => setStage('setup')}
                className="glass-panel w-full rounded-2xl py-2.5 text-xs font-semibold text-teal-200 active:scale-[0.98] transition"
              >
                返回再分析一次
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
