import type {
  AudioState,
  AutoCaptureReason,
  BabyMoodId,
  FacialExpressionSignals,
  MoodAccent,
  MoodAssessment,
  MoodSensitivityPreset,
} from '../types/hud';

interface BlendshapeCategory {
  categoryName: string;
  score: number;
}

interface HistoryEntry {
  ts: number;
  signals: FacialExpressionSignals;
}

interface MoodMeta {
  labelZh: string;
  labelEn: string;
  emoji: string;
  accent: MoodAccent;
  earlyLines: string[];
  sustainedLines: string[];
}

const MOOD_META: Record<BabyMoodId, MoodMeta> = {
  happy: {
    labelZh: '開心笑緊',
    labelEn: 'HAPPY',
    emoji: '😊',
    accent: 'emerald',
    earlyLines: [
      '嘴角郁郁下～好似有人氹我喎！',
      '咦嘻，你個樣好得意呀～',
    ],
    sustainedLines: [
      '哈哈！爸爸媽媽再做多一次畀我睇呀！',
      '笑到瞇埋眼喇，今日心情一百分！',
      '嘻嘻，望住你真係好開心呀！',
    ],
  },
  curious: {
    labelZh: '好奇探索',
    labelEn: 'CURIOUS',
    emoji: '👀',
    accent: 'sky',
    earlyLines: [
      '咦？嗰邊有咩咁得意嘅嘢呢？',
      '等我睜大對眼睇真啲先！',
    ],
    sustainedLines: [
      '呢個新世界好多嘢研究喎～',
      '嘩，嗰邊啲光影郁緊呀，好神奇！',
      '唔知嗰件玩具可唔可以抓嚟玩呢？',
    ],
  },
  babble_silent: {
    labelZh: '郁嘴想傾偈',
    labelEn: 'SILENT CHATTER',
    emoji: '💬',
    accent: 'cyan',
    earlyLines: [
      '（細細聲郁嘴）喂～我準備好同你傾偈喇！',
      '等我練下個嘴仔先，好快講嘢畀你聽！',
    ],
    sustainedLines: [
      '你聽唔聽到我同你講緊好重要嘅 BB 話呀？',
      '唔～我仲差少少就出到聲㗎喇，唔好行開！',
      '（嘟起嘴仔）快啲學我個樣對口型啦！',
    ],
  },
  sleepy: {
    labelZh: '開始眼瞓',
    labelEn: 'SLEEPY',
    emoji: '😴',
    accent: 'indigo',
    earlyLines: [
      '唔…對眼開始有啲重重哋…',
      '好似玩到有啲攰，想搵個膊頭挨下。',
    ],
    sustainedLines: [
      '幫我較暗啲燈、靜靜地陪我發個甜夢啦…',
      '眼皮已經跌緊落嚟喇，Zzz…',
      '唔好再引我笑喇，嵐嵐要叉電呀～',
    ],
  },
  pouting: {
    labelZh: '扁嘴委屈',
    labelEn: 'POUTING',
    emoji: '🥺',
    accent: 'amber',
    earlyLines: [
      '哼，個嘴扁扁哋喇喎…',
      '點解唔理我多一陣呢？',
    ],
    sustainedLines: [
      '快啲抱抱我啦，我真係差啲要喊㗎喇！',
      '唔公平呀，要錫返一啖先原諒你～',
      '委屈豬上線中…等緊爸爸媽媽安撫。',
    ],
  },
  fussy: {
    labelZh: '皺眉扭計',
    labelEn: 'FUSSY',
    emoji: '😣',
    accent: 'rose',
    earlyLines: [
      '眉頭皺起喇，係咪有啲唔舒服呢？',
      '唔鍾意呢個姿勢，想轉下位呀。',
    ],
    sustainedLines: [
      '快啲檢查下尿片濕唔濕、定係肚仔餓喇！',
      '好煩躁呀，快啲過嚟氹下抱下我啦！',
      '有啲唔滿意，爸爸媽媽救命呀～',
    ],
  },
  focused: {
    labelZh: '專心發呆',
    labelEn: 'FOCUSED',
    emoji: '🧐',
    accent: 'slate',
    earlyLines: [
      '（靜靜思考人生）等我睇真啲呢個世界先。',
      '專注力滿格，唔好打擾我研究！',
    ],
    sustainedLines: [
      '（靈魂出竅中）咦？你頭先叫我呀？',
      '我諗緊下一餐幾時有 HiPP 奶飲…',
      '呆萌模式啟動，其實我係度默默記住你個樣。',
    ],
  },
  calm: {
    labelZh: '平靜放鬆',
    labelEn: 'CALM',
    emoji: '😌',
    accent: 'cyan',
    earlyLines: [
      '而家好舒服好寫意～就咁陪住我啦。',
      '風平浪靜，乖乖 BB 模式中。',
    ],
    sustainedLines: [
      '咁樣靜靜地望住你好安心呀～',
      '身心放鬆，繼續享受親子慢時光。',
      '今日個狀態幾 Chill 喎！',
    ],
  },
};

