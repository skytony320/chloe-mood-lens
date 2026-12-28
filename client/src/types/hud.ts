export type InputMode = 'idle' | 'camera' | 'video';

export type EyeState = 'OPEN' | 'SQUINT' | 'SHUT';
export type BrowState = 'RELAXED' | 'TENSE';
export type FaceLockState = 'LOCKED' | 'SEARCHING';
export type AudioState = 'STANDBY' | 'VOCALIZING' | 'CRYING_PEAK' | 'SILENT';
export type AudioSensitivity = 'high' | 'standard' | 'noisy';
export type MoodSensitivityPreset = 'baby_soft' | 'standard';
export type AutoCaptureReason = 'smile' | 'yawn';

export interface MoodRibbonSample {
  ts: number;
  id: BabyMoodId;
  accent: MoodAccent;
  labelZh: string;
  emoji: string;
  confidence: number;
  clipTimeSec: number | null;
}

export interface BestShotItem {
  id: string;
  blob: Blob;
  previewUrl: string;
  labelZh: string;
  emoji: string;
  reasonLabel: string;
  confidence: number;
  capturedAt: string;
  dayBadge: string;
}

export type MoodFamily =
  | 'joy'
  | 'curiosity'
  | 'chatter'
  | 'sleepy'
  | 'pout'
  | 'fussy'
  | 'quirky'
  | 'calm';

export type BabyMoodId =
  // joy (6)
  | 'grin_big'
  | 'eye_smile'
  | 'sweet_smile'
  | 'shy_smile'
  | 'smirk_cheeky'
  | 'delighted_wow'
  // curiosity (6)
  | 'wide_eyed_wonder'
  | 'curious_scan'
  | 'head_tilt_curious'
  | 'looking_up_dream'
  | 'looking_down_study'
  | 'side_eye_peek'
  // chatter (6)
  | 'babble_chat'
  | 'o_mouth_coo'
  | 'hungry_smack'
  | 'blowing_bubbles'
  | 'singing_mouth'
  | 'lip_bite_play'
  // sleepy (5)
  | 'big_yawn'
  | 'dozing_off'
  | 'deep_sleep'
  | 'zoned_out'
  | 'rubbing_tired'
  // pout (5)
  | 'pout_grieved'
  | 'want_hug'
  | 'sulking_huff'
  | 'about_to_cry'
  | 'clingy_whine'
  // fussy (5)
  | 'frown_grumpy'
  | 'crying_loud'
  | 'nose_scrunch_ew'
  | 'straining_push'
  | 'restless_fussy'
  // quirky (4)
  | 'wink_flirt'
  | 'skeptical_brow'
  | 'crooked_mouth'
  | 'puffy_cheeks'
  // calm (3)
  | 'focused_gaze'
  | 'cozy_content'
  | 'calm_zen';

export type MoodAccent = 'emerald' | 'cyan' | 'sky' | 'indigo' | 'amber' | 'rose' | 'violet' | 'slate';

export interface FacialExpressionSignals {
  smile: number;
  smileLeft: number;
  smileRight: number;
  smileAsym: number;
  cheekSquint: number;
  cheekPuff: number;
  eyeBlink: number;
  eyeBlinkLeft: number;
  eyeBlinkRight: number;
  blinkAsym: number;
  eyeWide: number;
  eyeSquint: number;
  browDown: number;
  browUp: number;
  browInnerUp: number;
  browOuterUp: number;
  browAsym: number;
  jawOpen: number;
  jawForward: number;
  jawShift: number;
  mouthFrown: number;
  mouthPucker: number;
  mouthFunnel: number;
  mouthPress: number;
  mouthRoll: number;
  mouthStretch: number;
  mouthUpperUp: number;
  mouthDimple: number;
  mouthShift: number;
  noseSneer: number;
  gazeX: number;
  gazeY: number;
  headX: number;
  headY: number;
  headTiltDeg: number;
}

