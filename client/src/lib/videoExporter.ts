import type { AudioTelemetry, MoodAccent, MoodAssessment } from '../types/hud';
import { getVideoDisplayRect } from './coordinateMapper';

export type ExportSubtitleLang = 'zh' | 'en' | 'bilingual';
export type ExportStyle = 'hud' | 'cinema';

export interface ExportVideoResult {
  blob: Blob;
  url: string;
  mimeType: string;
  ext: 'mp4' | 'webm';
  durationSec: number;
  width: number;
  height: number;
  hasAudio: boolean;
}

export interface SupportedVideoFormat {
  mimeType: string;
  ext: 'mp4' | 'webm';
  label: string;
}

const CYAN = '#38f2d8';
const AMBER = '#fbbf24';
const MONO_FONT = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const CJK_FONT = '-apple-system, BlinkMacSystemFont, "PingFang HK", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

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

export function pickSupportedVideoFormat(): SupportedVideoFormat | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates: SupportedVideoFormat[] = [
    { mimeType: 'video/mp4;codecs=avc1.640028,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264)' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264)' },
    { mimeType: 'video/mp4', ext: 'mp4', label: 'MP4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9)' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8)' },
    { mimeType: 'video/webm', ext: 'webm', label: 'WebM' },
  ];
  for (const cand of candidates) {
    if (MediaRecorder.isTypeSupported(cand.mimeType)) {
      return cand;
    }
  }
  return { mimeType: '', ext: 'webm', label: 'WebM' };
}

/**
 * Computes output dimensions preserving aspect ratio, capped at maxLongEdge,
 * and guaranteed to be even integers >= 240 for H.264 compatibility.
 */
export function computeExportDimensions(
  videoW: number,
  videoH: number,
  maxLongEdge = 1280
): { width: number; height: number } {
  const safeW = Math.max(1, videoW || 720);
  const safeH = Math.max(1, videoH || 1280);
  const longEdge = Math.max(safeW, safeH);
  const scale = longEdge > maxLongEdge ? maxLongEdge / longEdge : 1;
  const roundEven = (n: number) => Math.max(240, Math.round(n / 2) * 2);
  return {
    width: roundEven(safeW * scale),
    height: roundEven(safeH * scale),
  };
}

export interface SubtitleTexts {
  headerLine: string;
  primaryLine: string;
  secondaryLine: string | null;
}

export function buildSubtitleTexts(
  mood: MoodAssessment | null,
  lang: ExportSubtitleLang,
  customCaptionZh = ''
): SubtitleTexts {
  const custom = customCaptionZh.trim();
  if (!mood) {
    if (custom) {
      return {
        headerLine: lang === 'en' ? 'CHLOE MOMENT' : '嵐嵐心聲',
        primaryLine: `「${custom}」`,
        secondaryLine: null,
      };
    }
    return {
      headerLine: lang === 'en' ? 'SCANNING MOOD...' : '觀察表情中…',
      primaryLine: lang === 'en' ? 'Capturing Chloe’s expression' : '靜靜捕捉嵐嵐嘅細微表情',
      secondaryLine: null,
    };
  }

  const zhBody = custom ? `「${custom}」` : `「${mood.innerVoiceZh}」`;
  const enBody = `${mood.labelEn} • ${mood.confidence}% (${mood.isSilentInference ? 'Silent Cue' : 'Audio + Face'})`;

  if (lang === 'en') {
    return {
      headerLine: `${mood.emoji} ${mood.labelEn}  •  ${mood.confidence}%`,
      primaryLine: custom ? zhBody : enBody,
      secondaryLine: mood.changeTag ? `LIVE: ${mood.labelZh} · ${mood.changeTag}` : null,
    };
  }

  if (lang === 'bilingual') {
    return {
      headerLine: `${mood.emoji} ${mood.labelZh}  ${mood.labelEn}  •  ${mood.confidence}%`,
      primaryLine: zhBody,
      secondaryLine: enBody,
    };
  }

  return {
    headerLine: `${mood.emoji} ${mood.labelZh}  •  ${mood.confidence}%${mood.changeTag ? `  ·  ${mood.changeTag}` : ''}`,
    primaryLine: zhBody,
    secondaryLine: null,
  };
}

