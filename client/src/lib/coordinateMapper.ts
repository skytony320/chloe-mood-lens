import type { Point2D, VideoDisplayRect } from '../types/hud';

/**
 * Computes the actual pixel rectangle where an HTMLVideoElement frame is rendered
 * inside a canvas/container using CSS object-cover or object-contain semantics.
 */
export function getVideoDisplayRect(
  videoW: number,
  videoH: number,
  canvasW: number,
  canvasH: number,
  fit: 'cover' | 'contain'
): VideoDisplayRect {
  if (videoW <= 0 || videoH <= 0 || canvasW <= 0 || canvasH <= 0) {
    return { drawX: 0, drawY: 0, drawW: canvasW, drawH: canvasH };
  }

  const videoAspect = videoW / videoH;
  const canvasAspect = canvasW / canvasH;

  let drawW = canvasW;
  let drawH = canvasH;

  if (fit === 'cover') {
    if (videoAspect > canvasAspect) {
      drawH = canvasH;
      drawW = canvasH * videoAspect;
    } else {
      drawW = canvasW;
      drawH = canvasW / videoAspect;
    }
  } else {
    if (videoAspect > canvasAspect) {
      drawW = canvasW;
      drawH = canvasW / videoAspect;
    } else {
      drawH = canvasH;
      drawW = canvasH * videoAspect;
    }
  }

  const drawX = (canvasW - drawW) / 2;
  const drawY = (canvasH - drawH) / 2;

  return { drawX, drawY, drawW, drawH };
}

/**
 * Maps MediaPipe normalized [0, 1] coordinates into display canvas coordinates,
 * accounting for object-cover/contain cropping and front-camera mirroring.
 */
export function mapNormalizedPoint(
  nx: number,
  ny: number,
  rect: VideoDisplayRect,
  mirrorX: boolean
): Point2D {
  const xNorm = mirrorX ? 1 - nx : nx;
  return {
    x: rect.drawX + xNorm * rect.drawW,
    y: rect.drawY + ny * rect.drawH,
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Inverse of mapNormalizedPoint: converts a display canvas pixel (canvasX, canvasY)
 * back into [0, 1] normalized video frame coordinates, accounting for mirrorX.
 */
export function unmapCanvasPointToVideoNorm(
  canvasX: number,
  canvasY: number,
  rect: VideoDisplayRect,
  mirrorX: boolean
): Point2D {
  const xNormDisplay = rect.drawW > 0 ? (canvasX - rect.drawX) / rect.drawW : 0.5;
  const yNorm = rect.drawH > 0 ? (canvasY - rect.drawY) / rect.drawH : 0.5;
  const xNorm = mirrorX ? 1 - xNormDisplay : xNormDisplay;
  return {
    x: clamp01(xNorm),
    y: clamp01(yNorm),
  };
}
