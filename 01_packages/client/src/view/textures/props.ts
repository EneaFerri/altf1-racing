import type { Finish, RunoffPaint } from '../scenery/props/solids';
import { drawPaint } from './grounds';
import { fbm, field, hash, mix, normalMap } from './noise';
import { paint, rgb, surface, type Surface, type SurfaceImage } from './surface';

/**
 * The surfaces of the circuits' props (scenery/props/): the patterns of their finishes and the
 * run-offs painted in bands. Each `draw*` is pure; the Mac's are in `PropsTextures.swift`.
 */

const scaled = (c: readonly number[], k: number): number[] => c.map((v) => v * k);

/** Whether (x, y), from a star's middle in its radii, is inside its five points (one up, +y). */
export function inStar(x: number, y: number): boolean {
  const r = Math.hypot(x, y);
  if (r > 1) return false;
  const tip = (2 * Math.PI) / 5;
  const a = Math.abs(((Math.atan2(x, y) + 10 * tip + tip / 2) % tip) - tip / 2);
  // From a point (radius 1) straight to the notch between two (0.382).
  const [nx, ny] = [Math.sin(tip / 2) * 0.382, Math.cos(tip / 2) * 0.382];
  return r * Math.sin(a) * (1 - ny) < (1 - r * Math.cos(a)) * nx;
}

/** `runoff`'s colour `x` m from the road's edge, `y` m along the lap. */
export function paintAt(runoff: RunoffPaint, x: number, y: number): string {
  const { bands } = runoff;
  const k = bands.findIndex((b) => x < b.to);
  const b = bands[k < 0 ? bands.length - 1 : k]!;
  if (!b.alt || !b.pattern) return b.color;
  const from = k > 0 ? bands[k - 1]!.to : 0;
  const size = b.size ?? 1;
  if (b.pattern === 'stripes') {
    const turn = Math.floor((y + (x - from) * (b.slant ?? 0)) / size + 1000);
    return turn % 2 ? b.alt : b.color;
  }
  // One every `size` m along, in the middle of the band.
  const u = (y / size - Math.floor(y / size) - 0.5) * size;
  const v = x - (from + b.to) / 2;
  const reach = (Math.min(size, b.to - from) / 2) * 0.82;
  const inside =
    b.pattern === 'stars' ? inStar(u / reach, v / reach) : Math.abs(u) + Math.abs(v) < reach;
  return inside ? b.alt : b.color;
}

/** A run-off painted in bands: once across its bands, `repeat` m along. */
export function drawBands(runoff: RunoffPaint, size: number): SurfaceImage {
  const width = runoff.bands[runoff.bands.length - 1]!.to;
  const colours = new Map(
    runoff.bands.flatMap((b) => [b.color, ...(b.alt ? [b.alt] : [])]).map((c) => [c, rgb(c)]),
  );
  return drawPaint(size, 231, (s, t) =>
    colours.get(paintAt(runoff, s * width, t * runoff.repeat))!,
  );
}

/** Seats across one repeat of a crowd. */
export const SEATS = 16;

/** Rows of seats with spectators in `shirts`, a few seats free. One repeat: `SEATS` seats by 4 rows. */
export function drawCrowd(seat: string, shirts: readonly string[], size: number): SurfaceImage {
  const plain = rgb(seat);
  const people = shirts.map(rgb);
  const albedo = paint(size, (_x, _y, s, t) => {
    const [col, row] = [Math.floor(s * SEATS), Math.floor(t * 4)];
    const [u, v] = [(s * SEATS) % 1, (t * 4) % 1];
    const back = scaled(plain, v < 0.12 ? 0.55 : 0.9 + hash(col, row, 241) * 0.2);
    if (hash(col, row, 242) > 0.86) return back;
    const shirt = people[Math.floor(hash(col, row, 243) * people.length)]!;
    const skin = scaled([0.86, 0.66, 0.52], 0.45 + hash(col, row, 244) * 0.6);
    if (Math.hypot((u - 0.5) * 1.1, v - 0.76) < 0.17) {
      return v > 0.8 ? scaled([0.2, 0.16, 0.12], 0.6 + hash(col, row, 245)) : skin;
    }
    if (v > 0.1 && v < 0.6 && Math.abs(u - 0.5) < 0.36) return scaled(shirt, 0.8 + v * 0.4);
    return back;
  });
  return { size, albedo };
}

/**
 * A shop's window, one bay by its height: a frame, a warm light inside, goods standing and hanging
 * in the colours of `goods` before a pale wall.
 */
