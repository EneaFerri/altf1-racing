/**
 * Profile (real metres) + adaptation (circuits.ts) → the game's TrackDefinition. Pure; used by
 * layout.ts (writes the layout file) and calibrate.ts (tries scales). Steps in README.md.
 */
import {
  buildTrack,
  dot,
  normalize,
  type PointRange,
  type RunoffBand,
  type RunoffStretch,
  sub,
  type Track,
  TRACK_RULES,
  type TrackDefinition,
  type TrackSide,
} from '../../01_packages/shared/src/index.ts';
import { KERB_BAND, type CircuitConfig, type WidthMark } from './circuits.ts';
import type { Point } from './geometry.ts';
import type { CircuitProfile } from './openf1.ts';
import type { RunoffStretchMark } from './runoffs.ts';

/** Target distance between control points (m, game scale). */
const CONTROL_SPACING = 10;
/** Extra room kept beyond the walls' folding radius and between distant sections (m). */
const MARGIN = 2;
/** Sections this close along the lap are neighbours, not "distant" (m; buildTrack tests use 120). */
const NEIGHBOURS = 150;
/** Two neighbouring stations whose directions are more opposite than this (−cos) face each other
 * across a hairpin. */
const HAIRPIN_FACING = 0.7;
/** A hairpin's legs are kept this × both minimum radii apart: room for a round turn between them. */
const HAIRPIN_ROOM = 1.25;
/** Pushing stations apart stops this close to the target distance (m): it approaches it geometrically. */
const CLOSE_ENOUGH = 0.01;
/**
 * Real run-offs (`CircuitConfig.runoffs`): stretches of road are only pushed apart to leave each of
 * them this much of its run-off (m); the barriers of two that run closer stand `RUNOFF_GAP` m apart,
 * both run-offs giving way alike. Stations at least `RUNOFF_LEGS` m apart along the lap (a hairpin's
 * legs) count as two stretches. Widths are written to the nearest `RUNOFF_STEP` m.
 */
const RUNOFF_KEPT = 4;
const RUNOFF_GAP = 1;
const RUNOFF_LEGS = 50;
const RUNOFF_STEP = 0.5;
/** Either side of a crossing (`CircuitConfig.crossing`), its two roads are not pushed apart (real m). */
const CROSSING_REACH = 90;

export interface Generated {
  readonly definition: TrackDefinition;
  /** Game-scale stations after the adaptation, for previews: [x, z]. */
  readonly stations: readonly Point[];
  /** How the game's limits changed the real shape: stations moved > 1 m, rounds per cause. */
  readonly adapted: {
    readonly moved: number;
    readonly radiusRounds: number;
    readonly separationRounds: number;
    readonly foldRounds: number;
  };
}

/**
 * `heights`: each station's real height (m above sea level, `elevationOf`), for a circuit with
 * elevation: on the points as they are, real metres (the track is × `scale` long, so its gradients
 * are a little gentler than the real ones).
 */
