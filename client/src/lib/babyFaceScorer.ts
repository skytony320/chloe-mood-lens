import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

export interface BabyFaceScoreResult {
  score: number;
  cranioScore: number;
  isLikelyAdult: boolean;
  metrics: {
    roundness: number;
    cheekFullness: number;
    noseRatio: number;
    chinRatio: number;
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Estimates how baby-like (vs adult-like) a detected face is using upright
 * craniofacial proportions from MediaPipe's 468-point Face Landmarker.
 *
 * Key infant cues (4-month-old Chloe vs parents):
 * - Rounder overall face (higher width / height ratio)
 * - Fuller lower cheeks / wider bigonial ratio relative to cheekbones
 * - Shorter midface / button nose ratio
 * - Smaller chin relative to total face height
 */
export function computeBabyFaceScore(
  landmarks: NormalizedLandmark[],
  normCy: number
): BabyFaceScoreResult {
  const forehead = landmarks[10];
  const chin = landmarks[152];
  const cheekL = landmarks[234];
  const cheekR = landmarks[454];
  const jawL = landmarks[172];
  const jawR = landmarks[397];
  const eyeL = landmarks[33];
  const eyeR = landmarks[263];
  const noseTip = landmarks[1];
  const mouthCenter = landmarks[13];

  if (!forehead || !chin || !cheekL || !cheekR || !jawL || !jawR || !eyeL || !eyeR || !noseTip || !mouthCenter) {
    return {
      score: 0.5,
      cranioScore: 0.5,
      isLikelyAdult: false,
      metrics: { roundness: 0.85, cheekFullness: 0.75, noseRatio: 0.22, chinRatio: 0.2 },
    };
  }

  const faceWidth = Math.max(0.001, dist2D(cheekR, cheekL));
  const faceHeight = Math.max(0.001, dist2D(chin, forehead));
  const jawWidth = dist2D(jawR, jawL);
  const eyeMidY = (eyeL.y + eyeR.y) / 2;

  const roundness = faceWidth / faceHeight;
  const cheekFullness = jawWidth / faceWidth;
  const noseRatio = (noseTip.y - eyeMidY) / faceHeight;
  const chinRatio = (chin.y - mouthCenter.y) / faceHeight;

  const roundnessScore = clamp01((roundness - 0.74) / 0.24);
  const cheekScore = clamp01((cheekFullness - 0.68) / 0.18);
  const noseScore = clamp01((0.28 - noseRatio) / 0.13);
  const chinScore = clamp01((0.27 - chinRatio) / 0.13);

  const cranioScore =
    roundnessScore * 0.34 + cheekScore * 0.24 + noseScore * 0.24 + chinScore * 0.18;

  // Mild framing tie-breaker (held/lying baby typically lower-center vs leaning adult at top)
  const framePosScore = clamp01((normCy - 0.28) / 0.45);
  const score = clamp01(cranioScore * 0.82 + framePosScore * 0.18);

  // Purely anatomical classification so a baby near top of frame isn't misflagged as adult
  const isLikelyAdult = cranioScore < 0.5;

  return {
    score,
    cranioScore,
    isLikelyAdult,
    metrics: {
      roundness,
      cheekFullness,
      noseRatio,
      chinRatio,
    },
  };
}
