import type {
  AudioState,
  AutoCaptureReason,
  BabyMoodId,
  FacialExpressionSignals,
  MoodAssessment,
  MoodSensitivityPreset,
} from '../types/hud';
import {
  ALL_MOOD_IDS,
  MOOD_CATALOG,
  MOOD_FAMILIES,
  SMILE_CAPTURE_MOODS,
  type MoodCatalogEntry,
} from './moodCatalog';

interface BlendshapeCategory {
  categoryName: string;
  score: number;
}

interface LandmarkLike {
  x: number;
  y: number;
}

interface HistoryEntry {
  ts: number;
  signals: FacialExpressionSignals;
}

const HISTORY_WINDOW_MS = 3200;
const SCORE_EMA_ALPHA = 0.24;
const SWITCH_MARGIN_CROSS_FAMILY = 0.08;
const SWITCH_MARGIN_SAME_FAMILY = 0.055;
const SWITCH_MIN_HOLD_CROSS_MS = 700;
const SWITCH_MIN_HOLD_SAME_MS = 550;
const LINE_ROTATE_INTERVAL_SEC = 3.5;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function createInitialScores(): Record<BabyMoodId, number> {
  const scores = {} as Record<BabyMoodId, number>;
  for (const id of ALL_MOOD_IDS) {
    scores[id] = id === 'calm_zen' ? 0.5 : 0.02;
  }
  return scores;
}

function createZeroScores(): Record<BabyMoodId, number> {
  const scores = {} as Record<BabyMoodId, number>;
  for (const id of ALL_MOOD_IDS) {
    scores[id] = 0;
  }
  return scores;
}

export function extractFacialSignals(
  categories: BlendshapeCategory[] | undefined,
  normCx: number,
  normCy: number,
  landmarks?: LandmarkLike[]
): FacialExpressionSignals {
  const map = new Map<string, number>();
  if (categories) {
    for (let i = 0; i < categories.length; i += 1) {
      map.set(categories[i].categoryName, categories[i].score);
    }
  }
  const g = (name: string): number => map.get(name) ?? 0;

  // Smile & cheeks
  const smileLeft = clamp01(g('mouthSmileLeft'));
  const smileRight = clamp01(g('mouthSmileRight'));
  const smileAsym = Math.abs(smileLeft - smileRight);
  const cheekSquint = clamp01((g('cheekSquintLeft') + g('cheekSquintRight')) / 2);
  const cheekPuff = clamp01(g('cheekPuff'));
  const smile = clamp01(((smileLeft + smileRight) / 2) * 0.78 + cheekSquint * 0.45);

  // Eyes
  const eyeBlinkLeft = clamp01(g('eyeBlinkLeft'));
  const eyeBlinkRight = clamp01(g('eyeBlinkRight'));
  const eyeBlink = clamp01((eyeBlinkLeft + eyeBlinkRight) / 2);
  const blinkAsym = Math.abs(eyeBlinkLeft - eyeBlinkRight);
  const eyeWide = clamp01((g('eyeWideLeft') + g('eyeWideRight')) / 2);
  const eyeSquint = clamp01((g('eyeSquintLeft') + g('eyeSquintRight')) / 2);

  // Brows
  const browDown = clamp01((g('browDownLeft') + g('browDownRight')) / 2);
  const browInnerUp = clamp01(g('browInnerUp'));
  const browOuterUpLeft = clamp01(g('browOuterUpLeft'));
  const browOuterUpRight = clamp01(g('browOuterUpRight'));
  const browOuterUp = clamp01((browOuterUpLeft + browOuterUpRight) / 2);
  const browUp = clamp01(browInnerUp * 0.55 + browOuterUp * 0.55);
  const browAsym = Math.abs(browOuterUpLeft - browOuterUpRight);

  // Jaw
  const jawOpen = clamp01(g('jawOpen'));
  const jawForward = clamp01(g('jawForward'));
  const jawShift = Math.abs(g('jawLeft') - g('jawRight'));

  // Mouth
  const mouthFrown = clamp01((g('mouthFrownLeft') + g('mouthFrownRight')) / 2);
  const mouthPuckerRaw = g('mouthPucker');
  const mouthFunnel = clamp01(g('mouthFunnel'));
  const mouthPucker = clamp01(
    Math.max(mouthPuckerRaw, mouthFunnel) * 0.8 + ((mouthPuckerRaw + mouthFunnel) / 2) * 0.25
  );
  const mouthPress = clamp01((g('mouthPressLeft') + g('mouthPressRight')) / 2);
  const mouthRoll = clamp01((g('mouthRollLower') + g('mouthRollUpper')) / 2);
  const mouthStretch = clamp01((g('mouthStretchLeft') + g('mouthStretchRight')) / 2);
  const mouthUpperUp = clamp01((g('mouthUpperUpLeft') + g('mouthUpperUpRight')) / 2);
  const mouthDimple = clamp01((g('mouthDimpleLeft') + g('mouthDimpleRight')) / 2);
  const mouthShift = Math.abs(g('mouthLeft') - g('mouthRight'));
  const noseSneer = clamp01((g('noseSneerLeft') + g('noseSneerRight')) / 2);

  // Gaze
  const lookOutL = g('eyeLookOutLeft');
  const lookInL = g('eyeLookInLeft');
  const lookOutR = g('eyeLookOutRight');
  const lookInR = g('eyeLookInRight');
  const gazeX = clamp((lookOutR - lookInR + (lookInL - lookOutL)) / 2, -1, 1);

  const lookUp = (g('eyeLookUpLeft') + g('eyeLookUpRight')) / 2;
  const lookDown = (g('eyeLookDownLeft') + g('eyeLookDownRight')) / 2;
  const gazeY = clamp(lookDown - lookUp, -1, 1);

  // Head tilt from eye corner landmarks (33 -> 263)
  let headTiltDeg = 0;
  const leftEye = landmarks?.[33];
  const rightEye = landmarks?.[263];
  if (leftEye && rightEye) {
    const dx = rightEye.x - leftEye.x;
    const dy = rightEye.y - leftEye.y;
    if (Math.abs(dx) > 1e-4) {
      headTiltDeg = clamp((Math.atan2(dy, dx) * 180) / Math.PI, -45, 45);
    }
  }

  return {
    smile,
    smileLeft,
    smileRight,
    smileAsym,
    cheekSquint,
    cheekPuff,
    eyeBlink,
    eyeBlinkLeft,
    eyeBlinkRight,
    blinkAsym,
    eyeWide,
    eyeSquint,
    browDown,
    browUp,
    browInnerUp,
    browOuterUp,
    browAsym,
    jawOpen,
    jawForward,
    jawShift,
    mouthFrown,
    mouthPucker,
    mouthFunnel,
    mouthPress,
    mouthRoll,
    mouthStretch,
    mouthUpperUp,
    mouthDimple,
    mouthShift,
    noseSneer,
    gazeX,
    gazeY,
    headX: clamp01(normCx),
    headY: clamp01(normCy),
    headTiltDeg,
  };
}