const YAWN_LINES = [
  '啊——好大個喊露！眼瞓訊號收到未？',
  '唔…張大個嘴伸個懶腰先，準備入睡！',
];

const VOCAL_BABBLE_LINES = [
  '呀唔～我講緊故事你聽到未呀？',
  '喂！快啲回應下我啲震音對嗌啦！',
];

const ALL_MOODS: BabyMoodId[] = [
  'happy',
  'curious',
  'babble_silent',
  'sleepy',
  'pouting',
  'fussy',
  'focused',
  'calm',
];

const HISTORY_WINDOW_MS = 3200;
const SCORE_EMA_ALPHA = 0.24;
const SWITCH_MARGIN = 0.08;
const SWITCH_MIN_HOLD_MS = 700;
const LINE_ROTATE_INTERVAL_SEC = 3.5;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function getScore(categories: BlendshapeCategory[] | undefined, name: string): number {
  if (!categories) return 0;
  const hit = categories.find((c) => c.categoryName === name);
  return hit ? hit.score : 0;
}

export function extractFacialSignals(
  categories: BlendshapeCategory[] | undefined,
  normCx: number,
  normCy: number
): FacialExpressionSignals {
  const smileL = getScore(categories, 'mouthSmileLeft');
  const smileR = getScore(categories, 'mouthSmileRight');
  const cheekL = getScore(categories, 'cheekSquintLeft');
  const cheekR = getScore(categories, 'cheekSquintRight');
  const smile = clamp01(((smileL + smileR) / 2) * 0.78 + ((cheekL + cheekR) / 2) * 0.45);

  const eyeBlink = clamp01((getScore(categories, 'eyeBlinkLeft') + getScore(categories, 'eyeBlinkRight')) / 2);
  const eyeWide = clamp01((getScore(categories, 'eyeWideLeft') + getScore(categories, 'eyeWideRight')) / 2);
  const eyeSquint = clamp01((getScore(categories, 'eyeSquintLeft') + getScore(categories, 'eyeSquintRight')) / 2);

  const browDown = clamp01((getScore(categories, 'browDownLeft') + getScore(categories, 'browDownRight')) / 2);
  const browInnerUp = getScore(categories, 'browInnerUp');
  const browOuterUp = (getScore(categories, 'browOuterUpLeft') + getScore(categories, 'browOuterUpRight')) / 2;
  const browUp = clamp01(browInnerUp * 0.55 + browOuterUp * 0.55);

  const jawOpen = clamp01(getScore(categories, 'jawOpen'));
  const mouthFrown = clamp01((getScore(categories, 'mouthFrownLeft') + getScore(categories, 'mouthFrownRight')) / 2);
  const mouthPuckerRaw = getScore(categories, 'mouthPucker');
  const mouthFunnel = getScore(categories, 'mouthFunnel');
  const mouthPucker = clamp01(Math.max(mouthPuckerRaw, mouthFunnel) * 0.8 + ((mouthPuckerRaw + mouthFunnel) / 2) * 0.25);
  const mouthPress = clamp01((getScore(categories, 'mouthPressLeft') + getScore(categories, 'mouthPressRight')) / 2);
  const noseSneer = clamp01((getScore(categories, 'noseSneerLeft') + getScore(categories, 'noseSneerRight')) / 2);

  const lookOutL = getScore(categories, 'eyeLookOutLeft');
  const lookInL = getScore(categories, 'eyeLookInLeft');
  const lookOutR = getScore(categories, 'eyeLookOutRight');
  const lookInR = getScore(categories, 'eyeLookInRight');
  const gazeX = (lookOutR - lookInR + (lookInL - lookOutL)) / 2;

  const lookUp = (getScore(categories, 'eyeLookUpLeft') + getScore(categories, 'eyeLookUpRight')) / 2;
  const lookDown = (getScore(categories, 'eyeLookDownLeft') + getScore(categories, 'eyeLookDownRight')) / 2;
  const gazeY = lookDown - lookUp;

  return {
    smile,
    eyeBlink,
    eyeWide,
    eyeSquint,
    browDown,
    browUp,
    jawOpen,
    mouthFrown,
    mouthPucker,
    mouthPress,
    noseSneer,
    gazeX,
    gazeY,
    headX: clamp01(normCx),
    headY: clamp01(normCy),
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
  private smoothedScores: Record<BabyMoodId, number> = {
    happy: 0.05,
    curious: 0.1,
    babble_silent: 0.05,
    sleepy: 0.05,
    pouting: 0.05,
    fussy: 0.05,
    focused: 0.15,
    calm: 0.5,
  };
  private activeMood: BabyMoodId = 'calm';
  private activeMoodSinceMs = 0;
  private eyesClosedSinceMs: number | null = null;
  private yawnSinceMs: number | null = null;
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
    this.smoothedScores = {
      happy: 0.05,
      curious: 0.1,
      babble_silent: 0.05,
      sleepy: 0.05,
      pouting: 0.05,
      fussy: 0.05,
      focused: 0.15,
      calm: 0.5,
    };
    this.activeMood = 'calm';
    this.activeMoodSinceMs = 0;
    this.eyesClosedSinceMs = null;
    this.yawnSinceMs = null;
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

    // Track sustained eye closure (ignore quick normal blinks < 0.4s)
    if (signals.eyeBlink >= 0.38) {
      if (this.eyesClosedSinceMs === null) {
        this.eyesClosedSinceMs = nowMs;
      }
    } else {
      this.eyesClosedSinceMs = null;
    }
    const eyesClosedDurationSec =
      this.eyesClosedSinceMs !== null ? (nowMs - this.eyesClosedSinceMs) / 1000 : 0;

    // Track yawn (wide open jaw + squinted/closed eyes sustained >= 0.45s)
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
    const mouthActivity =
      stdDev(recent2500.map((h) => h.signals.jawOpen)) * 1.4 +
      stdDev(recent2500.map((h) => h.signals.mouthPucker)) * 1.1;
    const gazeExploration =
      stdDev(recent2500.map((h) => h.signals.gazeX)) +
      stdDev(recent2500.map((h) => h.signals.gazeY)) +
      stdDev(recent2500.map((h) => h.signals.headX)) * 1.2 +
      stdDev(recent2500.map((h) => h.signals.headY)) * 1.2;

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

    const rawScores: Record<BabyMoodId, number> = {
      happy: 0,
      curious: 0,
      babble_silent: 0,
      sleepy: 0,
      pouting: 0,
      fussy: 0,
      focused: 0,
      calm: 0,
    };

    // HAPPY (baby_soft boosts gentle infant smiles without falsely triggering neutral faces)
    const happyBoost = isBabySoft && signals.smile >= smileGate ? 0.24 : 0;
    rawScores.happy =
      (signals.smile >= smileGate ? effSmile * 1.45 + happyBoost : effSmile * 0.35) +
      (smileDelta > 0.08 ? 0.16 : 0) +
      (isVocal && signals.smile >= smileGate ? 0.15 : 0) -
      effBrowDown * 0.55;

    // SLEEPY (yawn OR sustained eye closure >= 1.1s OR heavy drooping lids)
    rawScores.sleepy =
      (isYawning ? 0.92 : 0) +
      (eyesClosedDurationSec >= 1.1 ? 0.62 + Math.min(0.32, (eyesClosedDurationSec - 1.1) * 0.2) : 0) +
      (signals.eyeBlink > 0.48 && effBrowDown < 0.32 ? (signals.eyeBlink - 0.3) * 0.95 : 0) +
      (signals.eyeSquint > 0.4 && effBrowDown < 0.3 && signals.smile < smileGate ? 0.18 : 0) -
      signals.eyeWide * 0.5;

    // FUSSY
    const fussyCue =
      signals.mouthFrown * 0.55 +
      signals.noseSneer * 0.5 +
      (signals.jawOpen > 0.25 ? 0.25 : 0) +
      signals.eyeSquint * 0.3;
    rawScores.fussy =
      (signals.browDown >= fussyGate ? effBrowDown * 1.15 + fussyCue : effBrowDown * 0.35) +
      (isPeakCry ? 0.35 : 0) -
      effSmile * 0.55;

    // POUTING (require genuine downward frown so resting plump baby lips don't false-trigger!)
    const hasGenuineFrown =
      signals.mouthFrown >= 0.26 ||
      (signals.mouthFrown >= 0.16 && (effBrowDown >= 0.22 || signals.browUp >= 0.35));
    const poutBrow = signals.browUp * 0.55 + Math.min(0.35, effBrowDown);
    rawScores.pouting =
      (hasGenuineFrown ? signals.mouthFrown * 1.15 + signals.mouthPucker * 0.25 + poutBrow * 0.45 : 0) -
      (signals.jawOpen > 0.45 ? 0.35 : 0) -
      effSmile * 0.5;

    // BABBLE / SILENT CHATTER (require real jaw opening or active lip motion — closed mouth 1% with music must NOT trigger!)
    const hasRealMouthOpening = signals.jawOpen >= 0.08;
    const mouthActive =
      effBrowDown < 0.35 &&
      ((hasRealMouthOpening && mouthActivity >= 0.09) ||
        mouthActivity >= 0.18 ||
        (signals.mouthPucker >= 0.32 && signals.jawOpen >= 0.12));
    const hasMouthMotion =
      (hasRealMouthOpening && mouthActivity >= 0.07) ||
      signals.jawOpen >= 0.14 ||
      mouthActivity >= 0.18;
    rawScores.babble_silent =
      (mouthActive ? 0.42 + Math.min(0.45, mouthActivity * 2.1) : 0) +
      (isVocal && hasMouthMotion && effBrowDown < 0.35 && signals.smile < 0.25 ? 0.35 : 0) -
      (isYawning ? 0.55 : 0) -
      effBrowDown * 0.4;

    // CURIOUS
    const openEyes = signals.eyeBlink < 0.32;
    rawScores.curious =
      (openEyes && effBrowDown < 0.3
        ? signals.eyeWide * 1.1 +
          signals.browUp * 0.85 +
          (gazeExploration >= 0.11 ? Math.min(0.48, gazeExploration * 2.2) : 0)
        : 0) -
      effSmile * 0.2;

    // FOCUSED (steady gaze, slight mouth press / concentrated stillness)
    rawScores.focused =
      signals.eyeBlink < 0.3 &&
      effBrowDown < 0.28 &&
      signals.smile < smileGate &&
      gazeExploration < 0.08
        ? 0.26 + signals.mouthPress * 0.65 + (signals.jawOpen < 0.12 ? 0.06 : 0) - mouthActivity * 0.9
        : 0.05;

    // CALM baseline
    const tensionPenalty =
      effBrowDown * 0.75 +
      signals.mouthFrown * 0.65 +
      effSmile * 0.65 +
      (isYawning ? 0.7 : 0) +
      (eyesClosedDurationSec >= 1.1 ? 0.55 : 0) +
      (isPeakCry ? 0.7 : 0);
    rawScores.calm = 0.46 - tensionPenalty * 0.6;

    for (const id of ALL_MOODS) {
      rawScores[id] = clamp01(rawScores[id]);
    }

    if (!this.hasInitializedScores) {
      for (const id of ALL_MOODS) {
        this.smoothedScores[id] = rawScores[id];
      }
      this.hasInitializedScores = true;
      let bestId: BabyMoodId = 'calm';
      let bestScore = -1;
      for (const id of ALL_MOODS) {
        if (this.smoothedScores[id] > bestScore) {
          bestScore = this.smoothedScores[id];
          bestId = id;
        }
      }
      this.activeMood = bestId;
      this.activeMoodSinceMs = nowMs;
    } else {
      for (const id of ALL_MOODS) {
        this.smoothedScores[id] =
          this.smoothedScores[id] + (rawScores[id] - this.smoothedScores[id]) * SCORE_EMA_ALPHA;
      }

      let challenger: BabyMoodId = this.activeMood;
      let challengerScore = this.smoothedScores[this.activeMood];
      for (const id of ALL_MOODS) {
        if (this.smoothedScores[id] > challengerScore) {
          challengerScore = this.smoothedScores[id];
          challenger = id;
        }
      }

      const currentScore = this.smoothedScores[this.activeMood];
      const holdElapsed = nowMs - this.activeMoodSinceMs;
      if (
        challenger !== this.activeMood &&
        (challengerScore >= currentScore + SWITCH_MARGIN ||
          (holdElapsed >= SWITCH_MIN_HOLD_MS && challengerScore > currentScore + 0.02))
      ) {
        this.activeMood = challenger;
        this.activeMoodSinceMs = nowMs;
      }
    }

    const durationSec = Math.max(0, (nowMs - this.activeMoodSinceMs) / 1000);

    // Responsive live changeTag
    let changeTag: string | null = null;
    if (isYawning) {
      changeTag = '打緊喊露';
    } else if (smileDelta > 0.09) {
      changeTag = '↗ 嘴角上揚中';
    } else if (browDownDelta > 0.1) {
      changeTag = '眉頭開始皺起';
    } else if (blinkDelta > 0.14 || eyesClosedDurationSec >= 1.1) {
      changeTag = '眼皮漸垂';
    } else if (eyeWideDelta > 0.12) {
      changeTag = '突然睜大眼';
    } else if (mouthActivity >= 0.15 || (puckerDelta > 0.14 && signals.jawOpen >= 0.08)) {
      changeTag = isSilent ? '無聲郁嘴中' : '發聲互動中';
    } else if (gazeExploration >= 0.12) {
      changeTag = '四圍望緊';
    }

    const winScore = this.smoothedScores[this.activeMood];
    const confidence = Math.round(clamp01(0.55 + winScore * 0.44) * 100);
    const meta = MOOD_META[this.activeMood];
    const innerVoiceZh = this.pickInnerVoice(
      this.activeMood,
      meta,
      durationSec,
      winScore,
      isYawning,
      isSilent
    );

    const cueZh = this.buildCueZh(
      this.activeMood,
      signals,
      isYawning,
      eyesClosedDurationSec,
      mouthActivity,
      gazeExploration,
      isSilent
    );

    let autoCaptureReason: AutoCaptureReason | null = null;
    if (this.activeMood === 'happy' && confidence >= 84 && durationSec >= 0.35) {
      autoCaptureReason = 'smile';
    } else if (this.activeMood === 'sleepy' && isYawning) {
      autoCaptureReason = 'yawn';
    }

    return {
      id: this.activeMood,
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
    mood: BabyMoodId,
    meta: MoodMeta,
    durationSec: number,
    winScore: number,
    isYawning: boolean,
    isSilent: boolean
  ): string {
    const slot = Math.floor(durationSec / LINE_ROTATE_INTERVAL_SEC);
    if (mood === 'sleepy' && isYawning) {
      return YAWN_LINES[slot % YAWN_LINES.length];
    }
    if (mood === 'babble_silent' && !isSilent) {
      return VOCAL_BABBLE_LINES[slot % VOCAL_BABBLE_LINES.length];
    }
    const useSustained =
      (mood === 'focused' ? durationSec >= 2.5 : durationSec >= 1.6) || winScore >= 0.72;
    const pool = useSustained ? meta.sustainedLines : meta.earlyLines;
    return pool[slot % pool.length];
  }

  private buildCueZh(
    mood: BabyMoodId,
    s: FacialExpressionSignals,
    isYawning: boolean,
    eyesClosedSec: number,
    mouthActivity: number,
    gazeExploration: number,
    isSilent: boolean
  ): string {
    const suffix = isSilent ? '（無聲表情推論）' : '（表情＋聲音綜合）';
    switch (mood) {
      case 'happy':
        return s.eyeSquint > 0.2 ? `嘴角上揚＋眼尾微笑${suffix}` : `嘴角明顯上揚放鬆${suffix}`;
      case 'sleepy':
        if (isYawning) return `偵測到大張口＋瞇眼打喊露${suffix}`;
        if (eyesClosedSec >= 1.1) return `雙眼持續合上 ${eyesClosedSec.toFixed(1)} 秒${suffix}`;
        return `眼皮微垂放鬆${suffix}`;
      case 'fussy':
        return s.mouthFrown > 0.2
          ? `眉頭皺緊＋嘴角向下${suffix}`
          : `眉間繃緊有不適訊號${suffix}`;
      case 'pouting':
        return s.mouthPucker > s.mouthFrown
          ? `嘟起小嘴＋眉頭輕蹙${suffix}`
          : `嘴角下撇似扁嘴${suffix}`;
      case 'babble_silent':
        return mouthActivity >= 0.11
          ? `嘴唇持續開合探索發聲${suffix}`
          : `神情放鬆準備互動${suffix}`;
      case 'curious':
        return gazeExploration >= 0.11
          ? `眼神靈活四圍望探索${suffix}`
          : `睜大眼＋挑眉專注留意${suffix}`;
      case 'focused':
        return `視線定焦、表情平穩${suffix}`;
      case 'calm':
      default:
        return `眉眼放鬆、神態平和${suffix}`;
    }
  }
}
