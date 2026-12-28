import type { MoodAssessment, MoodRibbonSample } from '../types/hud';

export interface CapturedFrame {
  mimeType: 'image/jpeg';
  data: string; // pure base64 without data: prefix
  previewUrl: string; // data URL for thumbnail display
}

export interface CapturedAudio {
  mimeType: string;
  data: string; // pure base64 without data: prefix
  durationSec: number;
}

export interface MultimodalClipResult {
  frames: CapturedFrame[];
  audio: CapturedAudio | null;
}

export function captureResizedFrame(
  videoEl: HTMLVideoElement,
  mirrorX: boolean,
  maxDim = 512,
  quality = 0.78
): CapturedFrame | null {
  if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth === 0 || videoEl.videoHeight === 0) {
    return null;
  }

  const vw = videoEl.videoWidth;
  const vh = videoEl.videoHeight;
  const scale = Math.min(1, maxDim / Math.max(vw, vh));
  const outW = Math.max(64, Math.round(vw * scale));
  const outH = Math.max(64, Math.round(vh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.save();
  if (mirrorX) {
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(videoEl, 0, 0, outW, outH);
  ctx.restore();

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return null;

  return {
    mimeType: 'image/jpeg',
    data: dataUrl.slice(commaIdx + 1),
    previewUrl: dataUrl,
  };
}

function pickSupportedAudioMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return null;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function collectMultimodalClip(opts: {
  videoEl: HTMLVideoElement;
  mirrorX: boolean;
  mediaStream: MediaStream | null;
  durationMs?: number;
  frameCount?: number;
  signal?: AbortSignal;
  onProgress?: (progress: number, remainingSec: number, hasAudio: boolean) => void;
}): Promise<MultimodalClipResult> {
  const {
    videoEl,
    mirrorX,
    mediaStream,
    durationMs = 6000,
    frameCount = 4,
    signal,
    onProgress,
  } = opts;

  const frames: CapturedFrame[] = [];

  // Instant single-frame capture (used when imported clip is paused)
  if (durationMs <= 0 || frameCount <= 1) {
    const single = captureResizedFrame(videoEl, mirrorX);
    if (single) frames.push(single);
    onProgress?.(1, 0, false);
    return { frames, audio: null };
  }

  let audioRecorder: MediaRecorder | null = null;
  const audioChunks: BlobPart[] = [];
  const audioMime = pickSupportedAudioMime();
  let recordingAudio = false;

  // Attempt live compressed audio recording if stream has audio track
  if (mediaStream && audioMime) {
    const audioTracks = mediaStream.getAudioTracks().filter((t) => t.readyState === 'live');
    if (audioTracks.length > 0) {
      try {
        const audioOnlyStream = new MediaStream(audioTracks);
        audioRecorder = new MediaRecorder(audioOnlyStream, {
          mimeType: audioMime,
          audioBitsPerSecond: 32_000,
        });
        audioRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) audioChunks.push(ev.data);
        };
        audioRecorder.start(500);
        recordingAudio = true;
      } catch {
        audioRecorder = null;
        recordingAudio = false;
      }
    }
  }

  const startMs = performance.now();
  const safeFrameCount = Math.max(2, Math.min(4, frameCount));
  const captureAtFractions: number[] = [];
  for (let i = 0; i < safeFrameCount; i += 1) {
    captureAtFractions.push(i / (safeFrameCount - 1));
  }
  let nextFrameIdx = 0;

  // Capture initial frame immediately
  const first = captureResizedFrame(videoEl, mirrorX);
  if (first) frames.push(first);
  nextFrameIdx = 1;

  try {
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (signal?.aborted) {
          reject(new DOMException('Capture cancelled', 'AbortError'));
          return;
        }
        const elapsed = performance.now() - startMs;
        const progress = Math.min(1, elapsed / durationMs);
        const remainingSec = Math.max(0, (durationMs - elapsed) / 1000);

        while (
          nextFrameIdx < captureAtFractions.length &&
          progress >= captureAtFractions[nextFrameIdx]
        ) {
          const shot = captureResizedFrame(videoEl, mirrorX);
          if (shot) frames.push(shot);
          nextFrameIdx += 1;
        }

        onProgress?.(progress, remainingSec, recordingAudio);

        if (elapsed >= durationMs) {
          resolve();
          return;
        }
        window.setTimeout(tick, 180);
      };
      tick();
    });
  } catch (err) {
    if (audioRecorder && audioRecorder.state !== 'inactive') {
      try {
        audioRecorder.stop();
      } catch {
        // ignore
      }
    }
    throw err;
  }

  let audio: CapturedAudio | null = null;
  if (audioRecorder && audioRecorder.state !== 'inactive') {
    await new Promise<void>((resolve) => {
      const r = audioRecorder!;
      r.onstop = () => resolve();
      try {
        r.stop();
      } catch {
        resolve();
      }
    });
    if (audioChunks.length > 0 && audioMime) {
      const blob = new Blob(audioChunks, { type: audioMime });
      if (blob.size > 0 && blob.size <= 1_400_000) {
        const data = await blobToBase64(blob);
        audio = {
          mimeType: audioMime,
          data,
          durationSec: Math.round(durationMs / 100) / 10,
        };
      }
    }
  }

  return {
    frames: frames.slice(0, 4),
    audio,
  };
}

export function summarizeMoodTimeline(
  moodRibbon: MoodRibbonSample[],
  currentMood: MoodAssessment | null
): string {
  const parts: string[] = [];
  if (currentMood) {
    parts.push(
      `目前本機判斷：${currentMood.emoji}${currentMood.labelZh}（${currentMood.familyLabelZh}，${currentMood.confidence}%）${currentMood.changeTag ? `｜動態：${currentMood.changeTag}` : ''}`
    );
  }
  if (moodRibbon.length > 0) {
    const seq: string[] = [];
    for (const s of moodRibbon) {
      const tag = `${s.emoji}${s.labelZh}`;
      if (seq[seq.length - 1] !== tag) seq.push(tag);
    }
    if (seq.length > 0) {
      parts.push(`最近 15 秒情緒變化：${seq.slice(-6).join(' → ')}`);
    }
  }
  return parts.join('；');
}