function avg(arr: number[]): number {
  if (arr.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < arr.length; i += 1) sum += arr[i];
  return sum / arr.length;
}

function stdDev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const mean = avg(arr);
  let sumSq = 0;
  for (let i = 0; i < arr.length; i += 1) {
    const d = arr[i] - mean;
    sumSq += d * d;
  }
  return Math.sqrt(sumSq / arr.length);
}

export class BabyMoodAnalyzer {
  private history: HistoryEntry[] = [];
  private smoothedScores: Record<BabyMoodId, number> = createInitialScores();
  private activeMood: BabyMoodId = 'calm_zen';
  private activeMoodSinceMs = 0;
  private eyesClosedSinceMs: number | null = null;
  private yawnSinceMs: number | null = null;
  private stillSinceMs: number | null = null;
  private hasInitializedScores = false;
  private sensitivity: MoodSensitivityPreset;

  constructor(sensitivity: MoodSensitivityPreset = 'baby_soft') {
    this.sensitivity = sensitivity;
  }

  setSensitivity(preset: MoodSensitivityPreset): void {
    this.sensitivity = preset;
  }

  getSensitivity(): MoodSensitivityPreset {
    return this.sensitivity;
  }

  reset(): void {
    this.history = [];
    this.smoothedScores = createInitialScores();
    this.activeMood = 'calm_zen';
    this.activeMoodSinceMs = 0;
    this.eyesClosedSinceMs = null;
    this.yawnSinceMs = null;
    this.stillSinceMs = null;
    this.hasInitializedScores = false;
  }