export function generate(
  profile: CircuitProfile,
  circuit: CircuitConfig,
  scale: number,
  heights?: readonly number[],
): Generated {
  const n = profile.stations.length;
  const widths = profile.stations.map((_, i) =>
    widthAt(circuit.widths, i * profile.spacing, profile.length),
  );
  const half = widths.map((w) => w / 2);

  let points: Point[] = profile.stations.map(toGame(profile, circuit, scale));
  const original = points;
  const spacing = profile.spacing * scale;

  // Game limits: corners wide enough for the walls not to fold, distant sections kept apart. The
  // run-off narrows on a corner's inside (buildTrack): only the road and the least run-off must fit
  // within the wall's share of the radius.
  const minRadius = half.map(
    (h) => (h + TRACK_RULES.insideRunoffMin + MARGIN) / TRACK_RULES.insideRunoffShare,
  );
  for (const corner of circuit.sharpCorners ?? []) {
    const apex = Math.round(corner.at / profile.spacing);
    const radius = Math.max(minRadius[apex]! + 1, corner.radius ?? 0);
    const span = Math.round(corner.span / profile.spacing);
    points = sharpen(points, apex, span, radius, corner.push ?? 0);
  }
  const apart = Math.round(NEIGHBOURS / spacing);
  const { crossing } = circuit;
  const nearStation = (i: number, metres: number): boolean => {
    const gap = Math.abs(i * profile.spacing - metres) % profile.length;
    return Math.min(gap, profile.length - gap) < CROSSING_REACH;
  };
  /** Stations of the two roads of the crossing, near it: one passes over the other. */
  const cross = (i: number, j: number): boolean =>
    crossing !== undefined &&
    ((nearStation(i, crossing.under) && nearStation(j, crossing.over)) ||
      (nearStation(j, crossing.under) && nearStation(i, crossing.over)));
  /** The real run-off's bands on `side` of each station. */
  const bandsOf = (side: TrackSide): (readonly RunoffBand[])[] =>
    points.map((_, i) => bandsAt(circuit.runoffs[side], i * profile.spacing));
  const real = { left: bandsOf('left'), right: bandsOf('right') };
  const clearance = (i: number, side: TrackSide): number =>
    Math.min(RUNOFF_KEPT, widthOf(real[side][i]!)) + MARGIN;
  let radiusRounds = 0;
  let separationRounds = 0;
  const applyLimits = (): void => {
    for (let round = 0; ; round++) {
      if (round === 500) throw new Error(`${circuit.name}: the game's limits do not converge`);
      const spread = spreadHairpins(points, minRadius, apart);
      const opened = openTightCorners(spread.points, minRadius, spread.spreading);
      const separated = separate(opened.points, half, clearance, apart, cross);
      points = separated.points;
      if (spread.changed || opened.changed) radiusRounds++;
      if (separated.changed) separationRounds++;
      if (!spread.changed && !opened.changed && !separated.changed) break;
    }
  };
  applyLimits();
  // Control points: every `step` stations, so the spline's spacing stays even.
  const step = Math.max(1, Math.round(CONTROL_SPACING / spacing));
  const controls = Array.from({ length: Math.round(n / step) }, (_, k) => k * step);
  const controlAt = (distance: number): number =>
    Math.round(distance / profile.spacing / step) % controls.length;
  const { kerbStretches } = circuit;
  const ranges = (stretches: readonly (readonly [number, number])[]): PointRange[] =>
    stretches.map(([from, to]) => ({ fromPoint: controlAt(from), toPoint: controlAt(to) }));
  const round1 = (v: number): number => Math.round(v * 10) / 10;
  const toDefinition = (stations: readonly Point[]): TrackDefinition => ({
    name: circuit.name,
    minWidth: Math.floor(Math.min(...widths) * 10) / 10,
    runoffWidth: RUNOFF_KEPT,
    ...(circuit.kerbs === 'everywhere' ? { kerbs: 'everywhere' as const } : {}),
    kerbBand: circuit.kerbBand ?? KERB_BAND,
    sectorPoints: profile.sectorStarts.map(controlAt),
    highKerbs: [],
    ...(kerbStretches && {
      kerbStretches: { left: ranges(kerbStretches.left), right: ranges(kerbStretches.right) },
    }),
    ...(crossing && { crossing: crossingPoint(stations, crossing, profile.spacing) }),
    runoffs: runoffStretches(stations, half, real, controls, spacing, cross),
    ...(circuit.gradedRunoffs && { gradedRunoffs: true }),
    ...(circuit.banking && {
      banking: circuit.banking.map((corner) => ({
        fromPoint: controlAt(corner.at - corner.length / 2 + profile.length),
        toPoint: controlAt(corner.at + corner.length / 2),
        inside: corner.inside,
        bottom: corner.bottom,
        top: corner.top,
      })),
    }),
    points: controls.map((i) => ({
      at: { x: round1(stations[i]![0]), z: round1(stations[i]![1]) },
      width: Math.round(widths[i]! * 10) / 10,
      ...(heights ? { height: Math.round(heights[i]! * 100) / 100 } : {}),
    })),
  });

  // The radius check above is approximate: the compiled spline can still fold a wall on the inside
  // of a corner. Build it and open only the corners where that really happens, a little at a time.
  let definition = toDefinition(points);
  let foldRounds = 0;
  for (;;) {
    const folded = foldedStations(buildTrack(definition), spacing, n);
    if (folded.length === 0) break;
    if (++foldRounds === 100) {
      const at = [...new Set(folded.map((i) => Math.round((i * profile.spacing) / 10) * 10))];
      throw new Error(
        `${circuit.name}: walls still fold at ${at.join(', ')} m (real, from the line)`,
      );
    }
    // A folded wall is reported at its nearest sample, which in a hairpin can be on the other leg
    // (Singapore's turn 13): when it lasts, the smoothing reaches further.
    points = smoothAround(points, folded, 4 + 2 * Math.floor(foldRounds / 10));
    definition = toDefinition(points);
  }

  const moved = (i: number): boolean =>
    Math.hypot(points[i]![0] - original[i]![0], points[i]![1] - original[i]![1]) > 1;
  return {
    definition,
    stations: points,
    adapted: {
      moved: points.filter((_, i) => moved(i)).length,
      radiusRounds,
      separationRounds,
      foldRounds,
    },
  };
}

