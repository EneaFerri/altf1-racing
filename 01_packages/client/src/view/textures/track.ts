import { fbm, field, hash, mix, noise, normalMap } from './noise';
import { paint, rgb, surface, type Surface, type SurfaceImage } from './surface';

/**
 * The track's surfaces, after the macOS app's (`ProceduralTextures.swift`): asphalt, gravel,
 * kerbs, the barriers and the start line. Colours set for the web's lights (01_docs/themes.md).
 * Each `draw*` is pure (`size`: pixels across); the exports below are the cached textures.
 */

/** How light the race asphalt is on average (`drawAsphalt`): a tarmac of its own colour is as grainy. */
const ASPHALT_TONE = 0.3;

/**
 * Race asphalt: dark aggregate with light stones, fine bumps, smoother patches; or a tarmac of
 * `color` (Monaco's red pit lane). One repeat: 8 m.
 */
export function drawAsphalt(size: number, color?: string): SurfaceImage {
  const tint = color ? rgb(color).map((c) => c / ASPHALT_TONE) : [1, 1, 1.02];
  const grain = field(size, (s, t) => fbm(s, t, 64, 4, 11));
  const stones = field(size, (s, t) => {
    const n = noise(s * 420, t * 420, 420, 7);
    return n > 0.86 ? (n - 0.86) / 0.14 : 0;
  });
  const patches = field(size, (s, t) => fbm(s, t, 4, 3, 3));
  const albedo = paint(size, (x, y) => {
    const i = y * size + x;
    const lit = 0.25 + grain[i]! * 0.08 + (patches[i]! - 0.5) * 0.06 + stones[i]! * 0.2;
    return [lit * tint[0]!, lit * tint[1]!, lit * tint[2]!];
  });
  const height = grain.map((g, i) => g * 0.7 + stones[i]! * 0.6);
  return { size, albedo, normal: normalMap(size, (6 * size) / 1024, height) };
}

/** Gravel trap: rounded beige pebbles. One repeat: 5 m. */
export function drawGravel(size: number): SurfaceImage {
  const pebbles = field(size, (s, t) => fbm(s, t, 96, 2, 31, 0.35) ** 1.6);
  const albedo = paint(size, (x, y, s, t) => {
    const tint = noise(s * 96, t * 96, 96, 32);
    return mix(
      [0.55, 0.48, 0.34],
      [0.9, 0.82, 0.62],
      pebbles[y * size + x]! * 1.3 + (tint - 0.5) * 0.4,
    );
  });
  return { size, albedo, normal: normalMap(size, (10 * size) / 1024, pebbles) };
}

/** Kerb: two colour blocks along the track (v: one repeat = two blocks), worn, ridged across. */
export function drawKerb(colors: readonly string[], size: number): SurfaceImage {
  const blocks = colors.map(rgb);
  const wear = field(size, (s, t) => fbm(s, t, 16, 4, 41));
  const albedo = paint(size, (x, y) => {
    const c = blocks[Math.min(blocks.length - 1, Math.floor((y * blocks.length) / size))]!;
    const k = 0.92 + (wear[y * size + x]! - 0.5) * 0.18;
    return [c[0] * k, c[1] * k, c[2] * k];
  });
  const ridges = field(
    size,
    (s, t) => (0.5 + 0.5 * Math.cos(s * Math.PI * 12)) * 0.6 + fbm(s, t, 32, 2, 42) * 0.2,
  );
  return { size, albedo, normal: normalMap(size, (3 * size) / 512, ridges) };
}

/** The two beams of a guard rail's double wave, as shares of its height (v, from the foot). */
const ARMCO_BEAM = [0.47, 0.9] as const;
/** The post at the start of each repeat, as a share of it. */
const ARMCO_POST = 0.05;

/** The beam's lightness: galvanised steel, or painted white. */
const STEEL = 0.66;
const WHITE = 0.86;

/**
 * Galvanised steel guard rail on posts (`tone`: painted lighter), see-through above and below it (alpha: draw with
 * `alphaTest`): the beam's double wave brushed along it, a post every repeat. One repeat: 2.5 m.
 */
