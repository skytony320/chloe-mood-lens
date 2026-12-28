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

export type BabyMoodId =
  | 'happy'
  | 'curious'
  | 'babble_silent'
  | 'sleepy'
  | 'pouting'
  | 'fussy'
  | 'focused'
  | 'calm';

export type MoodAccent = 'emerald' | 'cyan' | 'sky' | 'indigo' | 'amber' | 'rose' | 'slate';

export interface FacialExpressionSignals {
  smile: number;
  eyeBlink: number;
  eyeWide: number;
  eyeSquint: number;
  browDown: number;
  browUp: number;
  jawOpen: number;
  mouthFrown: number;
  mouthPucker: number;
  mouthPress: number;
  noseSneer: number;
  gazeX: number;
  gazeY: number;
  headX: number;
  headY: number;
}

export interface MoodAssessment {
  id: BabyMoodId;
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