  update(
    signals: FacialExpressionSignals,
    audioState: AudioState,
    nowMs: number
  ): MoodAssessment {
    this.history.push({ ts: nowMs, signals });
    const cutoff = nowMs - HISTORY_WINDOW_MS;
    while (this.history.length > 0 && this.history[0].ts < cutoff) {
      this.history.shift();
    }

    const isBabySoft = this.sensitivity === 'baby_soft';
    const effSmile = clamp01(isBabySoft ? signals.smile * 1.28 : signals.smile);
    const effBrowDown = clamp01(isBabySoft ? signals.browDown * 1.16 : signals.browDown);
    const smileGate = isBabySoft ? 0.14 : 0.2;
    const fussyGate = isBabySoft ? 0.24 : 0.3;

    // Sustained eye closure (ignore quick normal blinks < 0.4s)
    if (signals.eyeBlink >= 0.42 && signals.blinkAsym < 0.25) {
      if (this.eyesClosedSinceMs === null) {
        this.eyesClosedSinceMs = nowMs;
      }
    } else {
      this.eyesClosedSinceMs = null;
    }
    const eyesClosedDurationSec =
      this.eyesClosedSinceMs !== null ? (nowMs - this.eyesClosedSinceMs) / 1000 : 0;

    // Sustained yawn (wide open jaw + squinted/closed eyes >= 0.45s)
    const yawnCondition =
      signals.jawOpen >= 0.38 && (signals.eyeBlink >= 0.35 || signals.eyeSquint >= 0.35);
    if (yawnCondition) {
      if (this.yawnSinceMs === null) {
        this.yawnSinceMs = nowMs;
      }
    } else {
      this.yawnSinceMs = null;
    }
    const isYawning = this.yawnSinceMs !== null && nowMs - this.yawnSinceMs >= 450;

    // Rolling temporal metrics over last 2.5s
    const recent2500 = this.history.filter((h) => nowMs - h.ts <= 2500);
    const jawStd = stdDev(recent2500.map((h) => h.signals.jawOpen));
    const puckerStd = stdDev(recent2500.map((h) => h.signals.mouthPucker));
    const funnelStd = stdDev(recent2500.map((h) => h.signals.mouthFunnel));
    const mouthActivity = jawStd * 1.4 + puckerStd * 1.0 + funnelStd * 0.6;
    const mouthRhythm = jawStd * 1.2 + Math.max(puckerStd, funnelStd) * 1.1;

    const blinkStdDev = stdDev(recent2500.map((h) => h.signals.eyeBlink));
    const headMotion =
      stdDev(recent2500.map((h) => h.signals.headX)) +
      stdDev(recent2500.map((h) => h.signals.headY));
    const gazeVar =
      stdDev(recent2500.map((h) => h.signals.gazeX)) +
      stdDev(recent2500.map((h) => h.signals.gazeY));
    const gazeExploration = gazeVar + headMotion * 1.2;

    // Track stillness duration for zoned_out (blank stare with open eyes)
    const isStillNeutral =
      headMotion < 0.035 &&
      gazeVar < 0.05 &&
      mouthActivity < 0.05 &&
      signals.eyeBlink < 0.25 &&
      signals.jawOpen < 0.1 &&
      signals.smile < 0.1 &&
      effBrowDown < 0.18 &&
      signals.mouthFrown < 0.14 &&
      signals.mouthPress < 0.18 &&
      Math.abs(signals.gazeX) < 0.28 &&
      Math.abs(signals.gazeY) < 0.28;
    if (isStillNeutral) {
      if (this.stillSinceMs === null) {
        this.stillSinceMs = nowMs;
      }
    } else {
      this.stillSinceMs = null;
    }
    const stillnessDurationSec =
      this.stillSinceMs !== null ? (nowMs - this.stillSinceMs) / 1000 : 0;

    // Compare latest 0.5s vs earlier 1.1-2.6s for temporal change tags
    const latestSlice = this.history.filter((h) => nowMs - h.ts <= 500).map((h) => h.signals);
    const earlierSlice = this.history
      .filter((h) => nowMs - h.ts >= 1100 && nowMs - h.ts <= 2600)
      .map((h) => h.signals);

    const hasTemporalBaseline = earlierSlice.length >= 2 && latestSlice.length >= 1;
    const smileDelta = hasTemporalBaseline
      ? avg(latestSlice.map((s) => s.smile)) - avg(earlierSlice.map((s) => s.smile))
      : 0;
    const browDownDelta = hasTemporalBaseline
      ? avg(latestSlice.map((s) => s.browDown)) - avg(earlierSlice.map((s) => s.browDown))
      : 0;
    const eyeWideDelta = hasTemporalBaseline
      ? avg(latestSlice.map((s) => s.eyeWide)) - avg(earlierSlice.map((s) => s.eyeWide))
      : 0;
    const blinkDelta = hasTemporalBaseline
      ? avg(latestSlice.map((s) => s.eyeBlink)) - avg(earlierSlice.map((s) => s.eyeBlink))
      : 0;
    const puckerDelta = hasTemporalBaseline
      ? avg(latestSlice.map((s) => s.mouthPucker)) - avg(earlierSlice.map((s) => s.mouthPucker))
      : 0;

    const isSilent = audioState === 'SILENT' || audioState === 'STANDBY';
    const isVocal = audioState === 'VOCALIZING';
    const isPeakCry = audioState === 'CRYING_PEAK';

    const raw = createZeroScores();

    // Shared safety gates (STRICT regression guards!)
    // 1. Resting plump baby lips (mouthPucker alone) MUST NEVER trigger pout or blowing_bubbles!
    const hasGenuineFrown =
      signals.mouthFrown >= 0.24 ||
      (signals.mouthFrown >= 0.15 && (effBrowDown >= 0.2 || signals.browInnerUp >= 0.28));
    // 2. Closed mouth (< 0.08) + background music MUST NEVER trigger chatter!
    const hasRealMouthOpening = signals.jawOpen >= 0.08;
    const hasActiveMouthMotion =
      hasRealMouthOpening && (mouthActivity >= 0.07 || signals.jawOpen >= 0.14);

    // ══════════════════════════════════════════════════════════
    // 1. JOY (6): grin_big, eye_smile, sweet_smile, shy_smile, smirk_cheeky, delighted_wow
    // ══════════════════════════════════════════════════════════
    const maxSmileSide = Math.max(signals.smileLeft, signals.smileRight);
    const hasSmileCore =
      signals.smile >= smileGate || (signals.smileAsym >= 0.24 && maxSmileSide >= 0.3);

    // smirk_cheeky: clearly asymmetric one-sided smile
    raw.smirk_cheeky =
      signals.smileAsym >= 0.24 && maxSmileSide >= 0.3 && signals.jawOpen < 0.28
        ? 0.62 + signals.smileAsym * 0.95 + maxSmileSide * 0.3 - effBrowDown * 0.45
        : 0;

    // delighted_wow: smile + wide eyes / raised brows
    raw.delighted_wow =
      signals.smile >= smileGate && (signals.eyeWide >= 0.28 || signals.browUp >= 0.32)
        ? 0.58 + effSmile * 0.55 + signals.eyeWide * 0.65 + signals.browUp * 0.45 - effBrowDown * 0.5
        : 0;

    // grin_big: big smile + open jaw
    raw.grin_big =
      signals.smile >= smileGate && signals.jawOpen >= 0.26
        ? 0.62 + effSmile * 0.65 + signals.jawOpen * 0.55 + signals.cheekSquint * 0.25 - effBrowDown * 0.55
        : 0;

    // eye_smile: smile + squinted smiling eyes / cheeks (Duchenne smile)
    raw.eye_smile =
      signals.smile >= smileGate &&
      (signals.eyeSquint >= 0.32 || signals.cheekSquint >= 0.3) &&
      signals.jawOpen < 0.3
        ? 0.6 + effSmile * 0.6 + signals.eyeSquint * 0.45 + signals.cheekSquint * 0.4 - effBrowDown * 0.5
        : 0;

    // shy_smile: gentle smile + gaze down or averted sideways
    const gazeShy = signals.gazeY >= 0.2 || Math.abs(signals.gazeX) >= 0.32;
    raw.shy_smile =
      signals.smile >= smileGate && gazeShy && signals.jawOpen < 0.22 && signals.eyeWide < 0.28
        ? 0.56 + effSmile * 0.48 + (signals.gazeY >= 0.2 ? signals.gazeY : Math.abs(signals.gazeX)) * 0.55 - effBrowDown * 0.5
        : 0;

    // sweet_smile: gentle baseline smile
    raw.sweet_smile =
      hasSmileCore && signals.smile >= smileGate
        ? 0.42 +
          effSmile * 0.8 +
          (smileDelta > 0.08 ? 0.14 : 0) +
          (isVocal ? 0.1 : 0) -
          effBrowDown * 0.55 -
          signals.smileAsym * 0.4
        : effSmile * 0.22;

    // ══════════════════════════════════════════════════════════
    // 2. CURIOSITY (6): wide_eyed_wonder, curious_scan, head_tilt_curious,
    //                   looking_up_dream, looking_down_study, side_eye_peek
    // ══════════════════════════════════════════════════════════
    const openEyes = signals.eyeBlink < 0.32;
    const absTilt = Math.abs(signals.headTiltDeg);

    // wide_eyed_wonder: wide open eyes + raised brows (no strong smile)
    raw.wide_eyed_wonder =
      openEyes && effBrowDown < 0.28 && (signals.eyeWide >= 0.34 || (signals.eyeWide >= 0.22 && signals.browUp >= 0.32))
        ? 0.55 + signals.eyeWide * 0.85 + signals.browUp * 0.5 - effSmile * 0.45
        : 0;

    // head_tilt_curious: noticeable head tilt >= 11 deg
    raw.head_tilt_curious =
      openEyes && absTilt >= 11 && effBrowDown < 0.32 && !isYawning
        ? 0.55 + Math.min(0.45, (absTilt - 10) * 0.025) + signals.browUp * 0.25 - effSmile * 0.35
        : 0;

    // looking_up_dream: gaze clearly upward
    raw.looking_up_dream =
      openEyes && signals.gazeY <= -0.26 && effBrowDown < 0.3
        ? 0.56 + Math.min(0.45, (-signals.gazeY - 0.2) * 1.1) - effSmile * 0.35
        : 0;

    // looking_down_study: gaze clearly downward (without smile/sleep)
    raw.looking_down_study =
      openEyes && signals.gazeY >= 0.26 && effBrowDown < 0.3 && signals.smile < smileGate
        ? 0.56 + Math.min(0.45, (signals.gazeY - 0.2) * 1.1) - signals.eyeBlink * 0.4
        : 0;

    // side_eye_peek: clear horizontal gaze offset
    const absGazeX = Math.abs(signals.gazeX);
    raw.side_eye_peek =
      openEyes && absGazeX >= 0.32 && effBrowDown < 0.3 && signals.smile < smileGate
        ? 0.58 + Math.min(0.45, (absGazeX - 0.25) * 1.1) - effSmile * 0.3
        : 0;

    // curious_scan: active eye/head scanning exploration
    raw.curious_scan =
      openEyes && effBrowDown < 0.3 && gazeExploration >= 0.12 && !isYawning
        ? 0.5 + Math.min(0.5, (gazeExploration - 0.08) * 2.1) + signals.browUp * 0.2 - effSmile * 0.3
        : 0;

    // ══════════════════════════════════════════════════════════
    // 3. CHATTER (6): babble_chat, o_mouth_coo, hungry_smack,
    //                 blowing_bubbles, singing_mouth, lip_bite_play
    //    HARD GUARD: Every chatter mood requires jawOpen >= 0.08 OR real lip roll!
    // ══════════════════════════════════════════════════════════
    const calmBrow = effBrowDown < 0.3 && !isPeakCry && !isYawning;

    // lip_bite_play: distinct lip rolling (inward curled lips)
    raw.lip_bite_play =
      calmBrow && signals.mouthRoll >= 0.28 && signals.smile < smileGate && !hasGenuineFrown
        ? 0.56 + signals.mouthRoll * 0.72 + (hasRealMouthOpening ? 0.12 : 0) - signals.mouthFrown * 0.5
        : 0;

    // o_mouth_coo: distinct round O-funnel + jaw opening (never resting closed plump lips!)
    raw.o_mouth_coo =
      calmBrow &&
      hasRealMouthOpening &&
      signals.jawOpen >= 0.12 &&
      signals.mouthFunnel >= 0.32 &&
      mouthActivity < 0.14
        ? 0.58 + signals.mouthFunnel * 0.68 + signals.jawOpen * 0.25 - effSmile * 0.35
        : 0;

    // blowing_bubbles: open jaw + strong funnel/pucker + mouth motion (NOT resting pucker!)
    raw.blowing_bubbles =
      calmBrow &&
      signals.jawOpen >= 0.1 &&
      signals.jawOpen <= 0.42 &&
      signals.mouthPucker >= 0.3 &&
      (signals.mouthFunnel >= 0.24 || signals.cheekPuff >= 0.18 || mouthActivity >= 0.09)
        ? 0.58 + signals.mouthPucker * 0.42 + signals.cheekPuff * 0.4 + Math.min(0.28, mouthActivity * 1.4)
        : 0;

    // hungry_smack: rhythmic open-close + jaw forward / pucker (rooting/smacking)
    raw.hungry_smack =
      calmBrow &&
      hasRealMouthOpening &&
      signals.jawOpen <= 0.38 &&
      mouthRhythm >= 0.11 &&
      (signals.jawForward >= 0.16 || signals.mouthFunnel >= 0.2 || signals.mouthPucker >= 0.22) &&
      signals.smile < smileGate
        ? 0.56 + Math.min(0.35, mouthRhythm * 1.6) + signals.jawForward * 0.45 + signals.mouthPucker * 0.2
        : 0;

    // singing_mouth: wide relaxed open mouth without crying/yawning/frowning
    raw.singing_mouth =
      calmBrow &&
      signals.jawOpen >= 0.34 &&
      signals.eyeBlink < 0.34 &&
      signals.eyeSquint < 0.36 &&
      signals.mouthFrown < 0.2 &&
      signals.smile < 0.28
        ? 0.58 + signals.jawOpen * 0.6 + (isVocal ? 0.22 : 0) - effBrowDown * 0.5
        : 0;

    // babble_chat: active talking motion with real jaw opening (never closed mouth + music!)
    raw.babble_chat =
      calmBrow &&
      hasActiveMouthMotion &&
      signals.smile < 0.25 &&
      (mouthActivity >= 0.09 || (isVocal && hasRealMouthOpening && signals.jawOpen >= 0.1))
        ? 0.48 +
          Math.min(0.45, mouthActivity * 2.0) +
          (isVocal && hasRealMouthOpening ? 0.22 : 0) -
          (signals.jawOpen >= 0.38 ? 0.18 : 0)
        : 0;

    // ══════════════════════════════════════════════════════════
    // 4. SLEEPY (5): big_yawn, dozing_off, deep_sleep, zoned_out, rubbing_tired
    // ══════════════════════════════════════════════════════════
    // big_yawn: sustained yawn (>= 0.45s) or very clear yawn gesture
    raw.big_yawn =
      isYawning
        ? 0.94 + Math.min(0.12, (signals.jawOpen - 0.38) * 0.4)
        : yawnCondition
          ? 0.48
          : 0;

    // deep_sleep: both eyes steadily closed >= 1.2s, relaxed brow and mouth
    raw.deep_sleep =
      eyesClosedDurationSec >= 1.2 && effBrowDown < 0.28 && signals.jawOpen < 0.28 && !isPeakCry
        ? 0.78 + Math.min(0.28, (eyesClosedDurationSec - 1.2) * 0.16) - effSmile * 0.45
        : 0;

    // rubbing_tired: squinting + nose sneer / slight brow tension (tired squint)
    raw.rubbing_tired =
      (signals.eyeSquint >= 0.42 || (signals.eyeBlink >= 0.36 && signals.eyeSquint >= 0.28)) &&
      (signals.noseSneer >= 0.18 || (effBrowDown >= 0.16 && effBrowDown < 0.4)) &&
      signals.smile < smileGate &&
      !isYawning &&
      !isPeakCry
        ? 0.54 + signals.eyeSquint * 0.42 + signals.noseSneer * 0.45 + effBrowDown * 0.25
        : 0;

    // dozing_off: heavy eyelids / slow frequent blinks (below deep_sleep duration)
    raw.dozing_off =
      !isYawning &&
      effBrowDown < 0.3 &&
      signals.smile < smileGate &&
      ((signals.eyeBlink >= 0.45 && eyesClosedDurationSec < 1.2) ||
        (blinkStdDev >= 0.18 && signals.eyeBlink >= 0.26))
        ? 0.54 +
          (signals.eyeBlink - 0.25) * 0.75 +
          Math.min(0.25, blinkStdDev * 0.8) -
          signals.eyeWide * 0.5
        : 0;

    // zoned_out: open eyes blank stare with stillness >= 2.5s
    raw.zoned_out =
      stillnessDurationSec >= 2.5
        ? 0.62 + Math.min(0.32, (stillnessDurationSec - 2.5) * 0.12)
        : 0;

    // ══════════════════════════════════════════════════════════
    // 5. POUT (5): pout_grieved, want_hug, sulking_huff, about_to_cry, clingy_whine
    //    HARD GUARD: Every pout mood requires genuine downward frown or strong inner brow + frown!
    // ══════════════════════════════════════════════════════════
    if (hasGenuineFrown && effSmile < 0.24) {
      // about_to_cry: strong frown + tense brow / opening mouth / inner brow up
      raw.about_to_cry =
        signals.mouthFrown >= 0.34 && (signals.browInnerUp >= 0.32 || effBrowDown >= 0.28 || signals.jawOpen >= 0.18)
          ? 0.64 + signals.mouthFrown * 0.55 + signals.browInnerUp * 0.3 + effBrowDown * 0.28 - (signals.jawOpen >= 0.42 ? 0.35 : 0)
          : 0;

      // want_hug: puppy-dog inner brow up + frown (no heavy browDown)
      raw.want_hug =
        signals.browInnerUp >= 0.34 && effBrowDown < 0.32 && signals.jawOpen < 0.24
          ? 0.58 + signals.browInnerUp * 0.58 + signals.mouthFrown * 0.45
          : 0;

      // sulking_huff: genuine frown + pressed/puckered mouth
      raw.sulking_huff =
        (signals.mouthPress >= 0.25 || signals.mouthPucker >= 0.28) &&
        signals.jawOpen < 0.14 &&
        signals.browInnerUp < 0.38
          ? 0.56 + signals.mouthFrown * 0.48 + Math.max(signals.mouthPress, signals.mouthPucker) * 0.45
          : 0;

      // clingy_whine: soft frown + slight inner brow + vocalizing or small mouth open
      raw.clingy_whine =
        signals.browInnerUp >= 0.18 &&
        signals.mouthFrown < 0.38 &&
        (isVocal || (signals.jawOpen >= 0.06 && signals.jawOpen < 0.24))
          ? 0.55 + signals.mouthFrown * 0.38 + signals.browInnerUp * 0.36 + (isVocal ? 0.18 : 0)
          : 0;

      // pout_grieved: classic downward frown baseline (yields to more specific pout subtypes)
      const specificPoutScore = Math.max(raw.about_to_cry, raw.want_hug, raw.sulking_huff, raw.clingy_whine);
      raw.pout_grieved =
        0.44 +
        signals.mouthFrown * 0.66 +
        signals.mouthPucker * 0.16 +
        Math.min(0.2, effBrowDown * 0.4) -
        (signals.jawOpen >= 0.4 ? 0.3 : 0) -
        (specificPoutScore > 0 ? 0.22 : 0);
    }

    // ══════════════════════════════════════════════════════════
    // 6. FUSSY (5): frown_grumpy, crying_loud, nose_scrunch_ew, straining_push, restless_fussy
    // ══════════════════════════════════════════════════════════
    // crying_loud: wide open crying mouth + brow tension / peak crying audio
    raw.crying_loud =
      ((signals.jawOpen >= 0.36 && (effBrowDown >= 0.28 || signals.mouthStretch >= 0.3 || signals.mouthFrown >= 0.25)) ||
        (isPeakCry && (effBrowDown >= 0.18 || signals.jawOpen >= 0.2))) &&
      effSmile < 0.24
        ? 0.7 +
          signals.jawOpen * 0.45 +
          effBrowDown * 0.38 +
          signals.mouthStretch * 0.25 +
          (isPeakCry ? 0.32 : 0)
        : 0;

    // nose_scrunch_ew: strong nose sneer + upper lip raise
    raw.nose_scrunch_ew =
      (signals.noseSneer >= 0.34 || (signals.noseSneer >= 0.24 && signals.mouthUpperUp >= 0.24)) &&
      effSmile < 0.24 &&
      !isYawning
        ? 0.62 + signals.noseSneer * 0.72 + signals.mouthUpperUp * 0.4
        : 0;

    // straining_push: clenched tense face (brow down + pressed/rolled mouth, closed jaw)
    raw.straining_push =
      effBrowDown >= 0.26 &&
      signals.jawOpen < 0.12 &&
      (signals.mouthPress >= 0.28 || signals.mouthDimple >= 0.24) &&
      signals.eyeSquint >= 0.18 &&
      effSmile < 0.2
        ? 0.6 + effBrowDown * 0.45 + signals.mouthPress * 0.5 + signals.eyeSquint * 0.25
        : 0;

    // restless_fussy: furrowed brow + lots of head movement
    raw.restless_fussy =
      effBrowDown >= fussyGate && headMotion >= 0.085 && !isPeakCry && effSmile < 0.24
        ? 0.58 + effBrowDown * 0.45 + Math.min(0.42, (headMotion - 0.06) * 2.5)
        : 0;

    // frown_grumpy: general furrowed brow / irritated baseline
    raw.frown_grumpy =
      signals.browDown >= fussyGate
        ? 0.42 +
          effBrowDown * 0.75 +
          signals.mouthFrown * 0.25 +
          signals.noseSneer * 0.18 -
          effSmile * 0.55
        : effBrowDown * 0.2;

    // ══════════════════════════════════════════════════════════
    // 7. QUIRKY (4): wink_flirt, skeptical_brow, crooked_mouth, puffy_cheeks
    // ══════════════════════════════════════════════════════════
    // wink_flirt: one eye closed while the other is open
    const oneEyeClosed =
      (signals.eyeBlinkLeft >= 0.48 && signals.eyeBlinkRight < 0.28) ||
      (signals.eyeBlinkRight >= 0.48 && signals.eyeBlinkLeft < 0.28);
    raw.wink_flirt =
      oneEyeClosed && signals.blinkAsym >= 0.34 && !isYawning
        ? 0.68 + signals.blinkAsym * 0.6 + signals.smile * 0.2
        : 0;

    // skeptical_brow: strongly asymmetric brow raise
    raw.skeptical_brow =
      signals.browAsym >= 0.26 && openEyes && effSmile < 0.28
        ? 0.62 + signals.browAsym * 0.85 + signals.mouthPress * 0.2
        : 0;

    // crooked_mouth: shifted mouth/jaw to one side (without asymmetric smile dominating)
    const shiftMag = Math.max(signals.mouthShift, signals.jawShift);
    raw.crooked_mouth =
      shiftMag >= 0.26 && signals.smileAsym < 0.26 && effBrowDown < 0.32 && !hasGenuineFrown
        ? 0.6 + shiftMag * 0.75
        : 0;

    // puffy_cheeks: puffed cheeks (pufferfish face!)
    raw.puffy_cheeks =
      signals.cheekPuff >= 0.34 && signals.jawOpen < 0.22 && effBrowDown < 0.3
        ? 0.66 + signals.cheekPuff * 0.7
        : 0;

    // ══════════════════════════════════════════════════════════
    // 8. CALM (3): focused_gaze, cozy_content, calm_zen
    // ══════════════════════════════════════════════════════════
    // focused_gaze: steady gaze + slight lip press / concentrated look
    raw.focused_gaze =
      openEyes &&
      effBrowDown < 0.26 &&
      signals.smile < smileGate &&
      gazeExploration < 0.08 &&
      signals.mouthPress >= 0.16 &&
      signals.jawOpen < 0.12
        ? 0.52 + signals.mouthPress * 0.55 - mouthActivity * 0.8
        : 0.05;

    // cozy_content: relaxed face with very gentle hint of warmth (sub-smile 0.06–0.14)
    raw.cozy_content =
      openEyes &&
      effBrowDown < 0.18 &&
      signals.mouthFrown < 0.12 &&
      signals.jawOpen < 0.12 &&
      signals.smile >= 0.06 &&
      signals.smile < smileGate &&
      !isYawning &&
      !isPeakCry
        ? 0.52 + signals.smile * 1.4 - mouthActivity * 0.4
        : 0;

    // calm_zen: peaceful neutral resting baseline
    const tensionPenalty =
      effBrowDown * 0.75 +
      signals.mouthFrown * 0.65 +
      effSmile * 0.65 +
      signals.eyeWide * 0.4 +
      signals.cheekPuff * 0.6 +
      signals.blinkAsym * 0.5 +
      signals.browAsym * 0.5 +
      (isYawning ? 0.75 : 0) +
      (eyesClosedDurationSec >= 1.1 ? 0.6 : 0) +
      (isPeakCry ? 0.75 : 0);
    raw.calm_zen = 0.46 - tensionPenalty * 0.6;

    for (const id of ALL_MOOD_IDS) {
      raw[id] = clamp01(raw[id]);
    }

    // Smooth & apply family-aware hysteresis
    if (!this.hasInitializedScores) {
      for (const id of ALL_MOOD_IDS) {
        this.smoothedScores[id] = raw[id];
      }
      this.hasInitializedScores = true;
      let bestId: BabyMoodId = 'calm_zen';
      let bestScore = -1;
      for (const id of ALL_MOOD_IDS) {
        if (this.smoothedScores[id] > bestScore) {
          bestScore = this.smoothedScores[id];
          bestId = id;
        }
      }
      this.activeMood = bestId;
      this.activeMoodSinceMs = nowMs;
    } else {
      for (const id of ALL_MOOD_IDS) {
        this.smoothedScores[id] =
          this.smoothedScores[id] + (raw[id] - this.smoothedScores[id]) * SCORE_EMA_ALPHA;
      }

      let challenger: BabyMoodId = this.activeMood;
      let challengerScore = this.smoothedScores[this.activeMood];
      for (const id of ALL_MOOD_IDS) {
        if (this.smoothedScores[id] > challengerScore) {
          challengerScore = this.smoothedScores[id];
          challenger = id;
        }
      }

      const currentScore = this.smoothedScores[this.activeMood];
      const holdElapsed = nowMs - this.activeMoodSinceMs;
      const sameFamily = MOOD_CATALOG[challenger].family === MOOD_CATALOG[this.activeMood].family;
      const margin = sameFamily ? SWITCH_MARGIN_SAME_FAMILY : SWITCH_MARGIN_CROSS_FAMILY;
      const minHold = sameFamily ? SWITCH_MIN_HOLD_SAME_MS : SWITCH_MIN_HOLD_CROSS_MS;

      if (
        challenger !== this.activeMood &&
        (challengerScore >= currentScore + margin ||
          (holdElapsed >= minHold && challengerScore > currentScore + 0.02))
      ) {
        this.activeMood = challenger;
        this.activeMoodSinceMs = nowMs;
      }
    }

    const durationSec = Math.max(0, (nowMs - this.activeMoodSinceMs) / 1000);

    // Rich live changeTag
    let changeTag: string | null = null;
    if (isYawning) {
      changeTag = '打緊喊露';
    } else if (oneEyeClosed && signals.blinkAsym >= 0.34) {
      changeTag = '單眼放電中';
    } else if (signals.cheekPuff >= 0.34) {
      changeTag = '鼓起面珠仔';
    } else if (signals.noseSneer >= 0.34) {
      changeTag = '皺起鼻仔';
    } else if (absTilt >= 12 && openEyes) {
      changeTag = '歪頭好奇中';
    } else if (smileDelta > 0.09) {
      changeTag = '↗ 嘴角上揚中';
    } else if (browDownDelta > 0.1) {
      changeTag = '眉頭開始皺起';
    } else if (blinkDelta > 0.14 || eyesClosedDurationSec >= 1.1) {
      changeTag = '眼皮漸垂';
    } else if (eyeWideDelta > 0.12) {
      changeTag = '突然睜大眼';
    } else if (hasRealMouthOpening && (mouthActivity >= 0.15 || puckerDelta > 0.14)) {
      changeTag = isSilent ? '無聲郁嘴中' : '發聲互動中';
    } else if (gazeExploration >= 0.12) {
      changeTag = '四圍望緊';
    }

    const winScore = this.smoothedScores[this.activeMood];
    const confidence = Math.round(clamp01(0.55 + winScore * 0.44) * 100);
    const meta = MOOD_CATALOG[this.activeMood];
    const familyMeta = MOOD_FAMILIES[meta.family];
    const innerVoiceZh = this.pickInnerVoice(meta, durationSec, winScore);
    const cueZh = this.buildCueZh(meta, eyesClosedDurationSec, isSilent);

    let autoCaptureReason: AutoCaptureReason | null = null;
    if (SMILE_CAPTURE_MOODS.has(this.activeMood) && confidence >= 84 && durationSec >= 0.35) {
      autoCaptureReason = 'smile';
    } else if (this.activeMood === 'big_yawn' || isYawning) {
      autoCaptureReason = 'yawn';
    }

    return {
      id: this.activeMood,
      family: meta.family,
      familyLabelZh: familyMeta.labelZh,
      labelZh: meta.labelZh,
      labelEn: meta.labelEn,
      emoji: meta.emoji,
      confidence,
      accent: meta.accent,
      innerVoiceZh,
      cueZh,
      changeTag,
      isSilentInference: isSilent,
      durationSec,
      autoCaptureReason,
    };
  }

  private pickInnerVoice(
    meta: MoodCatalogEntry,
    durationSec: number,
    winScore: number
  ): string {
    const slot = Math.floor(durationSec / LINE_ROTATE_INTERVAL_SEC);
    const useSustained =
      (meta.id === 'focused_gaze' || meta.id === 'zoned_out'
        ? durationSec >= 2.5
        : durationSec >= 1.6) || winScore >= 0.72;
    const pool = useSustained ? meta.sustainedLines : meta.earlyLines;
    return pool[slot % pool.length];
  }

  private buildCueZh(
    meta: MoodCatalogEntry,
    eyesClosedSec: number,
    isSilent: boolean
  ): string {
    const suffix = isSilent ? '（無聲表情推論）' : '（表情＋聲音綜合）';
    if (meta.id === 'deep_sleep' && eyesClosedSec >= 1.2) {
      return `雙眼持續合上 ${eyesClosedSec.toFixed(1)} 秒${suffix}`;
    }
    return `${meta.triggerHintZh}${suffix}`;
  }
}