export function drawVitrine(
  back: string,
  frame: string,
  goods: readonly string[],
  size: number,
): SurfaceImage {
  const [wall, metal] = [rgb(back), rgb(frame)];
  const colours = goods.map(rgb);
  const albedo = paint(size, (_x, _y, s, t) => {
    const bar = Math.min(s, 1 - s) < 0.022 || t < 0.03 || t > 0.965 || Math.abs(t - 0.8) < 0.01;
    if (bar) return metal;
    // Brighter up by the lamps, a soft reflection across the pane.
    const glow = 0.55 + 0.45 * t;
    const shine = Math.max(0, 1 - Math.abs(s * 0.9 + t * 0.35 - 0.62) * 9) * 0.12;
    const lit = (c: readonly number[], k: number): number[] => c.map((v) => v * k * glow + shine);
    // Three rows: on the floor, on a shelf, hung.
    const row = t < 0.4 ? 0 : t < 0.62 ? 1 : 2;
    const [low, high] = [
      [0.03, 0.4],
      [0.42, 0.62],
      [0.64, 0.8],
    ][row]! as [number, number];
    const count = [5, 8, 7][row]!;
    const k = Math.floor(s * count);
    const u = s * count - k - 0.5;
    const v = (t - low) / (high - low);
    const tall = 0.45 + hash(k, row, 311) * 0.45;
    const wide = 0.2 + hash(k, row, 312) * 0.2;
    const inside = row === 2 ? v > 1 - tall : v < tall;
    if (inside && Math.abs(u) < wide && hash(k, row, 313) > 0.18) {
      const c = colours[Math.floor(hash(k, row, 314) * colours.length)]!;
      return lit(c, 0.8 + 0.3 * (1 - Math.abs(u) / wide));
    }
    if (row === 1 && v < 0.05) return lit(metal, 1.2);
    return lit(wall, 0.92);
  });
  return { size, albedo };
}

/** An open grid of diamonds (a gridshell, a lattice tower), see-through between its bars. */
export function drawLattice(color: string, size: number): SurfaceImage {
  const bar = rgb(color);
  const width = Math.max(0.1, 3 / size);
  const albedo = paint(size, (_x, _y, s, t) => {
    const a = (s * 2 + t * 2) % 1;
    const b = (s * 2 - t * 2 + 4) % 1;
    return a < width || b < width ? bar : [0, 0, 0, 0];
  });
  return { size, albedo };
}

/** Cladding panels: thin joints, each panel a shade of its own. */
export function drawPanels(color: string, size: number): SurfaceImage {
  const base = rgb(color);
  const joint = (s: number, t: number): boolean => (s * 2) % 1 < 0.015 || (t * 2) % 1 < 0.015;
  const height = field(size, (s, t) => (joint(s, t) ? 0 : 1));
  const albedo = paint(size, (_x, _y, s, t) =>
    joint(s, t)
      ? scaled(base, 0.5)
      : scaled(base, 0.93 + hash(Math.floor(s * 2), Math.floor(t * 2), 251) * 0.1),
  );
  return { size, albedo, normal: normalMap(size, (1.5 * size) / 256, height) };
}

/** Old brickwork: thin courses half a brick apart, pale mortar, bricks of many shades, weathered. */
export function drawBrick(color: string, size: number): SurfaceImage {
  const base = rgb(color);
  const stains = field(size, (s, t) => fbm(s, t, 4, 4, 281));
  /** 12 bricks by 30 courses a repeat: 25 by 10 cm. */
  const brick = (s: number, t: number): { joint: boolean; tone: number } => {
    const course = Math.floor(t * 30);
    const along = s * 12 + (course % 2) * 0.5;
    const joint = (t * 30) % 1 < 0.16 || along % 1 < 0.06;
    return { joint, tone: hash(Math.floor(along) % 12, course, 283) };
  };
  const albedo = paint(size, (x, y, s, t) => {
    const { joint, tone } = brick(s, t);
    const worn = 0.8 + stains[y * size + x]! * 0.4;
    if (joint) return scaled(mix(base, [0.78, 0.72, 0.62], 0.55), worn);
    return scaled(base, (0.78 + tone * 0.42) * worn);
  });
  const height = field(size, (s, t) => (brick(s, t).joint ? 0 : 1));
  return { size, albedo, normal: normalMap(size, (1.5 * size) / 512, height) };
}

/** Clay pantiles, twelve rows of them down the roof (v) a repeat: round, overlapping, sun-bleached. */
export function drawTiles(color: string, size: number): SurfaceImage {
  const base = rgb(color);
  const moss = field(size, (s, t) => fbm(s, t, 5, 4, 291));
  const round = (s: number): number => Math.sin(((s * 12) % 1) * Math.PI);
  const albedo = paint(size, (x, y, s, t) => {
    const [col, row] = [Math.floor(s * 12), Math.floor(t * 8)];
    const lap = (t * 8) % 1 < 0.1 ? 0.72 : 1;
    const shade = 0.55 + round(s) * 0.45;
    const tone = 0.82 + hash(col, row, 293) * 0.34;
    return scaled(mix(base, [0.45, 0.4, 0.3], moss[y * size + x]! * 0.35), shade * tone * lap);
  });
  return {
    size,
    albedo,
    normal: normalMap(
      size,
      (3 * size) / 512,
      field(size, (s) => round(s)),
    ),
  };
}

