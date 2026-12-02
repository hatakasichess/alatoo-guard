import { Capacitor } from '@capacitor/core';
import { Torch } from '@capawesome/capacitor-torch';

let torchRunning = false;
let torchTimer: number | null = null;
let activeWebStream: MediaStream | null = null;
let activeWebTrack: MediaStreamTrack | null = null;

async function setLedState(on: boolean): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      if (on) {
        await Torch.enable();
      } else {
        await Torch.disable();
      }
    } catch {
      // ignore hardware toggle errors
    }
    return;
  }

  if (activeWebTrack) {
    try {
      await activeWebTrack.applyConstraints({
        advanced: [{ torch: on } as unknown as MediaTrackConstraintSet]
      });
    } catch {
      // ignore constraint errors
    }
  }
}

async function initHardwareTorch(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      const avail = await Torch.isAvailable();
      return avail.available;
    } catch {
      return false;
    }
  }

  if (!navigator.mediaDevices?.getUserMedia) return false;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } }
    });
    const track = stream.getVideoTracks()[0];
    if (!track) {
      stream.getTracks().forEach((t) => t.stop());
      return false;
    }
    const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
    if (!caps.torch) {
      stream.getTracks().forEach((t) => t.stop());
      return false;
    }
    activeWebStream = stream;
    activeWebTrack = track;
    return true;
  } catch {
    return false;
  }
}

function scheduleSosPattern(): void {
  if (!torchRunning) return;

  // SOS Morse: ... --- ...
  const steps: Array<{ on: boolean; ms: number }> = [
    // S: . . .
    { on: true, ms: 180 },
    { on: false, ms: 160 },
    { on: true, ms: 180 },
    { on: false, ms: 160 },
    { on: true, ms: 180 },
    { on: false, ms: 420 },
    // O: - - -
    { on: true, ms: 520 },
    { on: false, ms: 180 },
    { on: true, ms: 520 },
    { on: false, ms: 180 },
    { on: true, ms: 520 },
    { on: false, ms: 420 },
    // S: . . .
    { on: true, ms: 180 },
    { on: false, ms: 160 },
    { on: true, ms: 180 },
    { on: false, ms: 160 },
    { on: true, ms: 180 },
    { on: false, ms: 1100 }
  ];

  let idx = 0;
  const runNext = () => {
    if (!torchRunning) return;
    const step = steps[idx];
    idx = (idx + 1) % steps.length;
    void setLedState(step.on);
    torchTimer = window.setTimeout(runNext, step.ms);
  };

  runNext();
}

/**
 * Starts a physical rear camera LED SOS Morse beacon on native Android (via @capawesome/capacitor-torch)
 * or Chrome Android PWA (via MediaStreamTrack torch constraint).
 */
export async function startSosTorch(): Promise<'hardware' | 'unsupported'> {
  await stopSosTorch();
  const ok = await initHardwareTorch();
  if (!ok) {
    return 'unsupported';
  }
  torchRunning = true;
  scheduleSosPattern();
  return 'hardware';
}

export async function stopSosTorch(): Promise<void> {
  torchRunning = false;
  if (torchTimer !== null) {
    window.clearTimeout(torchTimer);
    torchTimer = null;
  }
  await setLedState(false);
  if (activeWebStream) {
    activeWebStream.getTracks().forEach((t) => t.stop());
    activeWebStream = null;
    activeWebTrack = null;
  }
}
