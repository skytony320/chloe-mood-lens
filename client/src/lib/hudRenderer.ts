import type {
  AudioTelemetry,
  FaceTrackerSnapshot,
  MoodAccent,
  MoodAssessment,
  Point2D,
  TrackedFaceMetrics,
} from '../types/hud';
import { getVideoDisplayRect } from './coordinateMapper';

const CYAN = '#38f2d8';
const TEAL = '#2dd4bf';
const AMBER = '#fbbf24';
const MONO_FONT = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

const MOOD_ACCENT_HEX: Record<MoodAccent, string> = {
  emerald: '#34d399',
  cyan: '#38f2d8',
  sky: '#38bdf8',
  indigo: '#818cf8',
  amber: '#fbbf24',
  rose: '#fb7185',
  violet: '#a78bfa',
  slate: '#94a3b8',
};

interface RenderHudOptions {
  width: number;
  height: number;
  snapshot: FaceTrackerSnapshot;
  audio: AudioTelemetry;
  nowMs: number;
  cinemaMode?: boolean;
  topSafeInset?: number;
  bottomSafeInset?: number;
}

function drawPolygon(ctx: CanvasRenderingContext2D, points: Point2D[], close = true) {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  if (close) ctx.closePath();
  ctx.stroke();
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function drawTelemetryRow(
  ctx: CanvasRenderingContext2D,
  anchorX: number,
  anchorY: number,
  labelX: number,
  labelY: number,
  alignRight: boolean,
  title: string,
  value: string,
  accentColor: string,
  valueColor: string
) {
  const elbowX = alignRight ? labelX + 10 : labelX - 10;

  ctx.save();
  // Connector line
  ctx.strokeStyle = accentColor;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(anchorX, anchorY);
  ctx.lineTo(elbowX, labelY);
  ctx.lineTo(labelX, labelY);
  ctx.stroke();

  // Small node dot on the ring
  ctx.fillStyle = accentColor;
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  ctx.arc(anchorX, anchorY, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Subtle dark backdrop pill for readability over bright walls/clothes
  ctx.font = `600 9.5px ${MONO_FONT}`;
  const titleW = ctx.measureText(title).width;
  ctx.font = `700 11.5px ${MONO_FONT}`;
  const valueW = ctx.measureText(value).width;
  const textW = Math.max(titleW, valueW);
  const padX = 7;
  const boxW = textW + padX * 2;
  const boxH = 30;
  const boxX = alignRight ? labelX - boxW - 2 : labelX + 2;
  const boxY = labelY - boxH / 2;

  ctx.globalAlpha = 0.62;
  ctx.fillStyle = '#050811';
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 6);
  ctx.fill();

  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = valueColor;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Text
  ctx.globalAlpha = 1;
  ctx.textBaseline = 'middle';
  ctx.textAlign = alignRight ? 'right' : 'left';
  const textX = alignRight ? boxX + boxW - padX : boxX + padX;

  ctx.fillStyle = 'rgba(203, 213, 225, 0.82)';
  ctx.font = `600 9px ${MONO_FONT}`;
  ctx.fillText(title, textX, labelY - 6.5);

  ctx.fillStyle = valueColor;
  ctx.font = `700 11.5px ${MONO_FONT}`;
  ctx.fillText(value, textX, labelY + 6.5);
  ctx.restore();
}

function drawPrimaryFace(
  ctx: CanvasRenderingContext2D,
  face: TrackedFaceMetrics,
  audio: AudioTelemetry,
  mood: MoodAssessment | null | undefined,
  width: number,
  height: number,
  nowMs: number,
  isGraceHold: boolean,
  cinemaMode: boolean,
  topSafeInset: number,
  bottomSafeInset: number
) {
  const isAlert = face.browState === 'TENSE' || audio.state === 'CRYING_PEAK';
  const ringColor = isAlert ? AMBER : CYAN;
  const { cx, cy, radius } = face;

  ctx.save();
  if (isGraceHold) {
    ctx.globalAlpha = 0.65;
  }

  // Soft radial glow behind ring
  ctx.strokeStyle = ringColor;
  ctx.shadowColor = ringColor;
  ctx.shadowBlur = 12;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Rotating subtle dashed outer arc
  const rot = (nowMs / 1000) * 0.45;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.strokeStyle = ringColor;
  ctx.globalAlpha = isGraceHold ? 0.25 : 0.42;
  ctx.lineWidth = 1.25;
  ctx.setLineDash([16, 12]);
  ctx.beginPath();
  ctx.arc(0, 0, radius + 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 4 cardinal reticle ticks
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 2;
  const tickLen = 8;
  const tickGap = radius - 3;
  const cardinals = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  for (const [dx, dy] of cardinals) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * tickGap, cy + dy * tickGap);
    ctx.lineTo(cx + dx * (tickGap + tickLen), cy + dy * (tickGap + tickLen));
    ctx.stroke();
  }

  // Lip contour highlight when mouth opens > 15%
  if (face.mouthOpenPct > 15 && face.lipPoints.length > 3) {
    ctx.save();
    ctx.strokeStyle = face.mouthOpenPct > 45 ? CYAN : TEAL;
    ctx.shadowColor = TEAL;
    ctx.shadowBlur = 10;
    ctx.lineWidth = 2;
    drawPolygon(ctx, face.lipPoints, true);
    if (face.innerLipPoints.length > 3) {
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.2;
      drawPolygon(ctx, face.innerLipPoints, true);
    }
    ctx.restore();
  }

  // Leader lines + left-aligned callouts (hidden in Cinema Mode for ultra-clean framing)
  if (!cinemaMode) {
    const leftSpace = cx - radius;
    const placeOnLeft = leftSpace >= 122;
    const safeTop = topSafeInset;
    const safeBottom = height - bottomSafeInset;
    const rowSpacing = 40;
    const totalBlockH = rowSpacing * 3;
    const startY = clamp(cy - totalBlockH / 2, safeTop, Math.max(safeTop, safeBottom - totalBlockH));

    const labelX = placeOnLeft
      ? clamp(cx - radius - 26, 108, width - 24)
      : clamp(cx + radius + 26, 24, width - 108);

    const eyeValueColor =
      face.eyeState === 'SHUT' ? '#93c5fd' : face.eyeState === 'SQUINT' ? AMBER : CYAN;
    const mouthValueColor = face.mouthOpenPct > 15 ? CYAN : '#e2e8f0';
    const browValueColor = face.browState === 'TENSE' ? AMBER : CYAN;

    const rows: Array<{
      angleDeg: number;
      title: string;
      value: string;
      valueColor: string;
    }> = [
      { angleDeg: placeOnLeft ? -145 : -35, title: 'EYES', value: face.eyeState, valueColor: eyeValueColor },
      {
        angleDeg: placeOnLeft ? -168 : -12,
        title: 'FACE',
        value: isGraceHold ? 'HOLDING' : 'LOCKED',
        valueColor: isGraceHold ? AMBER : CYAN,
      },
      {
        angleDeg: placeOnLeft ? 166 : 14,
        title: 'MOUTH',
        value: `${face.mouthOpenPct}% OPEN`,
        valueColor: mouthValueColor,
      },
      {
        angleDeg: placeOnLeft ? 142 : 38,
        title: 'BROW',
        value: face.browState,
        valueColor: browValueColor,
      },
    ];

    rows.forEach((row, idx) => {
      const rad = (row.angleDeg * Math.PI) / 180;
      const ax = cx + Math.cos(rad) * radius;
      const ay = cy + Math.sin(rad) * radius;
      const ly = startY + idx * rowSpacing;
      drawTelemetryRow(ctx, ax, ay, labelX, ly, placeOnLeft, row.title, row.value, ringColor, row.valueColor);
    });
  }

  // Compact mood tag pill centered just above the face radar ring
  if (mood) {
    const accentHex = MOOD_ACCENT_HEX[mood.accent];
    const pillText = `${mood.emoji} ${mood.labelZh} • ${mood.confidence}%`;
    ctx.save();
    ctx.font = `700 11.5px -apple-system, BlinkMacSystemFont, "PingFang HK", "Noto Sans TC", sans-serif`;
    const tw = ctx.measureText(pillText).width;
    const pillW = tw + 20;
    const pillH = 26;
    const px = clamp(cx - pillW / 2, 12, width - pillW - 12);
    const py = clamp(cy - radius - 42, topSafeInset, Math.max(topSafeInset, height - bottomSafeInset - 36));

    ctx.globalAlpha = isGraceHold ? 0.65 : 0.92;
    ctx.fillStyle = 'rgba(5, 8, 17, 0.78)';
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, 999);
    ctx.fill();
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, px + pillW / 2, py + pillH / 2 + 0.5);
    ctx.restore();
  }

  ctx.restore();
}

