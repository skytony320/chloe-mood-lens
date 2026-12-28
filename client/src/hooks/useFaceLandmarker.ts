import { useCallback, useEffect, useRef, useState } from 'react';
import { FaceLandmarker, FilesetResolver, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import type {
  AudioState,
  BabyMoodId,
  BrowState,
  EyeState,
  FaceTrackerSnapshot,
  MoodAssessment,
  MoodRibbonSample,
  MoodSensitivityPreset,
  Point2D,
  SecondaryFaceHint,
  TrackedFaceMetrics,
} from '../types/hud';
import {
  getVideoDisplayRect,
  mapNormalizedPoint,
  unmapCanvasPointToVideoNorm,
} from '../lib/coordinateMapper';
import {
  computeWorkCanvasTransform,
  unmapWorkCanvasPoint,
  type RotationDeg,
} from '../lib/workCanvasTransform';
import { BabyMoodAnalyzer, extractFacialSignals } from '../lib/moodAnalyzer';
import { computeBabyFaceScore } from '../lib/babyFaceScorer';

const BASE_PREFIX = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;
const LOCAL_WASM_PATH = `${BASE_PREFIX}wasm`;
const CDN_WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const LOCAL_MODEL_PATH = `${BASE_PREFIX}models/face_landmarker.task`;
const CDN_MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const OUTER_LIP_INDICES = [
  61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185,
];
const INNER_LIP_INDICES = [
  78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191,
];

const WORK_SIZE = 384;
const EMA_ALPHA = 0.35;
const ZOOM_CENTER_EMA = 0.25;
const GRACE_PERIOD_MS = 450;
const CONSECUTIVE_LOCK_FRAMES = 2;
const BETTER_BABY_SWITCH_FRAMES = 3;
const IGNORE_POINT_TTL_MS = 8000;
const LOW_LIGHT_CHECK_INTERVAL_MS = 1500;
const LOW_LIGHT_LUMA_THRESHOLD = 42;
const GPU_SILENT_EMPTY_LIMIT = 20;
const FOCUS_TTL_MS = 12_000;

/**
 * Rejects non-face false positives (e.g. denim jacket folds, car-seat fabric)
 * by verifying upright facial landmark geometry on the normalized work canvas.
 */
function isPlausibleFace(landmarks: NormalizedLandmark[]): boolean {
  if (landmarks.length < 292) return false;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const lm of landmarks) {
    if (lm.x < minX) minX = lm.x;
    if (lm.x > maxX) maxX = lm.x;
    if (lm.y < minY) minY = lm.y;
    if (lm.y > maxY) maxY = lm.y;
  }
  const w = maxX - minX;
  const h = maxY - minY;
  if (w < 0.06 || h < 0.06) return false;
  const aspect = w / h;
  if (aspect < 0.55 || aspect > 1.85) return false;

  const leftEye = landmarks[33];
  const rightEye = landmarks[263];
  const nose = landmarks[1];
  const mouthL = landmarks[61];
  const mouthR = landmarks[291];
  if (!leftEye || !rightEye || !nose || !mouthL || !mouthR) return false;

  const eyeDist = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y);
  if (eyeDist < 0.22 * w || eyeDist > 0.85 * w) return false;

  const eyeMidY = (leftEye.y + rightEye.y) / 2;
  const mouthMidY = (mouthL.y + mouthR.y) / 2;
  if (nose.y <= eyeMidY + 0.03 * h) return false;
  if (nose.y >= mouthMidY + 0.02 * h) return false;

  return true;
}

export type ModelStatus = 'idle' | 'loading' | 'ready' | 'error';
export type DelegateType = 'GPU' | 'CPU';

interface SearchPass {
  deg: RotationDeg;
  zoom: number;
  useFocusCenter: boolean;
}

const DEFAULT_SEARCH_PASSES: SearchPass[] = [
  { deg: 0, zoom: 1, useFocusCenter: false },
  { deg: 90, zoom: 1, useFocusCenter: false },
  { deg: 270, zoom: 1, useFocusCenter: false },
  { deg: 180, zoom: 1, useFocusCenter: false },
  { deg: 0, zoom: 1.75, useFocusCenter: false },
  { deg: 90, zoom: 1.75, useFocusCenter: false },
  { deg: 270, zoom: 1.75, useFocusCenter: false },
];

const FOCUSED_SEARCH_PASSES: SearchPass[] = [
  { deg: 0, zoom: 2.0, useFocusCenter: true },
  { deg: 90, zoom: 2.0, useFocusCenter: true },
  { deg: 270, zoom: 2.0, useFocusCenter: true },
  { deg: 180, zoom: 2.0, useFocusCenter: true },
  { deg: 0, zoom: 1, useFocusCenter: false },
  { deg: 90, zoom: 1, useFocusCenter: false },
  { deg: 270, zoom: 1, useFocusCenter: false },
  { deg: 180, zoom: 1, useFocusCenter: false },
];

interface CandidateFace {
  cx: number;
  cy: number;
  radius: number;
  normCx: number;
  normCy: number;
  landmarks: NormalizedLandmark[];
  eyeBlinkAvg: number;
  mouthOpenPct: number;
  browDownAvg: number;
  lipPoints: Point2D[];
  innerLipPoints: Point2D[];
  babyScore: number;
  isLikelyAdult: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(prev: number, next: number, alpha: number): number {
  return prev + (next - prev) * alpha;
}

function getBlendshapeScore(
  categories: Array<{ categoryName: string; score: number }> | undefined,
  name: string
): number {
  if (!categories) return 0;
  const hit = categories.find((c) => c.categoryName === name);
  return hit ? hit.score : 0;
}

function mapEyeState(avgBlink: number): EyeState {
  if (avgBlink > 0.55) return 'SHUT';
  if (avgBlink < 0.35) return 'OPEN';
  return 'SQUINT';
}

function mapBrowState(avgBrowDown: number): BrowState {
  return avgBrowDown > 0.45 ? 'TENSE' : 'RELAXED';
}

function createWorkCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = WORK_SIZE;
  c.height = WORK_SIZE;
  return c;
}

