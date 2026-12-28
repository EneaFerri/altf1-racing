import { TRACK_RULES } from '../config/track';
import { closestPointOnSegment } from '../math/geometry';
import { add, distance, dot, lerp, normalize, scale, sub, type Vec2 } from '../math/vec2';
import type {
  BranchSpan,
  CrossingLevel,
  RunoffBand,
  RunoffKind,
  Surface,
  Track,
  TrackSample,
  TrackSide,
} from './types';

export interface TrackLocation {
  /** The road the point is on: -1 = main loop, else the index in `Track.routes`. */
  readonly route: number;
  /** Segment index on that road (from sample `index` to the next one). */
  readonly index: number;
  /** Closest point on the centreline. */
  readonly point: Vec2;
  /** Driving direction at that point (unit). */
  readonly tangent: Vec2;
  /** Signed distance from the centreline: positive = right of the driving direction (m). */
  readonly lateral: number;
  /** Progress from the start line (m), measured along the main loop (also on a branch). */
  readonly distance: number;
  /** Half of the asphalt width at this point (m). */
  readonly halfWidth: number;
  /** Height of the road's surface under the point (m; 0 on a flat track), its banking included. */
  readonly height: number;
  /** Slope along the driving direction here (+ = uphill; 0 on a flat track). */
  readonly grade: number;
  /** Slope across the road under the point (+ = rising to the right; 0 where it isn't banked). */
  readonly bank: number;
}

/**
 * How far the road's surface `lateral` m right of the centreline at `s` is above it (m): 0 where it
 * isn't banked. The tilt grows across the road (`bankCurve`) and fades to level past its edges.
 */
export function bankRise(s: TrackSample, lateral: number): number {
  if (s.bank === 0 && s.bankCurve === 0) return 0;
  const o = Math.max(-s.halfWidth, Math.min(s.halfWidth, lateral));
  const rise = s.bank * o + (s.bankCurve * o * o) / 2;
  const past = Math.min(TRACK_RULES.bankFade, Math.abs(lateral) - s.halfWidth);
  if (past <= 0) return rise;
  const edge = (s.bank + s.bankCurve * o) * Math.sign(lateral);
  return rise + edge * (past - (past * past) / (2 * TRACK_RULES.bankFade));
}

/** The slope across the road there (rise / run, + = rising to the right): `bankRise`'s own. */
export function bankSlope(s: TrackSample, lateral: number): number {
  if (s.bank === 0 && s.bankCurve === 0) return 0;
  const o = Math.max(-s.halfWidth, Math.min(s.halfWidth, lateral));
  const past = Math.max(0, Math.abs(lateral) - s.halfWidth);
  return (s.bank + s.bankCurve * o) * Math.max(0, 1 - past / TRACK_RULES.bankFade);
}

/** Height of the road's surface at sample `s`, `lateral` m right of the centreline (m). */
export function surfaceHeight(s: TrackSample, lateral: number): number {
  return s.height + bankRise(s, lateral);
}

/**
 * Where `p` is on the track: the closest centreline point of the road it is most inside (main
 * loop, or a branch: see `Track.routes`), with progress measured along the main loop. On the main
 * loop's asphalt the pit lane never wins: where they meet, the track is the track.
 */
export function locateOnTrack(track: Track, p: Vec2): TrackLocation {
  const main = locateOnLoop(track, p);
  const onMainAsphalt = Math.abs(main.lateral) <= main.halfWidth;
  let best = main;
  track.routes.forEach((road, route) => {
    if (road.pit && onMainAsphalt) return;
    const loc = locateOnLoop(road, p);
    const branch = road.branch!;
    if (loc.distance < branch.from || loc.distance > branch.to) return;
    if (Math.abs(loc.lateral) - loc.halfWidth < Math.abs(best.lateral) - best.halfWidth) {
      best = { ...loc, route, distance: routeProgress(branch, loc.distance) };
    }
  });
  return best;
}

