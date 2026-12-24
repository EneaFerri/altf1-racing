import { fbm, field, hash, mix, normalMap } from './noise';
import { paint, rgb, surface, type Surface, type SurfaceImage } from './surface';

/**
 * The ground round the circuits and the run-offs painted on it, after the macOS app's
 * (`ProceduralTextures.swift`, `SceneryTextures.swift`). Colours set for the web's lights.
 * Each `draw*` is pure (`size`: pixels across); the exports below are the cached textures.
 */

/** A grass's two tones: its darker and lighter patches. */
const GRASS = {
  /** A park's green lawns (Monza, Mexico City, Singapore, São Paulo, Spa). */
  park: { dark: rgb('#3d7a2c'), light: rgb('#68a648') },
  /** Dry Mediterranean grass, straw and olive, ochre earth showing (Barcelona). */
  dry: { dark: rgb('#8f8a4a'), light: rgb('#c4b371') },
} as const;

export type GrassKind = keyof typeof GRASS;

/** Grass: blades and lighter and darker patches. */
export function drawGrass(kind: GrassKind, size: number): SurfaceImage {
  const { dark, light } = GRASS[kind];
  const blades = field(size, (s, t) => fbm(s, t, 128, 3, 21));
  const albedo = paint(size, (x, y, s, t) => {
    const patches = fbm(s, t, 6, 4, 22);
    return mix(dark, light, patches * 1.2 - 0.1 + (blades[y * size + x]! - 0.5) * 0.6);
  });
  return { size, albedo, normal: normalMap(size, (4 * size) / 1024, blades) };
}

/** Grass in a circuit's own two tones (its props' `grass`). */
export function drawTonedGrass(dark: string, light: string, size: number): SurfaceImage {
  const [a, b] = [rgb(dark), rgb(light)];
  const blades = field(size, (s, t) => fbm(s, t, 128, 3, 21));
  const albedo = paint(size, (x, y, s, t) => {
    const patches = fbm(s, t, 6, 4, 22);
    return mix(a, b, patches * 1.2 - 0.1 + (blades[y * size + x]! - 0.5) * 0.6);
  });
  return { size, albedo, normal: normalMap(size, (4 * size) / 1024, blades) };
}

/** An English lawn mown in stripes (Silverstone): two greens, half the texture each (u). */
export function drawMownGrass(size: number): SurfaceImage {
  const blades = field(size, (s, t) => fbm(s, t, 64, 3, 161));
  const base = rgb('#579a3e');
  const albedo = paint(size, (x, y, s) => {
    const k = (s < 0.5 ? 1.1 : 0.9) + (blades[y * size + x]! - 0.5) * 0.25;
    return [base[0] * k, base[1] * k, base[2] * k];
  });
  return { size, albedo, normal: normalMap(size, (2 * size) / 512, blades) };
}

/** The desert (Lusail): pale golden sand rippled by the wind, a few darker stones. */
export function drawSand(size: number): SurfaceImage {
  const grain = field(size, (s, t) => fbm(s, t, 32, 5, 181));
  const ripples = field(
    size,
    (s, t) => 0.5 + 0.5 * Math.sin((t * 14 + fbm(s, t, 4, 2, 182) * 1.5) * Math.PI * 2),
  );
  const albedo = paint(size, (x, y) => {
    const i = y * size + x;
    let k = (0.9 + grain[i]! * 0.18) * (0.96 + ripples[i]! * 0.06);
    if (hash(Math.floor(x / 3), Math.floor(y / 3), 183) > 0.995) k *= 0.6;
    return [0.85 * k, 0.75 * k, 0.56 * k];
  });
  const height = grain.map((g, i) => g * 0.6 + ripples[i]! * 0.4);
  return { size, albedo, normal: normalMap(size, (1.5 * size) / 512, height) };
}

