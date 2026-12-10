/**
 * The few signal blocks the synthesizer is made of. Our own, not the platforms' (Web Audio's
 * nodes, AVAudioUnit), so web and Mac compute the very same samples (01_docs/audio.md).
 */

/** White noise from a seeded xorshift32: the same sequence on every machine. */
export class Noise {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0 || 1;
  }

  /** -1..1. */
  next(): number {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return this.state / 2_147_483_648 - 1;
  }

  /** 0..1. */
  unit(): number {
    return (this.next() + 1) / 2;
  }
}

/** How much a one-pole smoother moves each sample to follow its target in `seconds`. */
export function smoothing(seconds: number, sampleRate: number): number {
  return seconds <= 0 ? 1 : 1 - Math.exp(-1 / (seconds * sampleRate));
}

/** A decay per sample that leaves 1/1000 (−60 dB) after `seconds`. */
export function decay(seconds: number, sampleRate: number): number {
  return Math.exp(Math.log(0.001) / (seconds * sampleRate));
}

/** A biquad filter (RBJ's cookbook), direct form I; its coefficients set by `lowpass`/`bandpass`. */
export class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  lowpass(frequency: number, q: number, sampleRate: number): void {
    const w = angular(frequency, sampleRate);
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    this.b1 = (1 - cos) / a0;
    this.b0 = this.b1 / 2;
    this.b2 = this.b0;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  /** Peak gain 1 at `frequency`. */
  bandpass(frequency: number, q: number, sampleRate: number): void {
    const w = angular(frequency, sampleRate);
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    this.b0 = alpha / a0;
    this.b1 = 0;
    this.b2 = -this.b0;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  process(x: number): number {
    const y =
      this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** `frequency` in radians per sample, kept below Nyquist. */
function angular(frequency: number, sampleRate: number): number {
  return (2 * Math.PI * Math.min(frequency, sampleRate * 0.45)) / sampleRate;
}