/**
 * The profile's frame (real m, y north) → the game's (x, z): oriented like the owner's PNG (start
 * straight along `lineDirection`), scaled, start line at the origin. Real y points north and the
 * game's -z is "up" seen from above, so z = -y keeps clockwise clockwise.
 */
export function toGame(
  profile: CircuitProfile,
  circuit: CircuitConfig,
  scale: number,
): (p: readonly [number, number]) => Point {
  const [x0, y0] = profile.stations[0]!;
  const [x1, y1] = profile.stations[Math.round(50 / profile.spacing)]!;
  const turn = (circuit.lineDirection * Math.PI) / 180 - Math.atan2(y1 - y0, x1 - x0);
  const cos = Math.cos(turn) * scale;
  const sin = Math.sin(turn) * scale;
  return ([x, y]) => {
    const dx = x - x0;
    const dy = y - y0;
    return [dx * cos - dy * sin, -(dx * sin + dy * cos)];
  };
}

/** The game's (x, z) → the profile's frame (real m, y north): the inverse of `toGame`. */
export function fromGame(
  profile: CircuitProfile,
  circuit: CircuitConfig,
  scale: number,
): (p: readonly [number, number]) => Point {
  const [x0, y0] = profile.stations[0]!;
  const [x1, y1] = profile.stations[Math.round(50 / profile.spacing)]!;
  const turn = (circuit.lineDirection * Math.PI) / 180 - Math.atan2(y1 - y0, x1 - x0);
  const cos = Math.cos(turn) * scale;
  const sin = Math.sin(turn) * scale;
  const k = cos * cos + sin * sin;
  return ([gx, gz]) => {
    const a = gx;
    const b = -gz;
    return [x0 + (a * cos + b * sin) / k, y0 + (-a * sin + b * cos) / k];
  };
}

/**
 * Real width at `distance` from the line: eased between the circuit's width marks (cosine, like
 * buildTrack's widths), wrapping over the line.
 */
export function widthAt(marks: readonly WidthMark[], distance: number, length: number): number {
  const next = marks.findIndex((m) => m.at > distance);
  const b = next === -1 ? marks[0]! : marks[next]!;
  const a =
    next === -1 ? marks[marks.length - 1]! : marks[(next - 1 + marks.length) % marks.length]!;
  const span = (b.at - a.at + length) % length || length;
  const f = ((distance - a.at + length) % length) / span;
  return a.width + ((b.width - a.width) * (1 - Math.cos(Math.PI * f))) / 2;
}

/** Radius of the circle through stations i-2, i, i+2 (Infinity on a straight): over ~10 m, so
 * station noise doesn't count; MARGIN covers the spline's slightly tighter peak. */
function radiusAt(points: readonly Point[], i: number): number {
  const n = points.length;
  const a = points[(i - 2 + n) % n]!;
  const b = points[i]!;
  const c = points[(i + 2) % n]!;
  const ab = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const bc = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
  const area2 = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  return area2 < 1e-9 ? Infinity : (ab * bc * ca) / (2 * area2);
}