/**
 * Main-loop progress of distance `d` along a route: the same as the main loop's before its branch
 * (from `start`), linear across it, offset after it; wrapped over the line (the pit lane crosses it).
 */
export function routeProgress(span: BranchSpan, d: number): number {
  const wrap = (x: number): number => ((x % span.mainLength) + span.mainLength) % span.mainLength;
  if (d <= span.from) return wrap(span.start + d);
  if (d >= span.to) return wrap(d - span.to + span.mainTo);
  const mainSpan = wrap(span.mainTo - span.mainFrom);
  return wrap(span.mainFrom + ((d - span.from) / (span.to - span.from)) * mainSpan);
}

/**
 * How much of the pit lane `lane` lies beside the track at its sample `s`: from and to across it (m,
 * positive = right), cut at the edge of the track's asphalt where the two meet; nothing (from = to)
 * where the lane is all on it.
 */
export function laneBesideTrack(
  track: Track,
  lane: Track,
  s: TrackSample,
): readonly [number, number] {
  const main = locateOnLoop(track, s.position);
  if (Math.abs(main.lateral) >= main.halfWidth + s.halfWidth) return [-s.halfWidth, s.halfWidth];
  const out = lane.pitRules!.side;
  const across =
    (main.halfWidth - out * main.lateral) / Math.max(0.5, dot(s.tangent, main.tangent));
  const edge = Math.max(-s.halfWidth, Math.min(s.halfWidth, across));
  return out > 0 ? [edge, s.halfWidth] : [-s.halfWidth, -edge];
}

/**
 * Height of the pit lane's surface at its sample `s`, `lateral` m right of its middle, as it is
 * drawn: the track's and its run-off's own where it crosses them aslant, on a slope.
 */
export function laneSurfaceHeight(track: Track, s: TrackSample, lateral: number): number {
  const middle = locateOnLoop(track, s.position);
  const runoff = runoffAt(track, middle.lateral >= 0 ? 'right' : 'left', middle.index);
  const own = surfaceHeight(s, lateral);
  if (Math.abs(middle.lateral) - s.halfWidth > middle.halfWidth + runoff) return own;
  const main = locateOnLoop(track, add(s.position, scale(s.normal, lateral)));
  // Not another stretch's, on the lane's other side.
  const along = Math.abs(main.distance - middle.distance);
  return Math.min(along, track.length - along) < LANE_CROSSING ? main.height : own;
}

/** A pit lane crosses the track's run-off beside this much of the lap at most, from edge to edge (m). */
const LANE_CROSSING = 40;

/** The road `route` of `track` (-1 = the main loop itself). */
export function roadOf(track: Track, route: number): Track {
  return route < 0 ? track : track.routes[route]!;
}

/** `track` as a car on `level` of its crossing meets it (`CarState.level`); itself anywhere else. */
export function roadOn(track: Track, level: CrossingLevel | undefined): Track {
  return track.crossing && level ? track.crossing[level] : track;
}

/**
 * Which road of the track's crossing something at `p`, `progress` m from the line, is on;
 * undefined away from it (always, on a track without one).
 */
export function levelAt(track: Track, p: Vec2, progress: number): CrossingLevel | undefined {
  const { crossing } = track;
  if (!crossing || distance(p, crossing.center) > crossing.radius) return undefined;
  /** How far along the lap `progress` is from the middle of a road's stretch (m). */
  const away = (level: CrossingLevel): number => {
    const [first, last] = crossing.spans[level];
    const middle = (track.samples[first]!.distance + track.samples[last]!.distance) / 2;
    const gap = Math.abs(progress - middle) % track.length;
    return Math.min(gap, track.length - gap);
  };
  return away('over') < away('under') ? 'over' : 'under';
}

/**
 * The road of the crossing a car at `p` is on after a tick, `before` its last (`CarState.level`):
 * the same while it is near the crossing, the one it comes in on when it gets there.
 */
