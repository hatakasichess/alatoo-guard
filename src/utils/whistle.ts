export interface SosMorseStep {
  index: number;
  group: 'S1' | 'O' | 'S2';
  kind: 'dot' | 'dash';
  startMs: number;
  endMs: number;
  freqHz: number;
}

export const SOS_CYCLE_DURATION_MS = 4200;

/**
 * International Morse SOS timing sequence (··· ——— ···) inside a 4200ms loop.
 */
export const SOS_MORSE_PATTERN: ReadonlyArray<SosMorseStep> = (() => {
  const dot = 140;
  const dash = 420;
  const intraGap = 120;
  const letterGap = 340;
  const steps: SosMorseStep[] = [];
  let t = 0;
  let idx = 0;

  // S (···)
  for (let i = 0; i < 3; i++) {
    steps.push({ index: idx++, group: 'S1', kind: 'dot', startMs: t, endMs: t + dot, freqHz: 3000 });
    t += dot + (i < 2 ? intraGap : letterGap);
  }
  // O (———)
  for (let i = 0; i < 3; i++) {
    steps.push({ index: idx++, group: 'O', kind: 'dash', startMs: t, endMs: t + dash, freqHz: 3200 });
    t += dash + (i < 2 ? intraGap : letterGap);
  }
  // S (···)
  for (let i = 0; i < 3; i++) {
    steps.push({ index: idx++, group: 'S2', kind: 'dot', startMs: t, endMs: t + dot, freqHz: 3000 });
    t += dot + (i < 2 ? intraGap : 0);
  }

  return steps;
})();

export function getActiveMorseStepIndex(cycleOffsetMs: number): number | null {
  const normalized =
    ((cycleOffsetMs % SOS_CYCLE_DURATION_MS) + SOS_CYCLE_DURATION_MS) % SOS_CYCLE_DURATION_MS;
  for (const step of SOS_MORSE_PATTERN) {
    if (normalized >= step.startMs && normalized < step.endMs) {
      return step.index;
    }
  }
  return null;
}

/**
 * Generates an uncompressed 16-bit mono PCM WAV buffer for one full 4200ms SOS cycle.
 * Playing this via `<audio loop>` invokes iOS AVAudioSessionCategoryPlayback, allowing
 * the whistle to sound even when the iPhone hardware Silent switch is enabled.
 */
export function buildSosWhistleWavBytes(sampleRate = 24000): Uint8Array {
  const numSamples = Math.round((sampleRate * SOS_CYCLE_DURATION_MS) / 1000);
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  // Standard RIFF/WAVE PCM header
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  const envelopeSamples = Math.max(1, Math.round(sampleRate * 0.012));

  for (const step of SOS_MORSE_PATTERN) {
    const startSample = Math.round((step.startMs / 1000) * sampleRate);
    const endSample = Math.min(numSamples, Math.round((step.endMs / 1000) * sampleRate));
    const angular = 2 * Math.PI * step.freqHz;

    for (let i = startSample; i < endSample; i++) {
      const localIdx = i - startSample;
      const tailIdx = endSample - 1 - i;
      const env = Math.min(1, localIdx / envelopeSamples, tailIdx / envelopeSamples);
      const t = i / sampleRate;
      // Rich fundamental + 2nd harmonic cuts through wind & river noise on tiny phone speakers
      const sample = (0.82 * Math.sin(angular * t) + 0.18 * Math.sin(angular * 2 * t)) * env;
      const pcm = Math.max(-32767, Math.min(32767, Math.round(sample * 31500)));
      view.setInt16(44 + i * 2, pcm, true);
    }
  }

  return new Uint8Array(buffer);
}

let activeAudio: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let activeCtx: AudioContext | null = null;
let stopRequested = false;
let loopTimer: number | null = null;
let visualTimer: number | null = null;

