import { describe, expect, it } from 'vitest';
import { SILENT_CUES, type SoundCues } from './cues';
import { AUDIO_PARAMS } from './params';
import { CarSynth } from './synth';

const SAMPLE_RATE = 48_000;

/** RMS of the second half of `seconds` rendered with `cues`. */
function loudness(cues: Partial<SoundCues>, seconds = 0.5, seed = 1): number {
  const synth = new CarSynth(SAMPLE_RATE, AUDIO_PARAMS, seed);
  synth.set({ ...SILENT_CUES, ...cues });
  const out = new Float32Array(SAMPLE_RATE * seconds);
  synth.render(out);
  const half = out.subarray(out.length / 2);
  return Math.sqrt(half.reduce((sum, x) => sum + x * x, 0) / half.length);
}

describe('CarSynth', () => {
  it('is silent with no car', () => {
    expect(loudness({})).toBe(0);
  });

  it('is louder at full throttle and high revs than idling', () => {
    const idle = loudness({ running: true, rpm: 4_000, load: 0 });
    const full = loudness({ running: true, rpm: 12_000, load: 1 });
    expect(idle).toBeGreaterThan(0.01);
    expect(full).toBeGreaterThan(idle * 2);
  });

  it('sounds the tyres, the ground and the crashes', () => {
    const engine = loudness({ running: true, rpm: 4_000 });
    const squeal = loudness({ running: true, rpm: 4_000, squeal: 1 });
    const scrub = loudness({ running: true, rpm: 4_000, scrub: 1 });
    expect(squeal).toBeGreaterThan(engine * 1.5);
    expect(scrub).toBeGreaterThan(engine * 1.05);
    expect(scrub).toBeLessThan(squeal);
    expect(loudness({ gravel: 1, speed: 30 })).toBeGreaterThan(0.02);
    expect(loudness({ grass: 1, speed: 30 })).toBeGreaterThan(0.02);
    expect(loudness({ kerb: 1, speed: 40 })).toBeGreaterThan(0.02);
    expect(loudness({ impacts: [{ level: 1, wall: false }] }, 0.2)).toBeGreaterThan(0.01);
  });

  it('is deterministic: the same cues give the same samples', () => {
    const render = (): Float32Array => {
      const synth = new CarSynth(SAMPLE_RATE);
      synth.set({ ...SILENT_CUES, running: true, rpm: 10_000, load: 1, squeal: 0.5 });
      const out = new Float32Array(4_096);
      synth.render(out);
      return out;
    };
    expect(render()).toEqual(render());
  });

  it('never clips and follows the volume', () => {
    const synth = new CarSynth(SAMPLE_RATE);
    synth.set({
      ...SILENT_CUES,
      running: true,
      rpm: 12_500,
      load: 1,
      squeal: 1,
      gravel: 1,
      kerb: 1,
      speed: 90,
      impacts: [
        { level: 1, wall: true },
        { level: 1, wall: false },
      ],
    });
    synth.setVolume(0);
    const out = new Float32Array(SAMPLE_RATE);
    synth.render(out);
    expect(Math.max(...out.map(Math.abs))).toBeLessThanOrEqual(1);
    expect(Math.abs(out.at(-1)!)).toBeLessThan(1e-3);
  });

  it('renders a second of everything at once well within a second (light on the audio thread)', () => {
    const synth = new CarSynth(SAMPLE_RATE);
    synth.set({
      ...SILENT_CUES,
      running: true,
      rpm: 11_000,
      load: 1,
      squeal: 1,
      gravel: 1,
      speed: 60,
    });
    const out = new Float32Array(SAMPLE_RATE);
    const start = Date.now();
    synth.render(out);
    expect(Date.now() - start).toBeLessThan(100);
  });
});