export function levelOf(
  track: Track,
  p: Vec2,
  before: CrossingLevel | undefined,
): CrossingLevel | undefined {
  const { crossing } = track;
  if (!crossing || distance(p, crossing.center) > crossing.radius) return undefined;
  return before ?? levelAt(track, p, locateOnLoop(track, p).distance);
}

/**
 * Closest point of one closed road's centreline to `p`, ignoring branches (distance along that
 * road). Uses the grid near the road, a full scan far away.
 */
export function locateOnLoop(track: Track, p: Vec2): TrackLocation {
  const n = track.samples.length;
  // A segment closer than the nearest one found within `near` would itself lie within `near`: a
  // car on the road needs only this small search, the same answer as the wide one (2.6d).
  const near = track.maxHalfWidth + NEAR_MARGIN;
  let best = closestSegment(track, p, (visit) => track.centerGrid.forEachNear(p, near, visit));
  if (best.dist > near) {
    const reach = track.maxHalfWidth + (track.maxRunoffWidth ?? track.runoffWidth) + 10;
    best = closestSegment(track, p, (visit) => track.centerGrid.forEachNear(p, reach, visit));
    // Far from the road: every segment.
    if (best.dist === Infinity) {
      best = closestSegment(track, p, (visit) => track.samples.forEach((_, i) => visit(i)));
    }
  }

  const a = track.samples[best.index]!;
  const b = track.samples[(best.index + 1) % n]!;
  const tangent = normalize(lerp(a.tangent, b.tangent, best.t));
  const normal = normalize(lerp(a.normal, b.normal, best.t));
  const segmentLength = distance(a.position, b.position);
  const lateral = dot(sub(p, best.point), normal);
  const mix = (x: number, y: number): number => x + (y - x) * best.t;
  return {
    route: -1,
    index: best.index,
    point: best.point,
    tangent,
    lateral,
    distance: (a.distance + segmentLength * best.t) % track.length,
    halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * best.t,
    height: mix(a.height, b.height) + mix(bankRise(a, lateral), bankRise(b, lateral)),
    grade: a.grade + (b.grade - a.grade) * best.t,
    bank: mix(bankSlope(a, lateral), bankSlope(b, lateral)),
  };
}

/** How far past the widest road `locateOnLoop` looks first (m). */
const NEAR_MARGIN = 4;

/**
 * The closest to `p` of `road`'s centreline segments that `candidates` visits (in any order, maybe
 * twice); on a tie the lowest index, as a scan in ascending order would pick.
 */
function closestSegment(
  road: Track,
  p: Vec2,
  candidates: (visit: (index: number) => void) => void,
): { index: number; t: number; point: Vec2; dist: number } {
  const n = road.samples.length;
  let best = { index: 0, t: 0, point: road.samples[0]!.position, dist: Infinity };
  candidates((i) => {
    const a = road.samples[i]!;
    const b = road.samples[(i + 1) % n]!;
    const { t, point } = closestPointOnSegment(p, a.position, b.position);
    const dist = distance(p, point);
    if (dist < best.dist || (dist === best.dist && i < best.index))
      best = { index: i, t, point, dist };
  });
  return best;
}

/** The run-off (m) beside sample `index` of `road` on `side`: its width changes along the lap. */
export function runoffAt(road: Track, side: TrackSide, index: number): number {
  return road.runoffWidth + (road.sides[side].extraRunoff?.[index] ?? 0);
}

/** How far the walls stand from the road's edge at `index`: the wider side's real run-off (m). */
export function widestRunoffAt(road: Track, index: number): number {
  if (!road.sides.left.bands) return road.runoffWidth;
  return Math.max(runoffAt(road, 'left', index), runoffAt(road, 'right', index));
}

/** Whether two run-offs are made of the same surfaces, from the edge out. */
export const sameSurfaces = (a: readonly RunoffBand[], b: readonly RunoffBand[]): boolean =>
  a.length === b.length && a.every((band, i) => band.kind === b[i]!.kind);