function enableIosPlaybackAudioSession(): void {
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) {
      nav.audioSession.type = 'playback';
    }
  } catch {
    // Ignore unsupported audioSession environments
  }
}

function playTone(ctx: AudioContext, startTime: number, durationSec: number, freqHz: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(freqHz, startTime);

  gain.gain.setValueAtTime(0.001, startTime);
  gain.gain.exponentialRampToValueAtTime(0.95, startTime + 0.015);
  gain.gain.setValueAtTime(0.95, Math.max(startTime + 0.015, startTime + durationSec - 0.02));
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + durationSec + 0.01);
}

function scheduleSosCycle(ctx: AudioContext): void {
  if (stopRequested) return;

  const base = ctx.currentTime + 0.04;
  for (const step of SOS_MORSE_PATTERN) {
    playTone(ctx, base + step.startMs / 1000, (step.endMs - step.startMs) / 1000, step.freqHz);
  }

  loopTimer = window.setTimeout(() => {
    if (!stopRequested && activeCtx) {
      scheduleSosCycle(activeCtx);
    }
  }, SOS_CYCLE_DURATION_MS);
}

function startMorseVisualTicker(
  startedAtMs: number,
  onStepChange?: (activeIndex: number | null) => void
): void {
  if (!onStepChange) return;
  let lastStep: number | null | undefined = undefined;

  const tick = () => {
    if (stopRequested) return;
    const elapsedMs =
      activeAudio && Number.isFinite(activeAudio.currentTime)
        ? activeAudio.currentTime * 1000
        : (performance.now() - startedAtMs) % SOS_CYCLE_DURATION_MS;
    const nextStep = getActiveMorseStepIndex(elapsedMs);
    if (nextStep !== lastStep) {
      lastStep = nextStep;
      onStepChange(nextStep);
    }
  };

  tick();
  visualTimer = window.setInterval(tick, 45);
}

/**
 * Starts a loud 3kHz/3.2kHz SOS Morse rescue whistle using iOS silent-switch-bypassing
 * `<audio loop>` WAV synthesis with Web Audio API fallback, emitting synchronized Morse steps.
 */
export async function startSosWhistle(
  onStepChange?: (activeIndex: number | null) => void
): Promise<boolean> {
  stopSosWhistle();
  stopRequested = false;
  enableIosPlaybackAudioSession();

  const startedAtMs = performance.now();

  // Primary path: looped PCM WAV in <audio> bypasses iOS hardware Mute/Silent switch
  try {
    const wavBytes = buildSosWhistleWavBytes(24000);
    const blob = new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.loop = true;
    audio.volume = 1.0;
    audio.setAttribute('playsinline', '');
    await audio.play();

    if (stopRequested) {
      audio.pause();
      URL.revokeObjectURL(url);
      return false;
    }

    activeAudio = audio;
    activeAudioUrl = url;
    startMorseVisualTicker(startedAtMs, onStepChange);
    return true;
  } catch {
    if (activeAudioUrl) {
      URL.revokeObjectURL(activeAudioUrl);
      activeAudioUrl = null;
    }
    activeAudio = null;
  }

  // Fallback path: Web Audio API oscillator synthesis
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return false;

  activeCtx = new AudioCtx();
  if (activeCtx.state === 'suspended') {
    await activeCtx.resume();
  }
  scheduleSosCycle(activeCtx);
  startMorseVisualTicker(performance.now(), onStepChange);
  return true;
}

export function stopSosWhistle(): void {
  stopRequested = true;
  if (visualTimer !== null) {
    window.clearInterval(visualTimer);
    visualTimer = null;
  }
  if (loopTimer !== null) {
    window.clearTimeout(loopTimer);
    loopTimer = null;
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.src = '';
    } catch {
      // Ignore cleanup errors
    }
    activeAudio = null;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }
  if (activeCtx) {
    const ctx = activeCtx;
    activeCtx = null;
    void ctx.close().catch(() => {});
  }
}