export interface MoodAssessment {
  id: BabyMoodId;
  family: MoodFamily;
  familyLabelZh: string;
  labelZh: string;
  labelEn: string;
  emoji: string;
  confidence: number;
  accent: MoodAccent;
  innerVoiceZh: string;
  cueZh: string;
  changeTag: string | null;
  isSilentInference: boolean;
  durationSec: number;
  autoCaptureReason: AutoCaptureReason | null;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface TrackedFaceMetrics {
  cx: number;
  cy: number;
  radius: number;
  eyeState: EyeState;
  eyeBlinkAvg: number;
  mouthOpenPct: number;
  browState: BrowState;
  browDownAvg: number;
  lipPoints: Point2D[];
  innerLipPoints: Point2D[];
  faceId: number;
  isLocked: boolean;
  timestamp: number;
  babyScore?: number;
  isLikelyAdult?: boolean;
}

export interface SecondaryFaceHint {
  cx: number;
  cy: number;
  radius: number;
  babyScore?: number;
  isLikelyAdult?: boolean;
}

export interface FaceTrackerSnapshot {
  lockState: FaceLockState;
  primary: TrackedFaceMetrics | null;
  secondary: SecondaryFaceHint[];
  isGraceHold: boolean;
  faceCount: number;
  searchFocusPoint?: Point2D | null;
  scanAngle?: 0 | 90 | 180 | 270;
  isZoomScan?: boolean;
  mood?: MoodAssessment | null;
}

export interface AudioTelemetry {
  state: AudioState;
  rms: number;
  db: number;
  levelPct: number;
  silentSeconds: number;
  statusBanner: string;
  waveformBars: number[];
}

export interface VideoDisplayRect {
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
}

// ── Phase 2: AI Multimodal Mind-Reading + Red-Flag Circuit Breaker ──

export type ContextPillId =
  | 'just_fed'
  | 'diaper_pending'
  | 'sleepy_time'
  | 'vaccine_48h'
  | 'just_burped';

export type RedFlagId =
  | 'fever_38'
  | 'projectile_or_bilious_vomit'
  | 'blood_or_clay_stool'
  | 'milk_drop_30pct'
  | 'wet_diapers_low'
  | 'lethargic_unresponsive'
  | 'high_pitched_cry';

export interface ChloeContextSummary {
  source: string;
  todayHkt: string;
  dayAge: number;
  dayBadge: string;
  birthDate: string;
  netWeightKg: number | null;
  netWeightDate: string | null;
  netWeightConditionZh: string | null;
  milkTargetMl: { min: number; max: number } | null;
  dailyLog: {
    date: string;
    dayAge: number | null;
    isToday: boolean;
    milkMl: number | null;
    feedsCount: number | null;
    effectiveWetDiapers: number | null;
    stoolCount: number | null;
    notes: string | null;
    statusNoteZh: string;
  } | null;
  recentVaccineNoteZh: string | null;
  vaccineWithin72h: boolean;
  dataUpdatedAt: string | null;
}

export interface Phase2HealthResponse {
  ok: boolean;
  app: string;
  phase: number;
  runtime?: string;
  backend?: string;
  model: string;
  geminiConfigured: boolean;
  passcodeRequired: boolean;
  contextSource: string;
  timestamp: string;
}

export interface AiCauseItem {
  labelZh: string;
  probabilityPct: number;
  rationaleZh: string;
}

export interface AiMoodAnalysis {
  headlineZh: string;
  innerVoiceZh: string;
  audioObservationZh: string;
  visualObservationZh: string;
  topCauses: AiCauseItem[];
  careStepsZh: string[];
  redFlagTriggered: boolean;
  redFlagReasonsZh: string[];
  disclaimerZh: string;
}

export interface AiAnalyzeResponse {
  ok: boolean;
  model: string;
  context: ChloeContextSummary;
  analysis: AiMoodAnalysis;
  remaining?: { hour: number; day: number };
}