function formatTimerText(sec: number): string {
  return `${Math.max(0, sec).toFixed(2).padStart(5, '0')}s`;
}

export interface CompositeRenderOptions {
  videoEl: HTMLVideoElement;
  hudCanvas: HTMLCanvasElement | null;
  width: number;
  height: number;
  dayBadge: string;
  mood: MoodAssessment | null;
  telemetry: AudioTelemetry;
  style: ExportStyle;
  subtitleLang: ExportSubtitleLang;
  showAudioBar: boolean;
  customCaptionZh?: string;
}

export function renderExportCompositeFrame(
  ctx: CanvasRenderingContext2D,
  opts: CompositeRenderOptions
): void {
  const {
    videoEl,
    hudCanvas,
    width,
    height,
    dayBadge,
    mood,
    telemetry,
    style,
    subtitleLang,
    showAudioBar,
    customCaptionZh = '',
  } = opts;

  ctx.fillStyle = '#050811';
  ctx.fillRect(0, 0, width, height);

  if (videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
    // 1. Draw full-bleed source video frame
    ctx.drawImage(videoEl, 0, 0, width, height);

    // 2. Align & composite exact crop of live HUD canvas over video area (zero double inference!)
    if (hudCanvas && hudCanvas.clientWidth > 0 && hudCanvas.clientHeight > 0) {
      const cssW = hudCanvas.clientWidth;
      const cssH = hudCanvas.clientHeight;
      const rect = getVideoDisplayRect(videoEl.videoWidth, videoEl.videoHeight, cssW, cssH, 'contain');
      const scaleX = hudCanvas.width / cssW;
      const scaleY = hudCanvas.height / cssH;
      const sx = rect.drawX * scaleX;
      const sy = rect.drawY * scaleY;
      const sw = rect.drawW * scaleX;
      const sh = rect.drawH * scaleY;
      if (sw > 4 && sh > 4) {
        ctx.drawImage(hudCanvas, sx, sy, sw, sh, 0, 0, width, height);
      }
    }
  }

  // Subtle bottom gradient for crisp subtitle legibility
  const grad = ctx.createLinearGradient(0, height * 0.72, 0, height);
  grad.addColorStop(0, 'rgba(5, 8, 17, 0)');
  grad.addColorStop(1, 'rgba(5, 8, 17, 0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, height * 0.72, width, height * 0.28);

  const unit = Math.max(0.75, Math.min(1.6, Math.min(width, height) / 720));
  const pad = Math.round(24 * unit);

  // Top-left watermark pill
  const wmText = `CHLOE • ${dayBadge}`;
  ctx.font = `700 ${Math.round(16 * unit)}px ${MONO_FONT}`;
  const wmW = ctx.measureText(wmText).width;
  const pillH = Math.round(36 * unit);
  ctx.fillStyle = 'rgba(5, 8, 17, 0.62)';
  ctx.beginPath();
  ctx.roundRect(pad, pad, wmW + Math.round(28 * unit), pillH, 999);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 242, 216, 0.5)';
  ctx.lineWidth = Math.max(1, 1.4 * unit);
  ctx.stroke();
  ctx.fillStyle = CYAN;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(wmText, pad + Math.round(14 * unit), pad + pillH / 2 + 0.5);

  // Top-right clip timer
  const timerStr = formatTimerText(videoEl.currentTime || 0);
  ctx.font = `700 ${Math.round(17 * unit)}px ${MONO_FONT}`;
  const tmW = ctx.measureText(timerStr).width;
  ctx.fillStyle = 'rgba(5, 8, 17, 0.62)';
  ctx.beginPath();
  ctx.roundRect(width - tmW - pad - Math.round(24 * unit), pad, tmW + Math.round(24 * unit), pillH, Math.round(10 * unit));
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'right';
  ctx.fillText(timerStr, width - pad - Math.round(12 * unit), pad + pillH / 2 + 0.5);

  // Optional bottom audio rhythm banner (HUD style)
  const wantAudioBar = showAudioBar && style === 'hud';
  const audioBarH = wantAudioBar ? Math.round(42 * unit) : 0;
  const bottomAnchor = height - pad;

  if (wantAudioBar) {
    ctx.font = `700 ${Math.round(15 * unit)}px ${MONO_FONT}`;
    const bannerText = telemetry.statusBanner || 'LISTENING...';
    const bw = Math.min(width - pad * 2, Math.max(Math.round(240 * unit), ctx.measureText(bannerText).width + Math.round(48 * unit)));
    const bx = (width - bw) / 2;
    const by = bottomAnchor - audioBarH;
    ctx.fillStyle = 'rgba(5, 8, 17, 0.72)';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, audioBarH, 999);
    ctx.fill();
    ctx.strokeStyle =
      telemetry.state === 'CRYING_PEAK'
        ? 'rgba(251, 191, 36, 0.75)'
        : telemetry.state === 'VOCALIZING'
          ? 'rgba(56, 242, 216, 0.7)'
          : 'rgba(148, 163, 184, 0.4)';
    ctx.lineWidth = Math.max(1, 1.3 * unit);
    ctx.stroke();

    ctx.fillStyle =
      telemetry.state === 'CRYING_PEAK' ? AMBER : telemetry.state === 'VOCALIZING' ? CYAN : '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bannerText, width / 2, by + audioBarH / 2 + 0.5, bw - Math.round(20 * unit));
  }

  // Subtitle / Mood card above audio bar
  const texts = buildSubtitleTexts(mood, subtitleLang, customCaptionZh);
  const accentHex = mood ? MOOD_ACCENT_HEX[mood.accent] : CYAN;
  const cardW = Math.min(width - pad * 2, Math.round(680 * unit));
  const cardH = texts.secondaryLine ? Math.round(112 * unit) : Math.round(86 * unit);
  const cardX = (width - cardW) / 2;
  const cardY = bottomAnchor - audioBarH - (wantAudioBar ? Math.round(12 * unit) : 0) - cardH;

  ctx.fillStyle = style === 'cinema' ? 'rgba(5, 8, 17, 0.62)' : 'rgba(5, 8, 17, 0.78)';
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, Math.round(20 * unit));
  ctx.fill();
  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = Math.max(1.2, 1.8 * unit);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const tx = cardX + Math.round(22 * unit);
  const maxTextW = cardW - Math.round(44 * unit);

  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 ${Math.round(19 * unit)}px ${CJK_FONT}`;
  ctx.fillText(texts.headerLine, tx, cardY + Math.round(28 * unit), maxTextW);

  ctx.fillStyle = '#f1f5f9';
  ctx.font = `600 ${Math.round(20 * unit)}px ${CJK_FONT}`;
  ctx.fillText(texts.primaryLine, tx, cardY + Math.round(58 * unit), maxTextW);

  if (texts.secondaryLine) {
    ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
    ctx.font = `600 ${Math.round(14 * unit)}px ${MONO_FONT}`;
    ctx.fillText(texts.secondaryLine, tx, cardY + Math.round(88 * unit), maxTextW);
  }
}

export function waitForVideoSeek(
  videoEl: HTMLVideoElement,
  targetSec: number,
  timeoutMs = 2000
): Promise<void> {
  const safeTarget = Math.max(0, targetSec);
  if (Math.abs((videoEl.currentTime || 0) - safeTarget) < 0.04 && videoEl.readyState >= 2) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      videoEl.removeEventListener('seeked', finish);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    videoEl.addEventListener('seeked', finish, { once: true });
    try {
      videoEl.currentTime = safeTarget;
    } catch {
      finish();
    }
  });
}

export async function captureExportPosterPng(
  opts: Omit<CompositeRenderOptions, 'width' | 'height'>
): Promise<Blob> {
  const { width, height } = computeExportDimensions(opts.videoEl.videoWidth, opts.videoEl.videoHeight, 1280);
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('未能建立海報畫布');
  renderExportCompositeFrame(ctx, { ...opts, width, height });
  return await new Promise<Blob>((resolve, reject) => {
    out.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('匯出海報 PNG 失敗'));
      },
      'image/png',
      0.95
    );
  });
}