/**
 * Rebuilds the corner at station `apex` (a `SharpCorner`): from `span` stations before it to `span`
 * after, the entry leg straight on to the exit leg, joined by an arc of `radius`, the stations
 * spread evenly over the new path. The legs meet `push` m further out than straight on.
 */
function sharpen(
  points: readonly Point[],
  apex: number,
  span: number,
  radius: number,
  push: number,
): Point[] {
  const n = points.length;
  const i0 = (apex - span + n) % n;
  const p0 = points[i0]!;
  const p1 = points[(apex + span) % n]!;
  let d0 = tangentAt(points, i0);
  let d1 = tangentAt(points, (apex + span) % n);
  // Where the legs meet: p0 + t·d0 = p1 − s·d1.
  const cross = d0[0] * d1[1] - d0[1] * d1[0];
  let t = ((p1[0] - p0[0]) * d1[1] - (p1[1] - p0[1]) * d1[0]) / cross;
  let s = (d0[0] * (p1[1] - p0[1]) - d0[1] * (p1[0] - p0[0])) / cross;
  if (push > 0) {
    // Away from the corner's inside: along d0 − d1.
    const out = Math.hypot(d0[0] - d1[0], d0[1] - d1[1]);
    const x = p0[0] + d0[0] * t + ((d0[0] - d1[0]) / out) * push;
    const z = p0[1] + d0[1] * t + ((d0[1] - d1[1]) / out) * push;
    t = Math.hypot(x - p0[0], z - p0[1]);
    s = Math.hypot(p1[0] - x, p1[1] - z);
    d0 = [(x - p0[0]) / t, (z - p0[1]) / t];
    d1 = [(p1[0] - x) / s, (p1[1] - z) / s];
  }
  const turn = Math.acos(Math.max(-1, Math.min(1, d0[0] * d1[0] + d0[1] * d1[1])));
  const leg = radius * Math.tan(turn / 2);
  if (!(t > leg && s > leg)) {
    const m = (v: number): string => v.toFixed(1);
    throw new Error(
      `sharp corner at station ${apex}: its legs (${m(t)}, ${m(s)} m) are shorter than the arc ` +
        `needs (${m(leg)} m): widen its span`,
    );
  }
  const vertex: Point = [p0[0] + d0[0] * t, p0[1] + d0[1] * t];
  const a: Point = [vertex[0] - d0[0] * leg, vertex[1] - d0[1] * leg];
  // The arc's centre, inside the turn; the arc ends `leg` past the vertex on the exit leg.
  const side = Math.sign(cross);
  const centre: Point = [a[0] - d0[1] * side * radius, a[1] + d0[0] * side * radius];
  const start = Math.atan2(a[1] - centre[1], a[0] - centre[0]);
  const path: Point[] = [p0, a];
  for (let k = 1; k <= 16; k++) {
    const angle = start + side * turn * (k / 16);
    path.push([centre[0] + Math.cos(angle) * radius, centre[1] + Math.sin(angle) * radius]);
  }
  path.push(p1);
  // The path's stations, evenly spread along it.
  const lengths = [0];
  for (let k = 1; k < path.length; k++) {
    lengths.push(
      lengths[k - 1]! + Math.hypot(path[k]![0] - path[k - 1]![0], path[k]![1] - path[k - 1]![1]),
    );
  }
  const total = lengths[lengths.length - 1]!;
  const out = [...points];
  for (let k = 1; k < 2 * span; k++) {
    const at = (total * k) / (2 * span);
    const j = lengths.findIndex((l) => l >= at);
    const f = (at - lengths[j - 1]!) / (lengths[j]! - lengths[j - 1]! || 1);
    out[(i0 + k) % n] = [
      path[j - 1]![0] + (path[j]![0] - path[j - 1]![0]) * f,
      path[j - 1]![1] + (path[j]![1] - path[j - 1]![1]) * f,
    ];
  }
  return out;
}