async function buildFaceLandmarker(
  wasmPath: string,
  modelPath: string,
  delegate: DelegateType
): Promise<FaceLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(wasmPath);
  const instance = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: modelPath,
      delegate,
    },
    runningMode: 'VIDEO',
    numFaces: 4,
    outputFaceBlendshapes: true,
    minFaceDetectionConfidence: 0.3,
    minFacePresenceConfidence: 0.35,
    minTrackingConfidence: 0.3,
  });

  if (delegate === 'GPU') {
    // 1-frame warmup to catch drivers that pass createFromOptions but fail on detectForVideo
    const warmupCanvas = createWorkCanvas();
    const wCtx = warmupCanvas.getContext('2d');
    if (wCtx) {
      wCtx.fillStyle = '#000000';
      wCtx.fillRect(0, 0, WORK_SIZE, WORK_SIZE);
    }
    try {
      instance.detectForVideo(warmupCanvas, 1);
    } catch (warmupErr) {
      try {
        instance.close();
      } catch {
        // ignore
      }
      throw warmupErr;
    }
  }

  return instance;
}

async function createFaceLandmarkerWithFallback(
  preferredDelegate: DelegateType
): Promise<{ instance: FaceLandmarker; actualDelegate: DelegateType; didFallback: boolean }> {
  const sources: Array<{ wasm: string; model: string }> = [
    { wasm: LOCAL_WASM_PATH, model: LOCAL_MODEL_PATH },
    { wasm: CDN_WASM_PATH, model: CDN_MODEL_PATH },
  ];

  const delegatesToTry: DelegateType[] =
    preferredDelegate === 'GPU' ? ['GPU', 'CPU'] : ['CPU'];

  let lastErr: unknown = null;
  for (const src of sources) {
    for (const del of delegatesToTry) {
      try {
        const instance = await buildFaceLandmarker(src.wasm, src.model, del);
        return {
          instance,
          actualDelegate: del,
          didFallback: preferredDelegate === 'GPU' && del === 'CPU',
        };
      } catch (err) {
        lastErr = err;
        console.warn(`[FaceLandmarker] Failed (${del} @ ${src.wasm}):`, err);
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('無法載入臉部偵測模型');
}

export function useFaceLandmarker() {
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const initPromiseRef = useRef<Promise<FaceLandmarker | null> | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const delegateRef = useRef<DelegateType>('GPU');
  const switchingRef = useRef(false);

  const [modelStatus, setModelStatus] = useState<ModelStatus>('idle');
  const [modelError, setModelError] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [delegate, setDelegate] = useState<DelegateType>('GPU');
  const [activeAngle, setActiveAngle] = useState<RotationDeg>(0);
  const [isZoomAssist, setIsZoomAssist] = useState(false);
  const [didAutoFallbackCpu, setDidAutoFallbackCpu] = useState(false);
  const [isLowLight, setIsLowLight] = useState(false);
  const [currentMood, setCurrentMood] = useState<MoodAssessment | null>(null);
  const [moodSensitivity, setMoodSensitivityState] = useState<MoodSensitivityPreset>('baby_soft');
  const [moodRibbon, setMoodRibbon] = useState<MoodRibbonSample[]>([]);
  const [unlockedMoodIds, setUnlockedMoodIds] = useState<BabyMoodId[]>([]);
  const [detectedFaceCount, setDetectedFaceCount] = useState(0);
  const [isCurrentFaceLikelyAdult, setIsCurrentFaceLikelyAdult] = useState(false);
  const [strictBabyOnly, setStrictBabyOnlyState] = useState(false);
  const [didAutoSwitchToBaby, setDidAutoSwitchToBaby] = useState(false);

  const moodAnalyzerRef = useRef<BabyMoodAnalyzer>(new BabyMoodAnalyzer('baby_soft'));
  const latestMoodRef = useRef<MoodAssessment | null>(null);
  const lastMoodEmitAtRef = useRef(0);
  const lastMoodEmitKeyRef = useRef('');
  const moodRibbonRef = useRef<MoodRibbonSample[]>([]);
  const unlockedMoodsRef = useRef<Set<BabyMoodId>>(new Set());
  const lastRibbonSampleAtRef = useRef(0);
  const strictBabyOnlyRef = useRef(false);
  const ignoredPointsRef = useRef<Array<{ x: number; y: number; expiresAt: number }>>([]);
  const betterBabyFramesRef = useRef(0);
  const detectedFaceCountStateRef = useRef(0);
  const isCurrentAdultStateRef = useRef(false);

  const frameCountRef = useRef(0);
  const lastVideoTimestampRef = useRef(0);
  const lastDetectedAtRef = useRef(0);
  const smoothedPrimaryRef = useRef<TrackedFaceMetrics | null>(null);
  const lockedTargetRef = useRef<Point2D | null>(null);
  const userPinnedLockRef = useRef(false);
  const lastSecondaryRef = useRef<SecondaryFaceHint[]>([]);
  const lastFaceCountRef = useRef(0);

  // Silent-empty GPU fallback tracking (persists across clip switches once verified)
  const emptyGpuFramesRef = useRef(0);
  const everFoundOnDelegateRef = useRef(false);
  const gpuVerifiedWorkingRef = useRef(false);
  const autoFallbackAttemptedRef = useRef(false);
  const consecutiveValidFramesRef = useRef(0);

  // Multi-angle & zoom-assist search state
  const searchPassIdxRef = useRef(0);
  const activePassRef = useRef<{
    deg: RotationDeg;
    zoom: number;
    cxNorm: number;
    cyNorm: number;
    isLocked: boolean;
  }>({
    deg: 0,
    zoom: 1,
    cxNorm: 0.5,
    cyNorm: 0.5,
    isLocked: false,
  });
  const activeAngleStateRef = useRef<RotationDeg>(0);
  const isZoomStateRef = useRef(false);

  // Tap-to-focus search center (in normalized [0, 1] video coords)
  const focusCenterNormRef = useRef<Point2D | null>(null);
  const focusSetAtRef = useRef(0);

  // Offscreen canvas for low-light check
  const lumaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastLumaCheckRef = useRef(0);

  const updateAngleZoomState = useCallback((deg: RotationDeg, zoom: number) => {
    const isZoom = zoom > 1.01;
    if (activeAngleStateRef.current !== deg) {
      activeAngleStateRef.current = deg;
      setActiveAngle(deg);
    }
    if (isZoomStateRef.current !== isZoom) {
      isZoomStateRef.current = isZoom;
      setIsZoomAssist(isZoom);
    }
  }, []);

  const closeCurrentLandmarker = useCallback(() => {
    if (landmarkerRef.current) {
      try {
        landmarkerRef.current.close();
      } catch {
        // ignore cleanup error
      }
      landmarkerRef.current = null;
    }
    lastVideoTimestampRef.current = 0;
  }, []);

  const initModel = useCallback(
    async (preferredDelegate: DelegateType = delegateRef.current) => {
      if (landmarkerRef.current && delegateRef.current === preferredDelegate) {
        return landmarkerRef.current;
      }
      if (initPromiseRef.current) return initPromiseRef.current;

      setModelStatus('loading');
      setModelError(null);
      setRuntimeError(null);

      const promise = (async () => {
        try {
          closeCurrentLandmarker();
          const { instance, actualDelegate, didFallback } =
            await createFaceLandmarkerWithFallback(preferredDelegate);
          landmarkerRef.current = instance;
          delegateRef.current = actualDelegate;
          lastVideoTimestampRef.current = 1; // warmup used timestamp 1 if GPU
          emptyGpuFramesRef.current = 0;
          everFoundOnDelegateRef.current = false;
          setDelegate(actualDelegate);
          if (didFallback) {
            autoFallbackAttemptedRef.current = true;
            setDidAutoFallbackCpu(true);
          }
          setModelStatus('ready');
          return instance;
        } catch (err) {
          const msg = err instanceof Error ? err.message : '無法載入臉部偵測模型';
          console.error('[FaceLandmarker] Init error:', err);
          setModelStatus('error');
          setModelError(msg);
          return null;
        } finally {
          initPromiseRef.current = null;
        }
      })();

      initPromiseRef.current = promise;
      return promise;
    },
    [closeCurrentLandmarker]
  );

  const switchDelegate = useCallback(
    async (target: DelegateType, isAuto = false) => {
      if (switchingRef.current) return;
      switchingRef.current = true;
      try {
        closeCurrentLandmarker();
        initPromiseRef.current = null;
        if (isAuto && target === 'CPU') {
          autoFallbackAttemptedRef.current = true;
          setDidAutoFallbackCpu(true);
        }
        emptyGpuFramesRef.current = 0;
        everFoundOnDelegateRef.current = false;
        activePassRef.current.isLocked = false;
        searchPassIdxRef.current = 0;
        await initModel(target);
      } finally {
        switchingRef.current = false;
      }
    },
    [closeCurrentLandmarker, initModel]
  );

  const toggleDelegate = useCallback(async () => {
    const next: DelegateType = delegateRef.current === 'GPU' ? 'CPU' : 'GPU';
    await switchDelegate(next, false);
    return next;
  }, [switchDelegate]);

  const consumeAutoFallbackFlag = useCallback(() => {
    setDidAutoFallbackCpu(false);
  }, []);

  const setMoodSensitivity = useCallback((preset: MoodSensitivityPreset) => {
    moodAnalyzerRef.current.setSensitivity(preset);
    setMoodSensitivityState(preset);
  }, []);

  const setStrictBabyOnly = useCallback((enabled: boolean) => {
    strictBabyOnlyRef.current = enabled;
    setStrictBabyOnlyState(enabled);
    // Reset current auto-lock if switching strict filter on so adult face drops immediately
    if (enabled && isCurrentAdultStateRef.current) {
      smoothedPrimaryRef.current = null;
      lockedTargetRef.current = null;
      userPinnedLockRef.current = false;
      betterBabyFramesRef.current = 0;
    }
  }, []);

  const consumeAutoSwitchFlag = useCallback(() => {
    setDidAutoSwitchToBaby(false);
  }, []);

  const resetMoodTimeline = useCallback(() => {
    moodAnalyzerRef.current.reset();
    latestMoodRef.current = null;
    lastMoodEmitAtRef.current = 0;
    lastMoodEmitKeyRef.current = '';
    moodRibbonRef.current = [];
    unlockedMoodsRef.current.clear();
    lastRibbonSampleAtRef.current = 0;
    setCurrentMood(null);
    setMoodRibbon([]);
    setUnlockedMoodIds([]);
  }, []);

  const resetTracking = useCallback(() => {
    smoothedPrimaryRef.current = null;
    lockedTargetRef.current = null;
    userPinnedLockRef.current = false;
    lastSecondaryRef.current = [];
    lastDetectedAtRef.current = 0;
    lastFaceCountRef.current = 0;
    consecutiveValidFramesRef.current = 0;
    betterBabyFramesRef.current = 0;
    ignoredPointsRef.current = [];
    if (detectedFaceCountStateRef.current !== 0) {
      detectedFaceCountStateRef.current = 0;
      setDetectedFaceCount(0);
    }
    if (isCurrentAdultStateRef.current) {
      isCurrentAdultStateRef.current = false;
      setIsCurrentFaceLikelyAdult(false);
    }
    focusCenterNormRef.current = null;
    focusSetAtRef.current = 0;
    searchPassIdxRef.current = 0;
    activePassRef.current = {
      deg: 0,
      zoom: 1,
      cxNorm: 0.5,
      cyNorm: 0.5,
      isLocked: false,
    };
    emptyGpuFramesRef.current = 0;
    // Keep everFoundOnDelegateRef=true if GPU already proved working this session
    if (!(delegateRef.current === 'GPU' && gpuVerifiedWorkingRef.current)) {
      everFoundOnDelegateRef.current = false;
    }
    moodAnalyzerRef.current.reset();
    latestMoodRef.current = null;
    lastMoodEmitAtRef.current = 0;
    lastMoodEmitKeyRef.current = '';
    moodRibbonRef.current = [];
    unlockedMoodsRef.current.clear();
    lastRibbonSampleAtRef.current = 0;
    setCurrentMood(null);
    setMoodRibbon([]);
    setUnlockedMoodIds([]);
    setRuntimeError(null);
    updateAngleZoomState(0, 1);
  }, [updateAngleZoomState]);

  const lockFaceAtPoint = useCallback((canvasX: number, canvasY: number): boolean => {
    const candidates: Array<{ cx: number; cy: number; radius: number }> = [];
    if (smoothedPrimaryRef.current) {
      candidates.push({
        cx: smoothedPrimaryRef.current.cx,
        cy: smoothedPrimaryRef.current.cy,
        radius: smoothedPrimaryRef.current.radius,
      });
    }
    for (const sec of lastSecondaryRef.current) {
      candidates.push(sec);
    }

    if (candidates.length === 0) return false;

    let best: { cx: number; cy: number; radius: number } | null = null;
    let bestDist = Infinity;
    for (const c of candidates) {
      const dist = Math.hypot(c.cx - canvasX, c.cy - canvasY);
      if (dist <= c.radius * 1.45 && dist < bestDist) {
        best = c;
        bestDist = dist;
      }
    }

    if (best) {
      lockedTargetRef.current = { x: best.cx, y: best.cy };
      userPinnedLockRef.current = true;
      betterBabyFramesRef.current = 0;
      smoothedPrimaryRef.current = null;
      resetMoodTimeline();
      return true;
    }
    return false;
  }, [resetMoodTimeline]);

  const switchToNextFace = useCallback((): boolean => {
    if (lastSecondaryRef.current.length === 0) return false;
    // Prefer switching to the highest babyScore secondary candidate first
    const sorted = [...lastSecondaryRef.current].sort(
      (a, b) => (b.babyScore ?? 0) - (a.babyScore ?? 0)
    );
    const target = sorted[0];
    lockedTargetRef.current = { x: target.cx, y: target.cy };
    userPinnedLockRef.current = true;
    betterBabyFramesRef.current = 0;
    // Clear any ignore rule near the manually chosen face
    ignoredPointsRef.current = ignoredPointsRef.current.filter(
      (p) => Math.hypot(p.x - target.cx, p.y - target.cy) > target.radius * 1.5
    );
    smoothedPrimaryRef.current = null;
    resetMoodTimeline();
    return true;
  }, [resetMoodTimeline]);

  const ignoreCurrentFace = useCallback(() => {
    const curr = smoothedPrimaryRef.current;
    if (!curr) return;
    ignoredPointsRef.current.push({
      x: curr.cx,
      y: curr.cy,
      expiresAt: performance.now() + IGNORE_POINT_TTL_MS,
    });
    smoothedPrimaryRef.current = null;
    lockedTargetRef.current = null;
    userPinnedLockRef.current = false;
    betterBabyFramesRef.current = 0;
    lastDetectedAtRef.current = 0;
    if (isCurrentAdultStateRef.current) {
      isCurrentAdultStateRef.current = false;
      setIsCurrentFaceLikelyAdult(false);
    }
    resetMoodTimeline();
  }, [resetMoodTimeline]);

  const focusSearchAtPoint = useCallback(
    (
      canvasX: number,
      canvasY: number,
      videoW: number,
      videoH: number,
      canvasW: number,
      canvasH: number,
      fit: 'cover' | 'contain',
      mirrorX: boolean
    ) => {
      const rect = getVideoDisplayRect(videoW, videoH, canvasW, canvasH, fit);
      const norm = unmapCanvasPointToVideoNorm(canvasX, canvasY, rect, mirrorX);
      focusCenterNormRef.current = norm;
      focusSetAtRef.current = performance.now();
      searchPassIdxRef.current = 0;
      activePassRef.current.isLocked = false;
      smoothedPrimaryRef.current = null;
      lockedTargetRef.current = null;
      userPinnedLockRef.current = false;
      lastDetectedAtRef.current = 0;
      emptyGpuFramesRef.current = 0;
    },
    []
  );

  const checkLowLight = useCallback((videoEl: HTMLVideoElement, nowMs: number) => {
    if (nowMs - lastLumaCheckRef.current < LOW_LIGHT_CHECK_INTERVAL_MS) return;
    lastLumaCheckRef.current = nowMs;

    if (videoEl.readyState < 2 || videoEl.videoWidth === 0) return;
    if (!lumaCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = 32;
      c.height = 32;
      lumaCanvasRef.current = c;
    }
    const ctx = lumaCanvasRef.current.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.drawImage(videoEl, 0, 0, 32, 32);
    const data = ctx.getImageData(0, 0, 32, 32).data;
    let sum = 0;
    const pixels = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    const avgLuma = sum / pixels;
    setIsLowLight(avgLuma < LOW_LIGHT_LUMA_THRESHOLD);
  }, []);

  const processFrame = useCallback(
    (
      videoEl: HTMLVideoElement,
      canvasW: number,
      canvasH: number,
      fit: 'cover' | 'contain',
      mirrorX: boolean,
      nowMs: number,
      audioState: AudioState = 'SILENT',
      clipTimeSec: number | null = null
    ): FaceTrackerSnapshot => {
      const landmarker = landmarkerRef.current;
      checkLowLight(videoEl, nowMs);

      // Expire tap-to-focus target after TTL
      if (focusCenterNormRef.current && nowMs - focusSetAtRef.current > FOCUS_TTL_MS) {
        focusCenterNormRef.current = null;
      }

      const displayRect =
        videoEl.videoWidth > 0 && videoEl.videoHeight > 0
          ? getVideoDisplayRect(videoEl.videoWidth, videoEl.videoHeight, canvasW, canvasH, fit)
          : null;

      const focusPointCanvas: Point2D | null =
        focusCenterNormRef.current && displayRect
          ? mapNormalizedPoint(
              focusCenterNormRef.current.x,
              focusCenterNormRef.current.y,
              displayRect,
              mirrorX
            )
          : null;

      frameCountRef.current += 1;
      const shouldRunInference =
        Boolean(landmarker) &&
        !switchingRef.current &&
        videoEl.readyState >= 2 &&
        videoEl.videoWidth > 0 &&
        videoEl.videoHeight > 0 &&
        (frameCountRef.current % 2 === 0 || smoothedPrimaryRef.current === null);

      if (shouldRunInference && landmarker && displayRect) {
        // Strictly monotonic integer timestamp for MediaPipe VIDEO mode
        const ts = Math.max(lastVideoTimestampRef.current + 1, Math.round(nowMs));
        lastVideoTimestampRef.current = ts;

        const vw = videoEl.videoWidth;
        const vh = videoEl.videoHeight;

        // Choose current rotation + zoom pass
        let passDeg: RotationDeg = activePassRef.current.deg;
        let passZoom = activePassRef.current.zoom;
        let passCx = activePassRef.current.cxNorm;
        let passCy = activePassRef.current.cyNorm;

        if (!activePassRef.current.isLocked) {
          const passes = focusCenterNormRef.current ? FOCUSED_SEARCH_PASSES : DEFAULT_SEARCH_PASSES;
          const pass = passes[searchPassIdxRef.current % passes.length];
          searchPassIdxRef.current = (searchPassIdxRef.current + 1) % passes.length;
          passDeg = pass.deg;
          passZoom = pass.zoom;
          if (pass.useFocusCenter && focusCenterNormRef.current) {
            passCx = focusCenterNormRef.current.x;
            passCy = focusCenterNormRef.current.y;
          } else {
            passCx = 0.5;
            passCy = 0.5;
          }
          activePassRef.current = {
            deg: passDeg,
            zoom: passZoom,
            cxNorm: passCx,
            cyNorm: passCy,
            isLocked: false,
          };
        }

        // Draw frame into fixed 384x384 2D work canvas (never pass raw <video> to MediaPipe)
        if (!workCanvasRef.current) {
          workCanvasRef.current = createWorkCanvas();
        }
        const workCanvas = workCanvasRef.current;
        const wCtx = workCanvas.getContext('2d');

        if (wCtx) {
          const transform = computeWorkCanvasTransform(
            vw,
            vh,
            WORK_SIZE,
            passDeg,
            passZoom,
            passCx,
            passCy
          );

          wCtx.save();
          wCtx.fillStyle = '#000000';
          wCtx.fillRect(0, 0, WORK_SIZE, WORK_SIZE);
          wCtx.translate(WORK_SIZE / 2, WORK_SIZE / 2);
          if (passDeg !== 0) {
            wCtx.rotate((passDeg * Math.PI) / 180);
          }
          wCtx.drawImage(
            videoEl,
            transform.srcX,
            transform.srcY,
            transform.srcW,
            transform.srcH,
            -transform.rw / 2,
            -transform.rh / 2,
            transform.rw,
            transform.rh
          );
          wCtx.restore();

          try {
            const result = landmarker.detectForVideo(workCanvas, ts);
            const rawFaces = result.faceLandmarks ?? [];
            const validPairs: Array<{
              landmarks: NormalizedLandmark[];
              categories: Array<{ categoryName: string; score: number }> | undefined;
            }> = [];
            rawFaces.forEach((lm, idx) => {
              if (isPlausibleFace(lm)) {
                validPairs.push({
                  landmarks: lm,
                  categories: result.faceBlendshapes?.[idx]?.categories,
                });
              }
            });
            lastFaceCountRef.current = validPairs.length;

            if (validPairs.length > 0) {
              consecutiveValidFramesRef.current += 1;
              everFoundOnDelegateRef.current = true;
              if (delegateRef.current === 'GPU') {
                gpuVerifiedWorkingRef.current = true;
              }
              emptyGpuFramesRef.current = 0;
              if (runtimeError) setRuntimeError(null);

              // Require 2 consecutive plausible frames when transitioning from SEARCHING -> LOCKED
              if (!smoothedPrimaryRef.current && consecutiveValidFramesRef.current < CONSECUTIVE_LOCK_FRAMES) {
                activePassRef.current.isLocked = true;
                activePassRef.current.deg = passDeg;
                activePassRef.current.zoom = passZoom;
              } else {
                const candidates: CandidateFace[] = validPairs.map(({ landmarks, categories }) => {
                  let minX = Infinity;
                  let maxX = -Infinity;
                  let minY = Infinity;
                  let maxY = -Infinity;
                  let minNx = Infinity;
                  let maxNx = -Infinity;
                  let minNy = Infinity;
                  let maxNy = -Infinity;

                  for (const lm of landmarks) {
                    const vidNorm = unmapWorkCanvasPoint(lm.x, lm.y, transform, vw, vh);
                    if (vidNorm.x < minNx) minNx = vidNorm.x;
                    if (vidNorm.x > maxNx) maxNx = vidNorm.x;
                    if (vidNorm.y < minNy) minNy = vidNorm.y;
                    if (vidNorm.y > maxNy) maxNy = vidNorm.y;

                    const pt = mapNormalizedPoint(vidNorm.x, vidNorm.y, displayRect, mirrorX);
                    if (pt.x < minX) minX = pt.x;
                    if (pt.x > maxX) maxX = pt.x;
                    if (pt.y < minY) minY = pt.y;
                    if (pt.y > maxY) maxY = pt.y;
                  }

                  const cx = (minX + maxX) / 2;
                  const cy = (minY + maxY) / 2;
                  const radius = Math.max(36, Math.max(maxX - minX, maxY - minY) * 0.6);

                  const blinkL = getBlendshapeScore(categories, 'eyeBlinkLeft');
                  const blinkR = getBlendshapeScore(categories, 'eyeBlinkRight');
                  const eyeBlinkAvg = (blinkL + blinkR) / 2;
                  const jawOpen = getBlendshapeScore(categories, 'jawOpen');
                  const mouthOpenPct = Math.round(clamp(jawOpen, 0, 1) * 100);
                  const browL = getBlendshapeScore(categories, 'browDownLeft');
                  const browR = getBlendshapeScore(categories, 'browDownRight');
                  const browDownAvg = (browL + browR) / 2;

                  const lipPoints = OUTER_LIP_INDICES.map((i) => {
                    const lm = landmarks[i];
                    const vidNorm = unmapWorkCanvasPoint(lm.x, lm.y, transform, vw, vh);
                    return mapNormalizedPoint(vidNorm.x, vidNorm.y, displayRect, mirrorX);
                  });
                  const innerLipPoints = INNER_LIP_INDICES.map((i) => {
                    const lm = landmarks[i];
                    const vidNorm = unmapWorkCanvasPoint(lm.x, lm.y, transform, vw, vh);
                    return mapNormalizedPoint(vidNorm.x, vidNorm.y, displayRect, mirrorX);
                  });

                  const normCx = (minNx + maxNx) / 2;
                  const normCy = (minNy + maxNy) / 2;
                  const babyEval = computeBabyFaceScore(landmarks, normCy);

                  return {
                    cx,
                    cy,
                    radius,
                    normCx,
                    normCy,
                    landmarks,
                    eyeBlinkAvg,
                    mouthOpenPct,
                    browDownAvg,
                    lipPoints,
                    innerLipPoints,
                    babyScore: babyEval.score,
                    isLikelyAdult: babyEval.isLikelyAdult,
                  };
                });

                // Prune expired ignored points
                ignoredPointsRef.current = ignoredPointsRef.current.filter((p) => p.expiresAt > nowMs);
                const ignoreRadius = Math.max(canvasW, canvasH) * 0.14;

                let eligibleCandidates = candidates.filter((c) => {
                  // Never filter out a face the user explicitly pinned
                  if (
                    userPinnedLockRef.current &&
                    lockedTargetRef.current &&
                    Math.hypot(c.cx - lockedTargetRef.current.x, c.cy - lockedTargetRef.current.y) <=
                      ignoreRadius
                  ) {
                    return true;
                  }
                  if (
                    ignoredPointsRef.current.some(
                      (p) => Math.hypot(c.cx - p.x, c.cy - p.y) <= ignoreRadius
                    )
                  ) {
                    return false;
                  }
                  if (strictBabyOnlyRef.current && c.isLikelyAdult) {
                    return false;
                  }
                  return true;
                });

                if (eligibleCandidates.length !== candidates.length) {
                  lastFaceCountRef.current = eligibleCandidates.length;
                }

                if (eligibleCandidates.length === 0) {
                  // All faces currently filtered (e.g. only adult in frame with strictBabyOnly=true)
                  consecutiveValidFramesRef.current = 0;
                  betterBabyFramesRef.current = 0;
                  lastSecondaryRef.current = [];
                  activePassRef.current.isLocked = false;
                  if (detectedFaceCountStateRef.current !== 0) {
                    detectedFaceCountStateRef.current = 0;
                    setDetectedFaceCount(0);
                  }
                } else {
                  if (detectedFaceCountStateRef.current !== eligibleCandidates.length) {
                    detectedFaceCountStateRef.current = eligibleCandidates.length;
                    setDetectedFaceCount(eligibleCandidates.length);
                  }

                  // Find highest baby-likeness candidate
                  let bestBabyIdx = 0;
                  for (let i = 1; i < eligibleCandidates.length; i += 1) {
                    if (eligibleCandidates[i].babyScore > eligibleCandidates[bestBabyIdx].babyScore) {
                      bestBabyIdx = i;
                    }
                  }

                  let chosenIdx = bestBabyIdx;
                  let switchedToBabyThisFrame = false;

                  if (lockedTargetRef.current && eligibleCandidates.length > 0) {
                    let nearestIdx = 0;
                    let bestDist = Infinity;
                    eligibleCandidates.forEach((c, i) => {
                      const dist = Math.hypot(
                        c.cx - lockedTargetRef.current!.x,
                        c.cy - lockedTargetRef.current!.y
                      );
                      if (dist < bestDist) {
                        bestDist = dist;
                        nearestIdx = i;
                      }
                    });

                    if (userPinnedLockRef.current) {
                      if (
                        bestDist > Math.max(canvasW, canvasH) * 0.45 &&
                        eligibleCandidates.length === 1
                      ) {
                        userPinnedLockRef.current = false;
                        chosenIdx = bestBabyIdx;
                      } else {
                        chosenIdx = nearestIdx;
                      }
                      betterBabyFramesRef.current = 0;
                    } else {
                      // Auto-switch from parent -> Chloe when a much more baby-like face is present for 3 consecutive frames
                      const currCandidate = eligibleCandidates[nearestIdx];
                      const babyCandidate = eligibleCandidates[bestBabyIdx];
                      if (
                        bestBabyIdx !== nearestIdx &&
                        babyCandidate.babyScore >= currCandidate.babyScore + 0.14 &&
                        babyCandidate.babyScore >= 0.5
                      ) {
                        betterBabyFramesRef.current += 1;
                        if (betterBabyFramesRef.current >= BETTER_BABY_SWITCH_FRAMES) {
                          chosenIdx = bestBabyIdx;
                          betterBabyFramesRef.current = 0;
                          switchedToBabyThisFrame = true;
                          setDidAutoSwitchToBaby(true);
                        } else {
                          chosenIdx = nearestIdx;
                        }
                      } else {
                        betterBabyFramesRef.current = 0;
                        chosenIdx = nearestIdx;
                      }
                    }
                  }

                  if (switchedToBabyThisFrame) {
                    smoothedPrimaryRef.current = null;
                    moodAnalyzerRef.current.reset();
                    latestMoodRef.current = null;
                    lastMoodEmitKeyRef.current = '';
                  }

                  const chosen = eligibleCandidates[chosenIdx];
                  lockedTargetRef.current = { x: chosen.cx, y: chosen.cy };
                  lastSecondaryRef.current = eligibleCandidates
                    .filter((_, i) => i !== chosenIdx)
                    .map((c) => ({
                      cx: c.cx,
                      cy: c.cy,
                      radius: c.radius,
                      babyScore: c.babyScore,
                      isLikelyAdult: c.isLikelyAdult,
                    }));

                  if (isCurrentAdultStateRef.current !== chosen.isLikelyAdult) {
                    isCurrentAdultStateRef.current = chosen.isLikelyAdult;
                    setIsCurrentFaceLikelyAdult(chosen.isLikelyAdult);
                  }

                  // Continuous silent/multimodal mood analysis from 52 MediaPipe blendshapes
                  const chosenIdxInValid = validPairs.findIndex((vp) => vp.landmarks === chosen.landmarks);
                  const chosenCategories =
                    chosenIdxInValid >= 0 ? validPairs[chosenIdxInValid].categories : undefined;
                  const facialSignals = extractFacialSignals(
                    chosenCategories,
                    chosen.normCx,
                    chosen.normCy,
                    chosen.landmarks
                  );
                  const mood = moodAnalyzerRef.current.update(facialSignals, audioState, nowMs);
                  latestMoodRef.current = mood;
                  if (!unlockedMoodsRef.current.has(mood.id)) {
                    unlockedMoodsRef.current.add(mood.id);
                    setUnlockedMoodIds(Array.from(unlockedMoodsRef.current));
                  }
                  const moodKey = `${mood.id}|${mood.changeTag ?? ''}|${mood.innerVoiceZh}|${mood.cueZh}|${mood.autoCaptureReason ?? ''}`;
                  if (
                    moodKey !== lastMoodEmitKeyRef.current &&
                    (nowMs - lastMoodEmitAtRef.current >= 180 ||
                      !lastMoodEmitKeyRef.current.startsWith(`${mood.id}|`) ||
                      Boolean(mood.autoCaptureReason))
                  ) {
                    lastMoodEmitKeyRef.current = moodKey;
                    lastMoodEmitAtRef.current = nowMs;
                    setCurrentMood(mood);
                  }

                  // Record 15-second rolling Mood Ribbon every 250ms (max 60 samples)
                  if (nowMs - lastRibbonSampleAtRef.current >= 250) {
                    lastRibbonSampleAtRef.current = nowMs;
                    const sample: MoodRibbonSample = {
                      ts: nowMs,
                      id: mood.id,
                      accent: mood.accent,
                      labelZh: mood.labelZh,
                      emoji: mood.emoji,
                      confidence: mood.confidence,
                      clipTimeSec,
                    };
                    const next = [...moodRibbonRef.current, sample];
                    const cutoff = nowMs - 15_000;
                    const pruned = next.filter((item) => item.ts >= cutoff).slice(-60);
                    moodRibbonRef.current = pruned;
                    setMoodRibbon(pruned);
                  }

                  // Lock onto winning angle/zoom and gently follow baby if zoomed in
                  activePassRef.current.isLocked = true;
                  activePassRef.current.deg = passDeg;
                  activePassRef.current.zoom = passZoom;
                  if (passZoom > 1.01) {
                    activePassRef.current.cxNorm = lerp(passCx, chosen.normCx, ZOOM_CENTER_EMA);
                    activePassRef.current.cyNorm = lerp(passCy, chosen.normCy, ZOOM_CENTER_EMA);
                  }
                  updateAngleZoomState(passDeg, passZoom);

                  const prev = smoothedPrimaryRef.current;
                  if (!prev) {
                    smoothedPrimaryRef.current = {
                      cx: chosen.cx,
                      cy: chosen.cy,
                      radius: chosen.radius,
                      eyeBlinkAvg: chosen.eyeBlinkAvg,
                      eyeState: mapEyeState(chosen.eyeBlinkAvg),
                      mouthOpenPct: chosen.mouthOpenPct,
                      browDownAvg: chosen.browDownAvg,
                      browState: mapBrowState(chosen.browDownAvg),
                      lipPoints: chosen.lipPoints,
                      innerLipPoints: chosen.innerLipPoints,
                      faceId: chosenIdx,
                      isLocked: true,
                      timestamp: nowMs,
                      babyScore: chosen.babyScore,
                      isLikelyAdult: chosen.isLikelyAdult,
                    };
                  } else {
                    const eyeBlinkAvg = lerp(prev.eyeBlinkAvg, chosen.eyeBlinkAvg, EMA_ALPHA);
                    const browDownAvg = lerp(prev.browDownAvg, chosen.browDownAvg, EMA_ALPHA);
                    const mouthOpenPct = Math.round(lerp(prev.mouthOpenPct, chosen.mouthOpenPct, EMA_ALPHA));

                    const smoothPts = (prevPts: Point2D[], nextPts: Point2D[]) =>
                      prevPts.length === nextPts.length
                        ? nextPts.map((pt, i) => ({
                            x: lerp(prevPts[i].x, pt.x, EMA_ALPHA),
                            y: lerp(prevPts[i].y, pt.y, EMA_ALPHA),
                          }))
                        : nextPts;

                    smoothedPrimaryRef.current = {
                      cx: lerp(prev.cx, chosen.cx, EMA_ALPHA),
                      cy: lerp(prev.cy, chosen.cy, EMA_ALPHA),
                      radius: lerp(prev.radius, chosen.radius, EMA_ALPHA),
                      eyeBlinkAvg,
                      eyeState: mapEyeState(eyeBlinkAvg),
                      mouthOpenPct,
                      browDownAvg,
                      browState: mapBrowState(browDownAvg),
                      lipPoints: smoothPts(prev.lipPoints, chosen.lipPoints),
                      innerLipPoints: smoothPts(prev.innerLipPoints, chosen.innerLipPoints),
                      faceId: chosenIdx,
                      isLocked: true,
                      timestamp: nowMs,
                      babyScore: chosen.babyScore,
                      isLikelyAdult: chosen.isLikelyAdult,
                    };
                  }
                  lastDetectedAtRef.current = nowMs;
                }
              }
            } else {
              consecutiveValidFramesRef.current = 0;
              activePassRef.current.isLocked = false;
              lastSecondaryRef.current = [];
              // Silent-empty GPU guard: only if GPU has NEVER verified working in this session
              if (
                delegateRef.current === 'GPU' &&
                !everFoundOnDelegateRef.current &&
                !gpuVerifiedWorkingRef.current &&
                !autoFallbackAttemptedRef.current
              ) {
                emptyGpuFramesRef.current += 1;
                if (emptyGpuFramesRef.current >= GPU_SILENT_EMPTY_LIMIT) {
                  console.warn(
                    `[FaceLandmarker] GPU returned 0 faces for ${GPU_SILENT_EMPTY_LIMIT} frames; auto-falling back to CPU.`
                  );
                  void switchDelegate('CPU', true);
                }
              }
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'detectForVideo 錯誤';
            console.warn('[FaceLandmarker] detectForVideo error:', err);
            if (delegateRef.current === 'GPU' && !switchingRef.current) {
              console.warn('[FaceLandmarker] Switching from GPU to CPU after runtime error.');
              void switchDelegate('CPU', true);
            } else {
              setRuntimeError(msg);
            }
          }
        }
      }

      const ageMs = nowMs - lastDetectedAtRef.current;
      if (smoothedPrimaryRef.current && ageMs <= GRACE_PERIOD_MS) {
        const isGraceHold = ageMs > 180;
        return {
          lockState: 'LOCKED',
          primary: smoothedPrimaryRef.current,
          secondary: isGraceHold ? [] : lastSecondaryRef.current,
          isGraceHold,
          faceCount: lastFaceCountRef.current,
          searchFocusPoint: null,
          scanAngle: activePassRef.current.deg,
          isZoomScan: activePassRef.current.zoom > 1.01,
          mood: latestMoodRef.current,
        };
      }

      if (ageMs > GRACE_PERIOD_MS) {
        smoothedPrimaryRef.current = null;
        lastSecondaryRef.current = [];
        lastFaceCountRef.current = 0;
        activePassRef.current.isLocked = false;
        betterBabyFramesRef.current = 0;
        if (detectedFaceCountStateRef.current !== 0) {
          detectedFaceCountStateRef.current = 0;
          setDetectedFaceCount(0);
        }
        if (isCurrentAdultStateRef.current) {
          isCurrentAdultStateRef.current = false;
          setIsCurrentFaceLikelyAdult(false);
        }
        if (latestMoodRef.current !== null) {
          moodAnalyzerRef.current.reset();
          latestMoodRef.current = null;
          lastMoodEmitKeyRef.current = '';
          setCurrentMood(null);
        }
        if (!userPinnedLockRef.current) {
          lockedTargetRef.current = null;
        }
      }

      updateAngleZoomState(activePassRef.current.deg, activePassRef.current.zoom);

      return {
        lockState: 'SEARCHING',
        primary: null,
        secondary: [],
        isGraceHold: false,
        faceCount: 0,
        searchFocusPoint: focusPointCanvas,
        scanAngle: activePassRef.current.deg,
        isZoomScan: activePassRef.current.zoom > 1.01,
        mood: null,
      };
    },
    [checkLowLight, runtimeError, switchDelegate, updateAngleZoomState]
  );

  // StrictMode-safe unmount cleanup
  useEffect(() => {
    return () => {
      closeCurrentLandmarker();
      initPromiseRef.current = null;
    };
  }, [closeCurrentLandmarker]);

  return {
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
  };
}