/** A facade bay and floor: a wall, a wide window in its frame, a string course. */
export function drawWindows(wall: string, frame: string, size: number): SurfaceImage {
  const [w, f] = [rgb(wall), rgb(frame)];
  const grain = field(size, (s, t) => fbm(s, t, 16, 3, 261));
  const albedo = paint(size, (x, y, s, t) => {
    if (t < 0.05) return scaled(w, 0.8);
    const inside = s > 0.16 && s < 0.84 && t > 0.26 && t < 0.8;
    if (!inside) return scaled(w, 0.94 + grain[y * size + x]! * 0.1);
    if (s < 0.2 || s > 0.8 || t < 0.3 || t > 0.76 || Math.abs(s - 0.5) < 0.015) return f;
    return mix([0.12, 0.17, 0.22], [0.42, 0.52, 0.6], (t - 0.3) * 1.6);
  });
  return { size, albedo };
}

/** A curtain wall in `color`: glass panes between slim mullions, a spandrel at each floor. */
export function drawGlass(color: string, size: number): SurfaceImage {
  const base = rgb(color);
  const albedo = paint(size, (_x, _y, s, t) => {
    if (s < 0.03 || Math.abs(s - 0.5) < 0.015) return scaled(base, 0.55);
    if (t < 0.12) return scaled(base, 0.75);
    return mix(scaled(base, 0.85), [0.8, 0.88, 0.94], t * 0.35);
  });
  return { size, albedo };
}

/** The same at night: eight bays and floors, about `share` of the windows lit. */
export function drawLitWindows(wall: string, share: number, size: number): SurfaceImage {
  const w = scaled(rgb(wall), 0.35);
  const lights = ['#ffd98a', '#fff1c4', '#ffe7a8', '#d8e8ff'].map(rgb);
  const albedo = paint(size, (_x, _y, s, t) => {
    const [col, row] = [Math.floor(s * 8), Math.floor(t * 8)];
    const [u, v] = [(s * 8) % 1, (t * 8) % 1];
    if (u < 0.18 || u > 0.82 || v < 0.25 || v > 0.78) return w;
    if (hash(col, row, 271) > share) return [0.08, 0.11, 0.16];
    return scaled(lights[Math.floor(hash(col, row, 272) * 4)]!, 0.65 + hash(col, row, 273) * 0.35);
  });
  return { size, albedo };
}

/** A video wall: a live picture of cars on a track, plain shapes, a caption bar. */
export function drawScreen(size: number): SurfaceImage {
  const albedo = paint(size, (_x, y, s, t) => {
    const line = y % 4 === 0 ? 0.8 : 1;
    if (t < 0.14) return scaled(s < 0.3 ? [0.85, 0.08, 0.1] : [0.06, 0.07, 0.1], line);
    if (t > 0.62) return scaled(mix([0.55, 0.75, 0.92], [0.25, 0.5, 0.85], t), line);
    const road = Math.abs(s - 0.5 - (0.62 - t) * 0.3) < 0.12 + (0.62 - t) * 0.6;
    for (const [cx, cy, c] of [
      [0.5, 0.42, [0.9, 0.15, 0.1]],
      [0.62, 0.3, [0.1, 0.35, 0.85]],
    ] as const) {
      if (Math.abs(s - cx) < 0.07 && Math.abs(t - cy) < 0.035) return scaled(c, line);
    }
    return scaled(road ? [0.3, 0.3, 0.33] : [0.25, 0.55, 0.22], line);
  });
  return { size, albedo };
}

export const bandsSurface = (key: string, runoff: RunoffPaint, full = 1024): Surface =>
  surface(`bands:${key}`, full, (size) => drawBands(runoff, size));

export const crowdSurface = (seat: string, shirts: readonly string[]): Surface =>
  surface(`crowd:${seat}${shirts.join('')}`, 512, (size) => drawCrowd(seat, shirts, size));

export const brickSurface = (color: string): Surface =>
  surface(`brick:${color}`, 512, (size) => drawBrick(color, size));

export const tilesSurface = (color: string): Surface =>
  surface(`tiles:${color}`, 512, (size) => drawTiles(color, size));

/** The surface of a finish's pattern; null: a plain colour (or the shared concrete). */
export function finishSurface(f: Finish): Surface | null {
  const { color } = f;
  switch (f.pattern) {
    case 'crowd':
      return crowdSurface(color, f.shirts ?? ['#ffffff']);
    case 'lattice':
      return surface(`lattice:${color}`, 256, (size) => drawLattice(color, size));
    case 'panels':
      return surface(`panels:${color}`, 256, (size) => drawPanels(color, size));
    case 'screen':
      return surface('screen', 256, drawScreen);
    case 'brick':
      return brickSurface(color);
    case 'tiles':
      return tilesSurface(color);
    case 'vitrine': {
      const { accent = '#25262a', shirts = [] } = f;
      return surface(`vitrine:${color}${accent}${shirts.join('')}`, 256, (size) =>
        drawVitrine(color, accent, shirts, size),
      );
    }
    case 'windows':
    case 'glass': {
      const { lit } = f;
      if (lit !== undefined) {
        return surface(`lit:${color}${lit}`, 512, (size) => drawLitWindows(color, lit, size));
      }
      return f.pattern === 'glass'
        ? surface(`glass:${color}`, 128, (size) => drawGlass(color, size))
        : surface(`windows:${color}${f.accent}`, 128, (size) =>
            drawWindows(color, f.accent ?? '#ffffff', size),
          );
    }
    default:
      return null;
  }
}