function drawSearchingState(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  nowMs: number,
  focusPoint?: Point2D | null,
  scanAngle: 0 | 90 | 180 | 270 = 0,
  isZoomScan = false,
  topSafeInset = 108
) {
  const cx = focusPoint ? clamp(focusPoint.x, 48, width - 48) : width / 2;
  const cy = focusPoint ? clamp(focusPoint.y, 96, height - 150) : height * 0.44;
  const pulse = 1 + Math.sin(nowMs / 320) * 0.04;
  const baseRadius = focusPoint ? Math.min(width, height) * 0.12 : Math.min(width, height) * 0.16;
  const r = baseRadius * pulse;

  ctx.save();
  // Subtle scanning ring
  ctx.strokeStyle = focusPoint ? 'rgba(251, 191, 36, 0.7)' : 'rgba(56, 242, 216, 0.45)';
  ctx.lineWidth = focusPoint ? 1.8 : 1.5;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Center crosshair
  ctx.strokeStyle = focusPoint ? 'rgba(251, 191, 36, 0.8)' : 'rgba(56, 242, 216, 0.55)';
  ctx.lineWidth = 1.25;
  const ch = 12;
  ctx.beginPath();
  ctx.moveTo(cx - ch, cy);
  ctx.lineTo(cx + ch, cy);
  ctx.moveTo(cx, cy - ch);
  ctx.lineTo(cx, cy + ch);
  ctx.stroke();

  if (focusPoint) {
    ctx.font = `600 9px ${MONO_FONT}`;
    ctx.fillStyle = AMBER;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('FOCUS SCAN', cx, Math.min(height - 140, cy + r + 8));
  }

  // Top-left FACE: SEARCHING badge
  const bx = 16;
  const by = Math.max(126, topSafeInset);
  const statusLabel = isZoomScan
    ? `ZOOM ${scanAngle}°`
    : scanAngle !== 0
      ? `SCAN ${scanAngle}°`
      : 'SEARCHING...';

  ctx.fillStyle = 'rgba(5, 8, 17, 0.65)';
  ctx.beginPath();
  ctx.roundRect(bx, by, 148, 32, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 242, 216, 0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = 'rgba(203, 213, 225, 0.8)';
  ctx.font = `600 9px ${MONO_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('FACE', bx + 10, by + 11);

  ctx.fillStyle = AMBER;
  ctx.font = `700 11.5px ${MONO_FONT}`;
  ctx.fillText(statusLabel, bx + 10, by + 22.5);
  ctx.restore();
}

export function renderHudOverlay(ctx: CanvasRenderingContext2D, opts: RenderHudOptions) {
  const {
    width,
    height,
    snapshot,
    audio,
    nowMs,
    cinemaMode = false,
    topSafeInset = 108,
    bottomSafeInset = 280,
  } = opts;
  ctx.clearRect(0, 0, width, height);

  // Draw secondary unlocked face hints (hidden in Cinema Mode)
  if (!cinemaMode) {
    for (const hint of snapshot.secondary) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(hint.cx, hint.cy, hint.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const isBabyCandidate = hint.isLikelyAdult === false;
      const label = isBabyCandidate ? '👶 點選鎖定' : 'TAP TO LOCK';
      ctx.font = `600 9px ${isBabyCandidate ? '-apple-system, BlinkMacSystemFont, "PingFang HK", "Noto Sans TC", sans-serif' : MONO_FONT}`;
      const tw = ctx.measureText(label).width;
      const lx = clamp(hint.cx - tw / 2 - 6, 8, width - tw - 20);
      const ly = clamp(
        hint.cy + hint.radius + 8,
        topSafeInset,
        Math.max(topSafeInset, height - bottomSafeInset - 24)
      );

      ctx.fillStyle = 'rgba(5, 8, 17, 0.72)';
      ctx.beginPath();
      ctx.roundRect(lx, ly, tw + 12, 18, 4);
      ctx.fill();
      if (isBabyCandidate) {
        ctx.strokeStyle = 'rgba(56, 242, 216, 0.55)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      ctx.fillStyle = isBabyCandidate ? CYAN : 'rgba(226, 232, 240, 0.85)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, lx + 6, ly + 9.5);
      ctx.restore();
    }
  }

  if (snapshot.primary) {
    drawPrimaryFace(
      ctx,
      snapshot.primary,
      audio,
      snapshot.mood,
      width,
      height,
      nowMs,
      snapshot.isGraceHold,
      cinemaMode,
      topSafeInset,
      bottomSafeInset
    );
  } else {
    drawSearchingState(
      ctx,
      width,
      height,
      nowMs,
      snapshot.searchFocusPoint,
      snapshot.scanAngle ?? 0,
      snapshot.isZoomScan ?? false,
      topSafeInset
    );
  }
}

export interface SnapshotOptions {
  videoEl: HTMLVideoElement;
  hudCanvas: HTMLCanvasElement;
  fit: 'cover' | 'contain';
  mirrorX: boolean;
  timerText: string;
  dayBadge: string;
  audioBanner: string;
  audioState: AudioTelemetry['state'];
  mood?: MoodAssessment | null;
}

/**
 * Composites video frame + live HUD overlay + timer + bottom audio banner + CHLOE • Dxxx watermark
 * into a downloadable PNG Blob.
 */
export async function captureHudSnapshot(opts: SnapshotOptions): Promise<Blob> {
  const { videoEl, hudCanvas, fit, mirrorX, timerText, dayBadge, audioBanner, audioState, mood } = opts;
  const cssW = hudCanvas.clientWidth || 720;
  const cssH = hudCanvas.clientHeight || 1280;
  const scale = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

  const out = document.createElement('canvas');
  out.width = Math.round(cssW * scale);
  out.height = Math.round(cssH * scale);
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Unable to create snapshot canvas context');

  ctx.fillStyle = '#050811';
  ctx.fillRect(0, 0, out.width, out.height);

  // Draw video matching display fit & mirror state
  const rect = getVideoDisplayRect(
    videoEl.videoWidth,
    videoEl.videoHeight,
    out.width,
    out.height,
    fit
  );

  ctx.save();
  if (mirrorX) {
    ctx.translate(out.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(videoEl, rect.drawX, rect.drawY, rect.drawW, rect.drawH);
  ctx.restore();

  // Draw live HUD canvas layer
  ctx.drawImage(hudCanvas, 0, 0, out.width, out.height);

  // Scale coordinates for crisp text badges
  ctx.save();
  ctx.scale(scale, scale);

  // Top-left subtle watermark
  const wmText = `CHLOE • ${dayBadge}`;
  ctx.font = `700 12px ${MONO_FONT}`;
  const wmW = ctx.measureText(wmText).width;
  ctx.fillStyle = 'rgba(5, 8, 17, 0.62)';
  ctx.beginPath();
  ctx.roundRect(18, 22, wmW + 22, 28, 999);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 242, 216, 0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = CYAN;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(wmText, 29, 36.5);

  // Top-right timer badge
  ctx.font = `700 14px ${MONO_FONT}`;
  const tmW = ctx.measureText(timerText).width;
  ctx.fillStyle = 'rgba(5, 8, 17, 0.62)';
  ctx.beginPath();
  ctx.roundRect(cssW - tmW - 38, 22, tmW + 20, 28, 8);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'right';
  ctx.fillText(timerText, cssW - 28, 36.5);

  // Optional mood caption card above bottom audio banner
  if (mood) {
    const accentHex = MOOD_ACCENT_HEX[mood.accent];
    const cardW = Math.min(cssW - 36, 360);
    const cardH = 56;
    const cardX = (cssW - cardW) / 2;
    const cardY = cssH - 130;
    ctx.fillStyle = 'rgba(5, 8, 17, 0.78)';
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 14);
    ctx.fill();
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.font = `700 13px -apple-system, BlinkMacSystemFont, "PingFang HK", "Noto Sans TC", sans-serif`;
    const head = `${mood.emoji} ${mood.labelZh}  •  ${mood.confidence}%${mood.changeTag ? `  ·  ${mood.changeTag}` : ''}`;
    ctx.fillText(head, cardX + 14, cardY + 20, cardW - 28);

    ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
    ctx.font = `500 11.5px -apple-system, BlinkMacSystemFont, "PingFang HK", "Noto Sans TC", sans-serif`;
    ctx.fillText(`「${mood.innerVoiceZh}」`, cardX + 14, cardY + 40, cardW - 28);
  }

  // Bottom audio status banner
  ctx.font = `700 11.5px ${MONO_FONT}`;
  const bannerW = Math.min(cssW - 36, Math.max(190, ctx.measureText(audioBanner).width + 36));
  const bannerX = (cssW - bannerW) / 2;
  const bannerY = cssH - 64;
  ctx.fillStyle = 'rgba(5, 8, 17, 0.72)';
  ctx.beginPath();
  ctx.roundRect(bannerX, bannerY, bannerW, 34, 999);
  ctx.fill();
  ctx.strokeStyle =
    audioState === 'CRYING_PEAK'
      ? 'rgba(251, 191, 36, 0.75)'
      : audioState === 'VOCALIZING'
        ? 'rgba(56, 242, 216, 0.7)'
        : 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle =
    audioState === 'CRYING_PEAK' ? AMBER : audioState === 'VOCALIZING' ? CYAN : '#e2e8f0';
  ctx.textAlign = 'center';
  ctx.fillText(audioBanner, cssW / 2, bannerY + 17.5);

  ctx.restore();

  return await new Promise<Blob>((resolve, reject) => {
    out.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode snapshot PNG'));
      },
      'image/png',
      0.95
    );
  });
}
