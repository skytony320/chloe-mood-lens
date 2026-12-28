import type { Point2D } from '../types/hud';

export type RotationDeg = 0 | 90 | 180 | 270;

export interface WorkCanvasTransform {
  srcX: number;
  srcY: number;
  srcW: number;
  srcH: number;
  rw: number;
  rh: number;
  deg: RotationDeg;
  workSize: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Computes source crop rectangle and fitted draw dimensions for projecting a video frame
 * onto a fixed square offscreen work canvas (e.g. 384x384), with optional zoom and rotation.
 */
export function computeWorkCanvasTransform(
  vw: number,
  vh: number,
  workSize: number,
  deg: RotationDeg,
  zoom: number,
  cxNorm: number,
  cyNorm: number
): WorkCanvasTransform {
  const safeZoom = Math.max(1, zoom);
  const srcW = vw / safeZoom;
  const srcH = vh / safeZoom;

  const maxSrcX = Math.max(0, vw - srcW);
  const maxSrcY = Math.max(0, vh - srcH);
  const srcX = clamp(cxNorm * vw - srcW / 2, 0, maxSrcX);
  const srcY = clamp(cyNorm * vh - srcH / 2, 0, maxSrcY);

  // Fit source crop inside workSize x workSize while preserving aspect ratio (no stretching)
  const scale = Math.min(workSize / srcW, workSize / srcH);
  const rw = srcW * scale;
  const rh = srcH * scale;

  return { srcX, srcY, srcW, srcH, rw, rh, deg, workSize };
}

/**
 * Inverse maps a normalized [0, 1] landmark coordinate from the rotated/zoomed
 * square work canvas back to the original video's normalized [0, 1] coordinates.
 */
export function unmapWorkCanvasPoint(
  u: number,
  v: number,
  t: WorkCanvasTransform,
  vw: number,
  vh: number
): Point2D {
  const px = u * t.workSize - t.workSize / 2;
  const py = v * t.workSize - t.workSize / 2;

  let vx: number;
  let vy: number;
  switch (t.deg) {
    case 90:
      vx = py;
      vy = -px;
      break;
    case 180:
      vx = -px;
      vy = -py;
      break;
    case 270:
      vx = -py;
      vy = px;
      break;
    default:
      vx = px;
      vy = py;
      break;
  }

  const cropU = vx / t.rw + 0.5;
  const cropV = vy / t.rh + 0.5;

  return {
    x: (t.srcX + cropU * t.srcW) / vw,
    y: (t.srcY + cropV * t.srcH) / vh,
  };
}