/** Stone paving (the street circuits' towns): slabs in staggered rows, joints, worn pale stone. */
export function drawPaving(size: number): SurfaceImage {
  const grain = field(size, (s, t) => fbm(s, t, 32, 4, 111));
  const slab = (s: number, t: number): { joint: boolean; tone: number } => {
    const row = Math.floor(t * 6);
    const shifted = s * 4 + (row % 2 === 0 ? 0 : 0.5);
    const u = shifted % 1;
    const v = (t * 6) % 1;
    return { joint: u < 0.03 || v < 0.05, tone: hash(Math.floor(shifted) % 4, row, 5) };
  };
  const albedo = paint(size, (x, y, s, t) => {
    const { joint, tone } = slab(s, t);
    const k = (0.88 + tone * 0.16 + (grain[y * size + x]! - 0.5) * 0.15) * (joint ? 0.7 : 1);
    return [0.8 * k, 0.77 * k, 0.7 * k];
  });
  const height = field(
    size,
    (s, t) =>
      (slab(s, t).joint ? 0 : 0.8) +
      grain[Math.floor(t * size) * size + Math.floor(s * size)]! * 0.2,
  );
  return { size, albedo, normal: normalMap(size, (4 * size) / 512, height) };
}

/**
 * Paint on a run-off's asphalt, once across (s: from the road's edge) by one repeat along (t):
 * `colour(s, t)`, the asphalt's grain under it and the paint worn through by the tyres, most by
 * the kerb.
 */
export function drawPaint(
  size: number,
  seed: number,
  colour: (s: number, t: number) => readonly number[],
): SurfaceImage {
  const asphalt = [0.28, 0.28, 0.29];
  const grain = field(size, (s, t) => fbm(s, t, 64, 5, seed));
  const albedo = paint(size, (x, y, s, t) => {
    const g = grain[y * size + x]!;
    const worn = Math.min(
      0.6,
      Math.max(0, fbm(s, t, 8, 4, seed + 1) - 0.62) * 2.5 * (s < 0.3 ? 1 : 0.4),
    );
    const c = colour(s, t);
    const k = 0.9 + g * 0.16;
    return mix([c[0]! * k, c[1]! * k, c[2]! * k], asphalt, worn);
  });
  return { size, albedo, normal: normalMap(size, (1.2 * size) / 1024, grain) };
}

/** The first colour whose band (up to its share across) holds `s`. */
const band = (
  bands: readonly (readonly [number, readonly number[]])[],
  s: number,
): readonly number[] => (bands.find(([to]) => s < to) ?? bands[bands.length - 1]!)[1];

/**
 * Lusail's painted run-off (after the owner's photo), across its width: Qatar's maroon by the
 * kerb, an orange line, a band of Sadu diamonds (a smaller one inside each, pale rims) on pale
 * sand-coloured paint, that paint out to its edge. No lettering, no sponsor. One repeat: 20 m.
 */
export function drawLusailRunoff(size: number): SurfaceImage {
  const colors = ['#2f5fb0', '#3aa655', '#6a3fa0', '#c0392b', '#39b6c8'].map(rgb);
  const maroon = rgb('#8a1c46');
  const orange = rgb('#e8692a');
  const pale = rgb('#d6c19c');
  return drawPaint(size, 191, (s, t) => {
    let c: readonly number[] = s < 0.45 ? maroon : s < 0.475 ? orange : s < 0.5 ? maroon : pale;
    if (s >= 0.5 && s < 0.78) {
      // Three diamonds a repeat, tip to tip.
      const k = Math.floor(t * 3);
      const d = Math.abs(s - 0.64) / 0.13 + Math.abs(t * 3 - k - 0.5) / 0.5;
      if (d < 1) c = colors[(k * 2) % colors.length]!;
      if (d < 0.5) c = colors[(k * 2 + 3) % colors.length]!;
      if (Math.abs(d - 1) < 0.03 || Math.abs(d - 0.5) < 0.03) c = [0.92, 0.9, 0.86];
    }
    return c;
  });
}

/**
 * Spa's painted run-off (after the owner's photo of Eau Rouge), across its width: Belgium's
 * colours in bands, red, yellow and red again, thin white lines between them, then the run-off's
 * dark asphalt. One repeat: 10 m.
 */