export function drawArmco(size: number, tone = STEEL): SurfaceImage {
  const brushed = field(size, (s, t) => fbm(s * 0.05, t, 128, 3, 51));
  const [from, to] = ARMCO_BEAM;
  // The wave across the beam: two ridges, the light on their tops.
  const wave = (t: number): number => Math.cos(((t - from) / (to - from)) * Math.PI * 4);
  const albedo = paint(size, (x, y, s, t) => {
    if (t >= from && t <= to) {
      const c = tone + wave(t) * 0.1 + brushed[y * size + x]! * 0.12;
      return [c, c, c * 1.03];
    }
    if (s < ARMCO_POST && t < from) return [0.3, 0.31, 0.33];
    return [0, 0, 0, 0];
  });
  const height = field(size, (_s, t) => (t >= from && t <= to ? 0.5 + 0.5 * wave(t) : 0));
  return { size, albedo, normal: normalMap(size, (4 * size) / 512, height) };
}

/**
 * A tyre wall: stacks of black tyres seen side on (one repeat = four stacks, three tyres high),
 * red and white belts round them. One repeat: 3 m along, the wall's height up.
 */
export function drawTyreWall(size: number): SurfaceImage {
  const height = field(size, (s, t) => {
    const cx = ((s * 4) % 1) - 0.5;
    const cy = ((t * 3) % 1) - 0.5;
    const r = Math.sqrt(cx * cx + cy * cy * 0.6);
    return r < 0.48 ? 1 - r : 0.2;
  });
  const albedo = paint(size, (x, y, _s, t) => {
    if (t > 0.63 && t < 0.7) return [0.78, 0.08, 0.06];
    if (t > 0.3 && t < 0.37) return [0.88, 0.88, 0.88];
    const c = 0.05 + height[y * size + x]! * 0.06;
    return [c, c, c];
  });
  return { size, albedo, normal: normalMap(size, (5 * size) / 512, height) };
}

/** Weathered concrete with formwork lines (walls by the stands and the pits). */
export function drawConcrete(size: number): SurfaceImage {
  const grain = field(size, (s, t) => fbm(s, t, 16, 5, 141));
  const albedo = paint(size, (x, y, _s, t) => {
    const line = (t * 4) % 1 < 0.015 ? 0.8 : 1;
    const c = (0.64 + (grain[y * size + x]! - 0.5) * 0.16) * line;
    return [c, c, c * 0.98];
  });
  return { size, albedo, normal: normalMap(size, (2 * size) / 256, grain) };
}

/**
 * A catch fence: steel wire diamonds, see-through between them (draw with `alphaTest`), a post at
 * each repeat's edge and a rail along its top. One repeat: 2 m both ways.
 */
export function drawChainFence(size: number): SurfaceImage {
  // Wires a few pixels wide at any size, so the fence never breaks up in the distance.
  const wire = Math.max(0.07, 3 / size);
  const albedo = paint(size, (_x, _y, s, t) => {
    if (s < 0.025 || t > 0.97) return [0.3, 0.31, 0.33];
    const a = (s * 6 + t * 6) % 1;
    const b = (s * 6 - t * 6 + 12) % 1;
    return a < wire || b < wire ? [0.45, 0.47, 0.5] : [0, 0, 0, 0];
  });
  return { size, albedo };
}

/** The start line: a two-row chequer, eight squares across one repeat. */
export function drawChecker(size: number): SurfaceImage {
  const albedo = paint(size, (x, y) => {
    const dark = (Math.floor((x * 8) / size) + Math.floor((y * 2) / size)) % 2 === 0;
    const c = (dark ? 0.06 : 0.86) + (hash(x >> 2, y >> 2, 71) - 0.5) * 0.04;
    return [c, c, c];
  });
  return { size, albedo };
}

export const asphaltSurface = (color?: string): Surface =>
  surface(`asphalt${color ?? ''}`, 1024, (size) => drawAsphalt(size, color));
export const gravelSurface = (): Surface => surface('gravel', 1024, drawGravel);
export const kerbSurface = (colors: readonly string[]): Surface =>
  surface(`kerb:${colors.join(',')}`, 512, (size) => drawKerb(colors, size));
export const armcoSurface = (): Surface => surface('armco', 512, (size) => drawArmco(size));
export const whiteArmcoSurface = (): Surface =>
  surface('whiteArmco', 512, (size) => drawArmco(size, WHITE));
export const tyreWallSurface = (): Surface => surface('tyreWall', 512, drawTyreWall);
export const concreteSurface = (): Surface => surface('concrete', 256, drawConcrete);
export const chainFenceSurface = (): Surface => surface('chainFence', 256, drawChainFence);
export const checkerSurface = (): Surface => surface('checker', 256, drawChecker);