/**
 * Smooths the stations around every corner tighter than its minimum radius (opens it up), except
 * the `skip` ones (a hairpin whose legs are still being spread: smoothing would tighten it).
 */
function openTightCorners(
  points: Point[],
  minRadius: readonly number[],
  skip: ReadonlySet<number>,
) {
  const tight = points
    .map((_, i) => i)
    .filter((i) => !skip.has(i) && radiusAt(points, i) < minRadius[i]!);
  if (tight.length === 0) return { points, changed: false };
  return { points: smoothAround(points, tight), changed: true };
}

/**
 * One smoothing pass over the stations within `reach` (default 4) of each of `centres`: opens a
 * corner up a bit.
 */
function smoothAround(points: readonly Point[], centres: readonly number[], reach = 4): Point[] {
  const n = points.length;
  const out = [...points];
  const touched = new Set<number>();
  for (const i of centres) for (let k = -reach; k <= reach; k++) touched.add((i + k + n) % n);
  for (const i of touched) {
    const a = points[(i - 1 + n) % n]!;
    const c = points[(i + 1) % n]!;
    const p = points[i]!;
    out[i] = [p[0] + 0.5 * ((a[0] + c[0]) / 2 - p[0]), p[1] + 0.5 * ((a[1] + c[1]) / 2 - p[1])];
  }
  return out;
}

/** Stations next to the main loop's wall segments that run against the track (a folded wall). */
function foldedStations(track: Track, spacing: number, n: number): number[] {
  const stations = track.walls
    .filter((w) => w.route < 0)
    .filter((w) => dot(normalize(sub(w.b, w.a)), track.samples[w.sample]!.tangent) <= 0)
    .map((w) => Math.round(track.samples[w.sample]!.distance / spacing) % n);
  return [...new Set(stations)];
}

/** Unit direction of the stations at `i`. */
function tangentAt(points: readonly Point[], i: number): Point {
  const n = points.length;
  const a = points[(i - 1 + n) % n]!;
  const c = points[(i + 1) % n]!;
  const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
  return [(c[0] - a[0]) / len, (c[1] - a[1]) / len];
}

/** Pairs [i, k] of (even) stations i and i + k, k < `apart`, facing each other across a hairpin. */
function hairpinPairs(points: readonly Point[], apart: number): [number, number][] {
  const n = points.length;
  const pairs: [number, number][] = [];
  for (let i = 0; i < n; i += 2) {
    const ti = tangentAt(points, i);
    for (let k = 2; k < apart; k += 2) {
      const tj = tangentAt(points, (i + k) % n);
      if (ti[0] * tj[0] + ti[1] * tj[1] <= -HAIRPIN_FACING) pairs.push([i, k]);
    }
  }
  return pairs;
}

/**
 * Opens hairpins (e.g. Monaco's Grand Hotel): stations facing opposite ways and closer than `apart`
 * along the lap are the two legs of a U-turn; they are pushed apart to HAIRPIN_ROOM × both minimum
 * radii, so the turn between them can be that wide. Smoothing can't do it: it tightens a U-turn.
 * Returns the stations being spread (with the ±4 that smoothing would touch).
 */
function spreadHairpins(points: Point[], minRadius: readonly number[], apart: number) {
  const n = points.length;
  const shift = points.map((): [number, number] => [0, 0]);
  const spreading = new Set<number>();
  for (const [i, k] of hairpinPairs(points, apart)) {
    const j = (i + k) % n;
    const dx = points[i]![0] - points[j]![0];
    const dz = points[i]![1] - points[j]![1];
    const d = Math.hypot(dx, dz);
    const need = HAIRPIN_ROOM * (minRadius[i]! + minRadius[j]!);
    if (d >= need - CLOSE_ENOUGH) continue;
    const push = (need - d) / 2 / 4; // a quarter of the gap per round, like separate()
    for (let s = -8; s <= 8; s++) {
      const w = Math.exp(-(s * s) / 18);
      const a = shift[(i + s + n) % n]!;
      const b = shift[(j + s + n) % n]!;
      a[0] += (dx / d) * push * w;
      a[1] += (dz / d) * push * w;
      b[0] -= (dx / d) * push * w;
      b[1] -= (dz / d) * push * w;
    }
    for (let s = i - 4; s <= i + k + 4; s++) spreading.add((s + n) % n);
  }
  if (spreading.size === 0) return { points, changed: false, spreading };
  return {
    points: points.map((p, i): Point => [p[0] + shift[i]![0], p[1] + shift[i]![1]]),
    changed: true,
    spreading,
  };
}

