import { describe, expect, it } from 'vitest';
import {
  SOS_CYCLE_DURATION_MS,
  SOS_MORSE_PATTERN,
  buildSosWhistleWavBytes,
  getActiveMorseStepIndex
} from './whistle';

describe('SOS rescue whistle synthesis and Morse pattern', () => {
  it('defines a valid 9-element SOS sequence (3 dots, 3 dashes, 3 dots) within 4200ms', () => {
    expect(SOS_MORSE_PATTERN).toHaveLength(9);
    expect(SOS_MORSE_PATTERN.slice(0, 3).map((s) => s.kind)).toEqual(['dot', 'dot', 'dot']);
    expect(SOS_MORSE_PATTERN.slice(3, 6).map((s) => s.kind)).toEqual(['dash', 'dash', 'dash']);
    expect(SOS_MORSE_PATTERN.slice(6, 9).map((s) => s.kind)).toEqual(['dot', 'dot', 'dot']);

    const last = SOS_MORSE_PATTERN[SOS_MORSE_PATTERN.length - 1];
    expect(last.endMs).toBeLessThan(SOS_CYCLE_DURATION_MS);

    expect(getActiveMorseStepIndex(10)).toBe(0);
    expect(getActiveMorseStepIndex(SOS_MORSE_PATTERN[3].startMs + 20)).toBe(3);
    expect(getActiveMorseStepIndex(SOS_CYCLE_DURATION_MS - 50)).toBeNull();
  });

  it('builds a valid mono 16-bit PCM WAV buffer with audio energy only inside tone windows', () => {
    const sampleRate = 8000;
    const wav = buildSosWhistleWavBytes(sampleRate);
    const ascii = (start: number, len: number) =>
      String.fromCharCode(...wav.slice(start, start + len));

    expect(ascii(0, 4)).toBe('RIFF');
    expect(ascii(8, 4)).toBe('WAVE');
    expect(ascii(12, 4)).toBe('fmt ');
    expect(ascii(36, 4)).toBe('data');

    const expectedSamples = Math.round((sampleRate * SOS_CYCLE_DURATION_MS) / 1000);
    expect(wav.byteLength).toBe(44 + expectedSamples * 2);

    const view = new DataView(wav.buffer);
    // Midpoint of first dot (70ms) must have strong signal
    const toneSampleIdx = Math.round(0.07 * sampleRate);
    let tonePeak = 0;
    for (let i = toneSampleIdx - 20; i <= toneSampleIdx + 20; i++) {
      tonePeak = Math.max(tonePeak, Math.abs(view.getInt16(44 + i * 2, true)));
    }
    expect(tonePeak).toBeGreaterThan(20000);

    // Silence pause near end of cycle (4000ms) must be zero
    const silentSampleIdx = Math.round(4.0 * sampleRate);
    expect(view.getInt16(44 + silentSampleIdx * 2, true)).toBe(0);
  });
});
