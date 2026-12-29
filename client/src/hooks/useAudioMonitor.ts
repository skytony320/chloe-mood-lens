import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioSensitivity, AudioState, AudioTelemetry } from '../types/hud';

const SENSITIVITY_PRESETS: Record<
  AudioSensitivity,
  { vocal: number; peak: number; label: string }
> = {
  high: { vocal: 0.016, peak: 0.085, label: '高靈敏' },
  standard: { vocal: 0.028, peak: 0.125, label: '標準' },
  noisy: { vocal: 0.052, peak: 0.18, label: '抗雜音' },
};

const SILENCE_BANNER_DELAY_SEC = 0.8;
const BAR_COUNT = 16;

// Cache MediaElementAudioSourceNode per HTMLVideoElement so re-loading clips never throws InvalidStateError
const videoSourceNodeCache = new WeakMap<HTMLVideoElement, MediaElementAudioSourceNode>();

function createEmptyTelemetry(banner = 'AUDIO STANDBY'): AudioTelemetry {
  return {
    state: 'STANDBY',
    rms: 0,
    db: -60,
    levelPct: 0,
    silentSeconds: 0,
    statusBanner: banner,
    waveformBars: Array.from({ length: BAR_COUNT }, () => 0.08),
  };
}

export function useAudioMonitor() {
  const [sensitivity, setSensitivity] = useState<AudioSensitivity>('standard');
  const [telemetry, setTelemetry] = useState<AudioTelemetry>(() => createEmptyTelemetry());

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const currentSourceRef = useRef<AudioNode | null>(null);
  const attachedModeRef = useRef<'none' | 'mic' | 'video'>('none');
  const timeDomainRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const freqDomainRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  const lastSoundAtRef = useRef<number>(0);
  const hasHeardSoundRef = useRef<boolean>(false);
  const lastStateRef = useRef<AudioState>('STANDBY');
  const telemetryRef = useRef<AudioTelemetry>(createEmptyTelemetry());
  const sensitivityRef = useRef<AudioSensitivity>('standard');
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    sensitivityRef.current = sensitivity;
  }, [sensitivity]);

  const ensureAudioContext = useCallback(async (): Promise<{
    ctx: AudioContext;
    analyser: AnalyserNode;
  }> => {
    if (!audioCtxRef.current) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.72;
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      mediaDestRef.current = ctx.createMediaStreamDestination();
      timeDomainRef.current = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
      freqDomainRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }
    if (audioCtxRef.current.state === 'suspended') {
      try {
        await audioCtxRef.current.resume();
      } catch (err) {
        console.warn('[AudioMonitor] Failed to resume AudioContext:', err);
      }
    }
    return { ctx: audioCtxRef.current, analyser: analyserRef.current! };
  }, []);

  const disconnectCurrentSource = useCallback(() => {
    const analyser = analyserRef.current;
    const prev = currentSourceRef.current;
    if (prev && analyser) {
      try {
        prev.disconnect(analyser);
      } catch {
        // ignore if already disconnected
      }
    }
    if (attachedModeRef.current === 'video' && analyser) {
      try {
        analyser.disconnect();
      } catch {
        // ignore
      }
    }
    currentSourceRef.current = null;
    attachedModeRef.current = 'none';
  }, []);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const startPolling = useCallback(() => {
    stopPolling();
    lastSoundAtRef.current = performance.now();
    hasHeardSoundRef.current = false;

    pollTimerRef.current = window.setInterval(() => {
      const analyser = analyserRef.current;
      const timeData = timeDomainRef.current;
      const freqData = freqDomainRef.current;
      if (!analyser || !timeData || !freqData || attachedModeRef.current === 'none') {
        return;
      }

      analyser.getFloatTimeDomainData(timeData);
      analyser.getByteFrequencyData(freqData);

      let sumSq = 0;
      for (let i = 0; i < timeData.length; i += 1) {
        const sample = timeData[i];
        sumSq += sample * sample;
      }
      const rms = Math.sqrt(sumSq / timeData.length);
      const db = rms > 0.00001 ? Math.max(-60, 20 * Math.log10(rms)) : -60;
      const levelPct = Math.min(100, Math.round((rms / 0.2) * 100));

      // Compute 16 normalized equalizer bars (focusing on baby vocal frequency bins)
      const bars: number[] = [];
      const usableBins = Math.min(freqData.length, 160);
      const binsPerBar = Math.max(1, Math.floor(usableBins / BAR_COUNT));
      for (let b = 0; b < BAR_COUNT; b += 1) {
        let acc = 0;
        const start = b * binsPerBar;
        for (let j = 0; j < binsPerBar; j += 1) {
          acc += freqData[start + j] ?? 0;
        }
        const avg = acc / binsPerBar / 255;
        bars.push(Math.max(0.08, Math.min(1, avg * 1.35)));
      }

      const now = performance.now();
      const preset = SENSITIVITY_PRESETS[sensitivityRef.current];
      let nextState: AudioState = lastStateRef.current;
      let silentSeconds = 0;
      let statusBanner = telemetryRef.current.statusBanner;

      if (rms >= preset.peak) {
        nextState = 'CRYING_PEAK';
        hasHeardSoundRef.current = true;
        lastSoundAtRef.current = now;
        statusBanner = 'CRYING PEAK';
      } else if (rms >= preset.vocal) {
        nextState = 'VOCALIZING';
        hasHeardSoundRef.current = true;
        lastSoundAtRef.current = now;
        statusBanner = 'VOCALIZING';
      } else {
        silentSeconds = (now - lastSoundAtRef.current) / 1000;
        if (silentSeconds >= SILENCE_BANNER_DELAY_SEC) {
          nextState = 'SILENT';
          statusBanner = `STOPS. SILENT FOR ${silentSeconds.toFixed(1)} SECONDS`;
        } else if (hasHeardSoundRef.current && (lastStateRef.current === 'VOCALIZING' || lastStateRef.current === 'CRYING_PEAK')) {
          // Brief debounce so status doesn't flicker between syllables
          nextState = lastStateRef.current;
        } else {
          nextState = 'STANDBY';
          statusBanner = 'LISTENING...';
        }
      }

      lastStateRef.current = nextState;
      const nextTelemetry: AudioTelemetry = {
        state: nextState,
        rms,
        db,
        levelPct,
        silentSeconds,
        statusBanner,
        waveformBars: bars,
      };
      telemetryRef.current = nextTelemetry;
      setTelemetry(nextTelemetry);
    }, 80);
  }, [stopPolling]);

  const attachMediaStream = useCallback(
    async (stream: MediaStream) => {
      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        disconnectCurrentSource();
        stopPolling();
        const empty = createEmptyTelemetry('MIC UNAVAILABLE');
        telemetryRef.current = empty;
        setTelemetry(empty);
        return;
      }
      const { ctx, analyser } = await ensureAudioContext();
      disconnectCurrentSource();
      const source = ctx.createMediaStreamSource(stream);
      // Do NOT connect mic source to ctx.destination to avoid feedback howl!
      source.connect(analyser);
      currentSourceRef.current = source;
      attachedModeRef.current = 'mic';
      startPolling();
    },
    [disconnectCurrentSource, ensureAudioContext, startPolling, stopPolling]
  );

  const attachVideoElement = useCallback(
    async (videoEl: HTMLVideoElement) => {
      const { ctx, analyser } = await ensureAudioContext();
      disconnectCurrentSource();

      let source = videoSourceNodeCache.get(videoEl);
      if (!source) {
        source = ctx.createMediaElementSource(videoEl);
        videoSourceNodeCache.set(videoEl, source);
      }

      source.connect(analyser);
      analyser.connect(ctx.destination);
      if (mediaDestRef.current) {
        analyser.connect(mediaDestRef.current);
      }
      currentSourceRef.current = source;
      attachedModeRef.current = 'video';
      startPolling();
    },
    [disconnectCurrentSource, ensureAudioContext, startPolling]
  );

  const detach = useCallback(() => {
    stopPolling();
    disconnectCurrentSource();
    const empty = createEmptyTelemetry('AUDIO STANDBY');
    telemetryRef.current = empty;
    lastStateRef.current = 'STANDBY';
    setTelemetry(empty);
  }, [disconnectCurrentSource, stopPolling]);

  const cycleSensitivity = useCallback(() => {
    setSensitivity((prev) => {
      if (prev === 'standard') return 'high';
      if (prev === 'high') return 'noisy';
      return 'standard';
    });
  }, []);

  const resetSilenceTimer = useCallback(() => {
    lastSoundAtRef.current = performance.now();
  }, []);

  const resetMonitorState = useCallback(() => {
    lastSoundAtRef.current = performance.now();
    hasHeardSoundRef.current = false;
    lastStateRef.current = 'STANDBY';
    const fresh = createEmptyTelemetry('LISTENING...');
    telemetryRef.current = fresh;
    setTelemetry(fresh);
  }, []);

  const getCaptureAudioStream = useCallback((): MediaStream | null => {
    return mediaDestRef.current?.stream ?? null;
  }, []);

  useEffect(() => {
    return () => {
      stopPolling();
      disconnectCurrentSource();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [disconnectCurrentSource, stopPolling]);

  return {
    telemetry,
    telemetryRef,
    sensitivity,
    sensitivityLabel: SENSITIVITY_PRESETS[sensitivity].label,
    ensureAudioContext,
    attachMediaStream,
    attachVideoElement,
    detach,
    cycleSensitivity,
    resetSilenceTimer,
    resetMonitorState,
    getCaptureAudioStream,
  };
}