/** Where the crossing's two roads cross (game m, to 0.1), each as its stations' polyline. */
function crossingPoint(
  points: readonly Point[],
  crossing: NonNullable<CircuitConfig['crossing']>,
  spacing: number,
): { x: number; z: number } {
  const n = points.length;
  const reach = Math.round(CROSSING_REACH / spacing);
  const around = (metres: number): number[] =>
    Array.from({ length: 2 * reach }, (_, k) => (Math.round(metres / spacing) - reach + k + n) % n);
  for (const i of around(crossing.under)) {
    for (const j of around(crossing.over)) {
      const [a, b] = [points[i]!, points[(i + 1) % n]!];
      const [c, d] = [points[j]!, points[(j + 1) % n]!];
      const [ux, uz] = [b[0] - a[0], b[1] - a[1]];
      const [vx, vz] = [d[0] - c[0], d[1] - c[1]];
      const det = ux * vz - uz * vx;
      const t = ((c[0] - a[0]) * vz - (c[1] - a[1]) * vx) / det;
      const s = ((c[0] - a[0]) * uz - (c[1] - a[1]) * ux) / det;
      if (t < 0 || t >= 1 || s < 0 || s >= 1) continue;
      return { x: Math.round((a[0] + ux * t) * 10) / 10, z: Math.round((a[1] + uz * t) * 10) / 10 };
    }
  }
  throw new Error(`the roads don't cross at ${crossing.under} and ${crossing.over} m`);
}

/** A side's real run-off `metres` from the line: the bands of the stretch it is in. */
function bandsAt(marks: readonly RunoffStretchMark[], metres: number): readonly RunoffBand[] {
  const mark = marks.findLast((m) => m[0] <= metres) ?? marks[marks.length - 1]!;
  const [, ...bands] = mark;
  return bands.map(([kind, width]) => ({ kind, width }));
}

/** From the road's edge to the barrier (m). */
function widthOf(bands: readonly RunoffBand[]): number {
  return bands.reduce((sum, band) => sum + band.width, 0);
}

/**
 * The real run-offs on the game's `stations`, per side: a stretch from each control point where they
 * change. Where a barrier would stand in another stretch's road or run-off (the game's lap is shorter
 * than the real one, its roads nearer), both give way alike until RUNOFF_GAP m lie between them.
 */