export function drawSpaRunoff(size: number): SurfaceImage {
  const [red, yellow, white] = [rgb('#c8231b'), rgb('#f0c419'), rgb('#eeeeee')];
  const bands = [
    [0.2, red],
    [0.23, white],
    [0.43, yellow],
    [0.46, white],
    [0.62, red],
    [1, rgb('#4b4c50')],
  ] as const;
  return drawPaint(size, 193, (s) => band(bands, s));
}

/**
 * Silverstone's painted strip by the kerb (after the owner's photos), across its width: a teal
 * strip painted in paler stripes, a white line, a blue band, a white line at its outer edge.
 * One repeat: 10 m.
 */
export function drawSilverstoneRunoff(size: number): SurfaceImage {
  const white = rgb('#eeeeee');
  const paleTeal = rgb('#3cb8a0');
  const bands = [
    [0.42, rgb('#1b9a86')],
    [0.47, white],
    [0.92, rgb('#2a5caa')],
    [1, white],
  ] as const;
  return drawPaint(size, 197, (s, t) =>
    s < 0.42 && Math.floor(t * 8) % 2 === 0 ? paleTeal : band(bands, s),
  );
}

/** Miami's run-off: the metres across and along one repeat. */
const MIAMI_RUNOFF = { across: 20, along: 20 } as const;

/**
 * Miami's painted run-off (after the owner's photos), out to the barrier: the bright turquoise of
 * the corners, palm fronds painted on it in a deeper teal as the shadows of palms, one palm a
 * repeat. No lettering. One repeat: 20 m, along and across.
 */
export function drawMiamiRunoff(size: number): SurfaceImage {
  const turquoise = rgb('#27c3c9');
  const shadow = rgb('#138e9e');
  const { across, along } = MIAMI_RUNOFF;
  // The palm's crown (m: across from the road's edge, along the repeat).
  const crown = { x: across / 2 + 0.5, y: along / 2, radius: 9 };
  const fronds = 11;
  return drawPaint(size, 199, (s, t) => {
    const x = s * across - crown.x;
    // Its shadow wraps round the repeat's ends.
    const y = ((t * along - crown.y + along * 1.5) % along) - along / 2;
    const r = Math.hypot(x, y) / crown.radius;
    if (r > 1 || r < 0.04) return turquoise;
    const angle = Math.atan2(y, x);
    for (let k = 0; k < fronds; k++) {
      // Each frond bends a little as it reaches out; leaflets along it.
      const direction = (k / fronds) * Math.PI * 2 + 0.3 * hash(k, 0, 198) + 0.25 * r;
      const off = Math.abs(((angle - direction + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const width =
        0.2 * Math.sin(Math.PI * Math.min(1, r * 1.1)) * (0.55 + 0.45 * Math.abs(Math.sin(r * 22)));
      if (off < width + 0.015 / r) return shadow;
    }
    return turquoise;
  });
}

export const grassSurface = (kind: GrassKind): Surface =>
  surface(`grass:${kind}`, 1024, (size) => drawGrass(kind, size));
export const tonedGrassSurface = (dark: string, light: string): Surface =>
  surface(`grass:${dark}${light}`, 1024, (size) => drawTonedGrass(dark, light, size));
export const mownGrassSurface = (): Surface => surface('mownGrass', 512, drawMownGrass);
export const sandSurface = (): Surface => surface('sand', 512, drawSand);
export const pavingSurface = (): Surface => surface('paving', 512, drawPaving);
export const lusailRunoffSurface = (): Surface => surface('lusailRunoff', 1024, drawLusailRunoff);
export const spaRunoffSurface = (): Surface => surface('spaRunoff', 1024, drawSpaRunoff);
export const silverstoneRunoffSurface = (): Surface =>
  surface('silverstoneRunoff', 1024, drawSilverstoneRunoff);
export const miamiRunoffSurface = (): Surface => surface('miamiRunoff', 1024, drawMiamiRunoff);
