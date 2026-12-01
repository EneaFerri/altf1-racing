/**
 * Tileable noise for the procedural textures: a port of the macOS app's `ProceduralTextures`
 * (hash, value noise, fractal noise, normal maps from height), so the web draws its surfaces the
 * same way. Pure: no `three`, no DOM.
 */

/** Hash of a lattice point to 0..1 (stable: the same texture every run). */
export function hash(x: number, y: number, seed: number): number {
  let h =
    (Math.imul(x, 374_761_393) + Math.imul(y, 668_265_263) + Math.imul(seed, 1_442_695_041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  h ^= h >>> 16;
  return (h & 0xffffff) / 0xffffff;
}

const wrap = (i: number, period: number): number => ((i % period) + period) % period;

/** Value noise at (u, v) in lattice units, wrapping every `period` cells (tileable). */
export function noise(u: number, v: number, period: number, seed: number): number {
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const fx = u - x0;
  const fy = v - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const xa = wrap(x0, period);
  const xb = wrap(x0 + 1, period);
  const ya = wrap(y0, period);
  const yb = wrap(y0 + 1, period);
  const a = hash(xa, ya, seed);
  const b = hash(xb, ya, seed);
  const c = hash(xa, yb, seed);
  const d = hash(xb, yb, seed);
  const top = a + (b - a) * sx;
  return top + (c + (d - c) * sx - top) * sy;
}

/**
 * Fractal noise in 0..1 at texture coordinates (s, t) in 0..1: `octaves` layers from `period`
 * cells across the texture, each twice as fine and `gain` as strong.
 */
export function fbm(
  s: number,
  t: number,
  period: number,
  octaves: number,
  seed: number,
  gain = 0.5,
): number {
  let sum = 0;
  let amplitude = 1;
  let total = 0;
  let p = period;
  for (let octave = 0; octave < octaves; octave++) {
    sum += noise(s * p, t * p, p, (seed + octave * 31) | 0) * amplitude;
    total += amplitude;
    amplitude *= gain;
    p *= 2;
  }
  return sum / total;
}

/** A field of `size`² values from `value(s, t)` (s, t in 0..1, row by row). */
export function field(size: number, value: (s: number, t: number) => number): Float32Array {
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) out[y * size + x] = value(x / size, y / size);
  }
  return out;
}

/**
 * A tangent-space normal map (RGBA bytes) from a tileable height field of `size`²: its slopes times
 * `strength`, wrapping at the edges. Row 0 is the texture's v = 0, so +y is +v (OpenGL's convention).
 */
export function normalMap(size: number, strength: number, height: Float32Array): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const h = (x: number, y: number): number => height[wrap(y, size) * size + wrap(x, size)]!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const gy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const length = Math.hypot(gx, gy, 1);
      const i = (y * size + x) * 4;
      out[i] = Math.round((-gx / length) * 127.5 + 127.5);
      out[i + 1] = Math.round((-gy / length) * 127.5 + 127.5);
      out[i + 2] = Math.round((1 / length) * 127.5 + 127.5);
      out[i + 3] = 255;
    }
  }
  return out;
}

/** Linear blend from `a` to `b` by `t`, clamped to 0..1. */
export function mix(
  a: readonly number[],
  b: readonly number[],
  t: number,
): [number, number, number] {
  const k = Math.min(1, Math.max(0, t));
  return [a[0]! + (b[0]! - a[0]!) * k, a[1]! + (b[1]! - a[1]!) * k, a[2]! + (b[2]! - a[2]!) * k];
}