function runoffStretches(
  stations: readonly Point[],
  half: readonly number[],
  real: Readonly<Record<TrackSide, readonly (readonly RunoffBand[])[]>>,
  controls: readonly number[],
  spacing: number,
  cross: (i: number, j: number) => boolean,
): Record<TrackSide, RunoffStretch[]> {
  const n = stations.length;
  const legs = Math.round(RUNOFF_LEGS / spacing);
  const tangents = stations.map((_, i) => tangentAt(stations, i));
  const widths = { left: real.left.map(widthOf), right: real.right.map(widthOf) };
  // (x, z) with x right and z down the page: right of the tangent (tx, tz) is (−tz, tx).
  for (let round = 0, clash = true; clash && round < 200; round++) {
    clash = false;
    for (const side of ['left', 'right'] as const) {
      const sign = side === 'right' ? 1 : -1;
      for (let i = 0; i < n; i++) {
        const [tx, tz] = tangents[i]!;
        const reach = sign * (half[i]! + widths[side][i]!);
        const [x, z] = [stations[i]![0] - tz * reach, stations[i]![1] + tx * reach];
        for (let j = 0; j < n; j++) {
          const gap = Math.min(Math.abs(i - j), n - Math.abs(i - j));
          const dx = x - stations[j]![0];
          const dz = z - stations[j]![1];
          // Far away, the same stretch, or one road over the other.
          if (gap < legs || Math.abs(dx) > 90 || Math.abs(dz) > 90 || cross(i, j)) continue;
          const [ux, uz] = tangents[j]!;
          if (Math.abs(dx * ux + dz * uz) > spacing) continue;
          const lateral = dz * ux - dx * uz;
          const other: TrackSide = lateral >= 0 ? 'right' : 'left';
          if (Math.abs(lateral) >= half[j]! + widths[other][j]! + RUNOFF_GAP) continue;
          clash = true;
          widths[side][i]! *= 0.95;
          widths[other][j]! *= 0.95;
          break;
        }
      }
    }
  }
  const step = (width: number): number =>
    Math.max(1, Math.round(width / RUNOFF_STEP) * RUNOFF_STEP);
  const compile = (side: TrackSide): RunoffStretch[] => {
    const all = controls.map((station, fromPoint): RunoffStretch => {
      // The least room of the stations up to the next control point.
      const next = controls[fromPoint + 1] ?? n;
      const own = real[side][station]!;
      const most = Math.min(
        ...widths[side]
          .slice(station, next)
          .map((w, k) => (w < widthOf(real[side][station + k]!) ? w : Infinity)),
      );
      return { fromPoint, bands: most < widthOf(own) ? cut(own, step(most)) : own };
    });
    const same = (a: RunoffStretch, b: RunoffStretch): boolean =>
      JSON.stringify(a.bands) === JSON.stringify(b.bands);
    return all.filter((stretch, k) => k === 0 || !same(stretch, all[k - 1]!));
  };
  return { left: compile('left'), right: compile('right') };
}

/** `bands` up to `width` m from the road's edge. */
function cut(bands: readonly RunoffBand[], width: number): readonly RunoffBand[] {
  let left = width;
  return bands.flatMap((band) => {
    const own = Math.min(band.width, left);
    left -= own;
    return own > 0 ? [{ kind: band.kind, width: own }] : [];
  });
}

/**
 * Pushes apart distant sections closer than both half-widths plus both run-offs (`clearance` of a
 * station on its side towards the other; e.g. where the real track crosses at another height), moving
 * a smooth stretch of each; not the pairs that `cross` (the crossing's two roads, one over the other).
 */
function separate(
  points: Point[],
  half: readonly number[],
  clearance: (i: number, side: TrackSide) => number,
  apart: number,
  cross: (i: number, j: number) => boolean,
) {
  const n = points.length;
  const shift = points.map((): [number, number] => [0, 0]);
  /** The side of station `i` that (dx, dz) from it points to. */
  const towards = (i: number, dx: number, dz: number): TrackSide => {
    const [tx, tz] = tangentAt(points, i);
    return dz * tx - dx * tz >= 0 ? 'right' : 'left';
  };
  let changed = false;
  for (let i = 0; i < n; i += 2) {
    for (let j = i + apart; j < n; j += 2) {
      if (n - (j - i) < apart) break;
      const dx = points[i]![0] - points[j]![0];
      const dz = points[i]![1] - points[j]![1];
      const d = Math.hypot(dx, dz);
      if (d > 120) continue;
      const own = clearance(i, towards(i, -dx, -dz)) + clearance(j, towards(j, dx, dz));
      const need = half[i]! + half[j]! + own;
      if (d >= need - CLOSE_ENOUGH || cross(i, j)) continue;
      changed = true;
      const push = (need - d) / 2 / 4; // a quarter of the gap per round: converges smoothly
      const ux = dx / d;
      const uz = dz / d;
      for (let k = -8; k <= 8; k++) {
        const w = Math.exp(-(k * k) / 18);
        const a = shift[(i + k + n) % n]!;
        const b = shift[(j + k + n) % n]!;
        a[0] += ux * push * w;
        a[1] += uz * push * w;
        b[0] -= ux * push * w;
        b[1] -= uz * push * w;
      }
    }
  }
  if (!changed) return { points, changed };
  return {
    points: points.map((p, i): Point => [p[0] + shift[i]![0], p[1] + shift[i]![1]]),
    changed,
  };
}
