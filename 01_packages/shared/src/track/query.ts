import { TRACK_RULES } from '../config/track';
import { closestPointOnSegment } from '../math/geometry';
import { add, distance, dot, lerp, normalize, scale, sub, type Vec2 } from '../math/vec2';
import type { BranchSpan, Surface, Track, TrackSide } from './types';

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
  /** Height of the road at this point (m; 0 on a flat track). */
  readonly height: number;
  /** Slope along the driving direction here (+ = uphill; 0 on a flat track). */
  readonly grade: number;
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

/** The road `route` of `track` (-1 = the main loop itself). */
export function roadOf(track: Track, route: number): Track {
  return route < 0 ? track : track.routes[route]!;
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
  return {
    route: -1,
    index: best.index,
    point: best.point,
    tangent,
    lateral: dot(sub(p, best.point), normal),
    distance: (a.distance + segmentLength * best.t) % track.length,
    halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * best.t,
    height: a.height + (b.height - a.height) * best.t,
    grade: a.grade + (b.grade - a.grade) * best.t,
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

/** The run-off (m) beside sample `index` of `road` on `side`: wider in a run-off area. */
export function runoffAt(road: Track, side: TrackSide, index: number): number {
  return road.runoffWidth + (road.sides[side].extraRunoff?.[index] ?? 0);
}

/** Surface under point `p`, from its lateral distance to the centreline. See 01_docs/track.md. */
export function surfaceAt(track: Track, p: Vec2): Surface {
  const loc = locateOnTrack(track, p);
  const side: TrackSide = loc.lateral >= 0 ? 'right' : 'left';
  const offset = Math.abs(loc.lateral);
  const info = roadOf(track, loc.route).sides[side];
  const kerb = info.kerb[loc.index]!;

  const edge = loc.halfWidth;

  if (offset <= edge - track.kerbInset) return 'asphalt';
  if (offset <= edge + track.kerbOutset && kerb !== 'none') {
    return kerb === 'high' ? 'highKerb' : 'kerb';
  }
  if (offset <= edge) return 'asphalt';
  return info.runoff[loc.index]!;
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

/** Lateral offset of the two grid columns from the centreline (m). */
const GRID_COLUMN_OFFSET = 4;

/** Grid slots painted on a real circuit, as on an F1 grid (spawns use the first ones). */
export const GRID_SLOTS = 20;

/** Starting grid slot `slot` (0 = pole): staggered rows behind the start line. */
export function gridSlot(track: Track, slot: number): Pose {
  const n = track.samples.length;
  const metresBack = 10 + slot * 8;
  const index = (n - Math.round(metresBack / TRACK_RULES.sampleSpacing)) % n;
  const sample = track.samples[index]!;
  const lateral = (slot % 2 === 0 ? -1 : 1) * GRID_COLUMN_OFFSET;
  return {
    position: add(sample.position, scale(sample.normal, lateral)),
    direction: sample.tangent,
  };
}