/**
 * Where band `band` of the real run-off of the stretch round sample `index` lies beside sample `at`
 * (`index` or the next: a strip's two ends): from and to, m beyond the road's edge. Cut at the wall,
 * and the last band reaches it. As wide as beside `at` where the run-offs are graded.
 */
export function runoffBandSpan(
  road: Track,
  side: TrackSide,
  index: number,
  band: number,
  at: number,
): readonly [number, number] {
  const [own, there] = [road.sides[side].bands![index]!, road.sides[side].bands![at]!];
  const bands = road.gradedRunoffs && sameSurfaces(own, there) ? there : own;
  const wall = runoffAt(road, side, at);
  const from = bands.slice(0, band).reduce((sum, b) => sum + b.width, 0);
  const to = band === bands.length - 1 ? wall : from + bands[band]!.width;
  return [Math.min(from, wall), Math.min(to, wall)];
}

/** What the run-off beside sample `index` of `road` is made of, `past` m beyond the road's edge. */
export function runoffKindAt(
  road: Track,
  side: TrackSide,
  index: number,
  past: number,
): RunoffKind {
  const info = road.sides[side];
  const bands = info.bands?.[index];
  if (bands) {
    let end = 0;
    for (const band of bands) {
      end += band.width;
      if (past <= end) return band.kind;
    }
    return bands[bands.length - 1]!.kind;
  }
  return info.runoff[index]!;
}

/** Surface under point `p`, from its lateral distance to the centreline. See 01_docs/track.md. */
export function surfaceAt(track: Track, p: Vec2): Surface {
  const loc = locateOnTrack(track, p);
  const side: TrackSide = loc.lateral >= 0 ? 'right' : 'left';
  const offset = Math.abs(loc.lateral);
  const road = roadOf(track, loc.route);
  const kerb = road.sides[side].kerb[loc.index]!;

  const edge = loc.halfWidth;

  if (offset <= edge - track.kerbInset) return 'asphalt';
  if (offset <= edge + track.kerbOutset && kerb !== 'none') {
    return kerb === 'high' ? 'highKerb' : 'kerb';
  }
  if (offset <= edge) return 'asphalt';
  return runoffKindAt(road, side, loc.index, offset - edge);
}

/**
 * Whether `p` is beyond the track's edge: outside the asphalt and outside any kerb there (a
 * paved run-off, which `surfaceAt` calls asphalt, is beyond it too). Track limits (01_docs/multiplayer.md).
 */
export function beyondTrackEdge(track: Track, p: Vec2): boolean {
  const loc = locateOnTrack(track, p);
  const side: TrackSide = loc.lateral >= 0 ? 'right' : 'left';
  const kerb = roadOf(track, loc.route).sides[side].kerb[loc.index]!;
  return Math.abs(loc.lateral) > loc.halfWidth + (kerb === 'none' ? 0 : track.kerbOutset);
}

export interface Pose {
  readonly position: Vec2;
  /** Unit driving direction. */
  readonly direction: Vec2;
}

/** Grid slots painted on a real circuit, as on an F1 grid (spawns use the first ones). */
export const GRID_SLOTS = 20;

/**
 * Starting grid slot `slot` (0 = pole): staggered rows behind the start line, each in the middle of
 * its half of the road, however wide the road is there.
 */
export function gridSlot(track: Track, slot: number): Pose {
  const n = track.samples.length;
  const metresBack = 10 + slot * 8;
  const index = (n - Math.round(metresBack / TRACK_RULES.sampleSpacing)) % n;
  const sample = track.samples[index]!;
  const lateral = ((slot % 2 === 0 ? -1 : 1) * sample.halfWidth) / 2;
  return {
    position: add(sample.position, scale(sample.normal, lateral)),
    direction: sample.tangent,
  };
}
