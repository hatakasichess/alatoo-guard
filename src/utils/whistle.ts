let activeCtx: AudioContext | null = null;
let stopRequested = false;
let loopTimer: number | null = null;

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

  const dot = 0.14;
  const dash = 0.42;
  const intraGap = 0.12;
  const letterGap = 0.34;
  const cyclePause = 1.1;

  let t = ctx.currentTime + 0.05;

  // S: ...
  for (let i = 0; i < 3; i++) {
    playTone(ctx, t, dot, 3000);
    t += dot + intraGap;
  }
  t += letterGap;

  // O: ---
  for (let i = 0; i < 3; i++) {
    playTone(ctx, t, dash, 3200);
    t += dash + intraGap;
  }
  t += letterGap;

  // S: ...
  for (let i = 0; i < 3; i++) {
    playTone(ctx, t, dot, 3000);
    t += dot + intraGap;
  }

  const cycleDurationMs = (t - ctx.currentTime + cyclePause) * 1000;
  loopTimer = window.setTimeout(() => {
    if (!stopRequested && activeCtx) {
      scheduleSosCycle(activeCtx);
    }
  }, cycleDurationMs);
}

/**
 * Starts a loud 3kHz/3.2kHz SOS Morse rescue whistle using the Web Audio API.
 */
export async function startSosWhistle(): Promise<boolean> {
  stopSosWhistle();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return false;

  stopRequested = false;
  activeCtx = new AudioCtx();
  if (activeCtx.state === 'suspended') {
    await activeCtx.resume();
  }
  scheduleSosCycle(activeCtx);
  return true;
}

export function stopSosWhistle(): void {
  stopRequested = true;
  if (loopTimer !== null) {
    window.clearTimeout(loopTimer);
    loopTimer = null;
  }
  if (activeCtx) {
    const ctx = activeCtx;
    activeCtx = null;
    void ctx.close().catch(() => {});
  }
}
