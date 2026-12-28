import { TRACK_RULES } from '../config/track';
import { wrapAngle } from '../math/angle';
import { SegmentGrid } from '../math/SegmentGrid';
import { sampleClosedSpline } from '../math/spline';
import { add, distance, headingOf, normalize, right, scale, sub, type Vec2 } from '../math/vec2';
import { locateOnLoop, routeProgress, runoffAt, sameSurfaces } from './query';
import type {
  BankedCorner,
  BranchSpan,
  Crossing,
  CrossingLevel,
  KerbKind,
  PointRange,
  RunoffKind,
  Track,
  RunoffBand,
  RunoffStretch,
  PitLaneDefinition,
  PitLaneRules,
  TrackBranch,
  TrackDefinition,
  TrackPoint,
  TrackSample,
  TrackSide,
  WallSegment,
} from './types';

/** What else to build than the track every mode drives. */
export interface BuildOptions {
  /**
   * The drivable pit lane, from `def.pitLane` (Phase 4: the Grand Prix only, 01_docs/pitlane.md):
   * one more route, after the branches', with its own walls; the track's walls open into it.
   */
  readonly pitLane?: boolean;
}

/**
 * Compiles hand-authored track data into geometry, surfaces and lookup grids. Pure and deterministic.
 * With branches, also compiles one route per branch and outlines all the roads with one set of walls;
 * with `pitLane`, the pit lane's route too.
 */
export function buildTrack(def: TrackDefinition, options: BuildOptions = {}): Track {
  const rules = TRACK_RULES;
  const minWidth = def.minWidth ?? rules.minWidth;
  def.points.forEach(({ width }, i) => {
    if (width < minWidth) {
      throw new Error(`${def.name}: point ${i} is ${width} m wide, minimum is ${minWidth} m`);
    }
  });
  const sectorPoints = def.sectorPoints;
  if (
    sectorPoints &&
    (sectorPoints.length !== rules.sectorCount - 1 ||
      sectorPoints.some((p, i) => p <= (i === 0 ? 0 : sectorPoints[i - 1]!)) ||
      sectorPoints.some((p) => p >= def.points.length))
  ) {
    throw new Error(
      `${def.name}: sectorPoints must be ${rules.sectorCount - 1} increasing control points after 0`,
    );
  }
  for (const branch of def.branches ?? []) {
    branch.points.forEach(({ width }, i) => {
      if (width < rules.minShortcutWidth) {
        throw new Error(
          `${def.name}: branch point ${i} is ${width} m wide, minimum is ${rules.minShortcutWidth} m`,
        );
      }
    });
    if (!(0 < branch.fromPoint && branch.fromPoint < branch.toPoint)) {
      throw new Error(`${def.name}: a branch must run forwards and not over the start line`);
    }
    // A branch's route counts its points anew: no banked circuit has one.
    if (def.banking) throw new Error(`${def.name}: banked corners and branches don't go together`);
  }

  const lane = options.pitLane ? def.pitLane : undefined;
  if (options.pitLane && !lane) throw new Error(`${def.name}: no pit lane in its data`);
  if (lane) checkPitLane(def, lane);

  const main = compileLoop(def, -1);
  const routes = (def.branches ?? []).map((branch, r) => compileRoute(def, branch, r, main));
  if (lane) routes.push(compilePitLane(def, lane, routes.length, main));
  if (routes.length === 0) return withCrossing(def, { ...main.track, routes: [] });
  const walls = outlineWalls(main.track, routes);
  return withCrossing(def, {
    ...main.track,
    sides: lane ? openKerbs(main.track, routes[routes.length - 1]!, lane.side) : main.track.sides,
    walls,
    wallGrid: new SegmentGrid(walls.map((w) => [w.a, w.b] as const)),
    routes: routes.map((road) => withCrossing(def, road)),
  });
}

/** `road` with its crossing, when `def` has one: the road as seen from each of its two levels. */
function withCrossing(def: TrackDefinition, road: Track): Track {
  if (!def.crossing) return road;
  const center = def.crossing;
  const n = road.samples.length;
  const near = (i: number): boolean =>
    distance(road.samples[((i % n) + n) % n]!.position, center) <=
    TRACK_RULES.crossingRadius + TRACK_RULES.crossingReach;
  // The stretches of road round the crossing: the two that cross.
  const stretches: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (!near(i) || near(i - 1)) continue;
    let last = i;
    while (near(last + 1)) last++;
    stretches.push([i, last % n]);
  }
  if (stretches.length !== 2) {
    throw new Error(`${def.name}: ${stretches.length} roads at its crossing, it needs two`);
  }
  /** A stretch's height where it is nearest the crossing. */
  const heightOf = ([first, last]: readonly [number, number]): number => {
    let best = first;
    for (let i = first; i !== (last + 1) % n; i = (i + 1) % n) {
      const nearer =
        distance(road.samples[i]!.position, center) <
        distance(road.samples[best]!.position, center);
      if (nearer) best = i;
    }
    return road.samples[best]!.height;
  };
  const [a, b] = stretches as [[number, number], [number, number]];
  const spans = heightOf(a) > heightOf(b) ? { over: a, under: b } : { over: b, under: a };
  const on = (level: CrossingLevel, sample: number): boolean => {
    const [first, last] = spans[level];
    return first <= last ? sample >= first && sample <= last : sample >= first || sample <= last;
  };
  const centerSegments = road.samples.map(
    (s, i) => [s.position, road.samples[(i + 1) % n]!.position] as const,
  );
  /** The road without `other`'s stretch: its asphalt and its walls. */
  const without = (other: CrossingLevel): Track => {
    // A wall of another road (the pit lane) counts by that road's own samples: none is near here.
    const walls = road.walls.filter(
      (w) => w.route !== road.walls[0]!.route || !on(other, w.sample),
    );
    return {
      ...road,
      walls,
      centerGrid: new SegmentGrid(centerSegments, 10, (i) => !on(other, i)),
      wallGrid: new SegmentGrid(walls.map((w) => [w.a, w.b] as const)),
    };
  };
  const crossing: Crossing = {
    center,
    radius: TRACK_RULES.crossingRadius,
    spans,
    over: without('under'),
    under: without('over'),
  };
  return { ...road, crossing };
}

interface Loop {
  readonly track: Track;
  /** Sample index of each control point. */
  readonly controlIndices: readonly number[];
}

/** `ranges` of both sides, each changed by `change`. */
const bothSides = (
  ranges: TrackDefinition['kerbStretches'],
  change: (of: readonly PointRange[]) => PointRange[],
): TrackDefinition['kerbStretches'] =>
  ranges && { left: change(ranges.left), right: change(ranges.right) };

/** The main loop with `branch` driven instead of the stretch it skips, plus where the branch runs. */
function compileRoute(def: TrackDefinition, branch: TrackBranch, route: number, main: Loop): Track {
  const { fromPoint, toPoint } = branch;
  const removed = toPoint - fromPoint - 1;
  const shift = branch.points.length - removed;
  const points = [
    ...def.points.slice(0, fromPoint + 1),
    ...branch.points,
    ...def.points.slice(toPoint),
  ];
  // Kerbs keep their corners: ranges after the branch move with the points, inside it vanish.
  const moved = (ranges: readonly PointRange[]): PointRange[] =>
    ranges.flatMap((range) => {
      if (range.toPoint <= fromPoint) return [range];
      if (range.fromPoint >= toPoint) {
        return [{ fromPoint: range.fromPoint + shift, toPoint: range.toPoint + shift }];
      }
      return [];
    });
  const highKerbs = moved(def.highKerbs);
  const kerbStretches = bothSides(def.kerbStretches, moved);
  // Sectors are timed on main-loop progress: the route reuses the main loop's (set below).
  const loop = compileLoop(
    { ...def, points, highKerbs, kerbStretches, sectorPoints: undefined },
    route,
  );
  const sampleAt = (control: number, of: Loop): TrackSample =>
    of.track.samples[of.controlIndices[control]!]!;
  const span = {
    from: sampleAt(fromPoint, loop).distance,
    to: sampleAt(fromPoint + branch.points.length + 1, loop).distance,
    mainFrom: sampleAt(fromPoint, main).distance,
    mainTo: sampleAt(toPoint, main).distance,
    start: 0,
    mainLength: main.track.length,
  };
  const progress = (d: number): number => routeProgress(span, d);
  return {
    ...loop.track,
    sectorStarts: main.track.sectorStarts,
    walls: loop.track.walls.map((w) => ({ ...w, progress: progress(w.progress) })),
    branch: span,
    routes: [],
  };
}

function checkPitLane(def: TrackDefinition, lane: PitLaneDefinition): void {
  const n = def.points.length;
  const valid = (p: number): boolean => Number.isInteger(p) && p >= 0 && p < n;
  if (!valid(lane.fromPoint) || !valid(lane.toPoint) || lane.fromPoint === lane.toPoint) {
    throw new Error(`${def.name}: the pit lane must leave and rejoin at two of the track's points`);
  }
  if (lane.points.length < 2 || lane.points.some((p) => !(p.width > 0))) {
    throw new Error(`${def.name}: the pit lane needs at least two points, each with a width`);
  }
}

/**
 * The pit lane's route: the main loop from where the lane rejoins (`toPoint`) round to where it
 * leaves (`fromPoint`), then the lane back to the start. Starting there lets it cross the start
 * line. No run-off (its walls are at its edges: the pit wall on one side, the garages on the
 * other) and no kerbs.
 */
function compilePitLane(
  def: TrackDefinition,
  lane: PitLaneDefinition,
  route: number,
  main: Loop,
): Track {
  const n = def.points.length;
  const around: TrackPoint[] = [];
  for (let i = lane.toPoint; ; i = (i + 1) % n) {
    around.push(def.points[i]!);
    if (i === lane.fromPoint) break;
  }
  const points = [...around, ...lane.points];
  // The banked corners keep their points, now counted from where the lane rejoins.
  const banking = def.banking?.map((corner) => ({
    ...corner,
    fromPoint: (corner.fromPoint - lane.toPoint + n) % n,
    toPoint: (corner.toPoint - lane.toPoint + n) % n,
  }));
  if (banking?.some((c) => c.fromPoint > c.toPoint || c.toPoint >= around.length)) {
    throw new Error(`${def.name}: the pit lane leaves or rejoins in a banked corner`);
  }
  // So do the real kerbs, cut where the lane leaves and rejoins.
  const last = around.length - 1;
  const kerbStretches = bothSides(def.kerbStretches, (ranges) =>
    ranges
      .flatMap((range): PointRange[] => {
        const from = (range.fromPoint - lane.toPoint + n) % n;
        const to = (range.toPoint - lane.toPoint + n) % n;
        return from <= to
          ? [{ fromPoint: from, toPoint: to }]
          : [
              { fromPoint: from, toPoint: last },
              { fromPoint: 0, toPoint: to },
            ];
      })
      .filter((range) => range.fromPoint < last)
      .map((range) => ({ ...range, toPoint: Math.min(range.toPoint, last) })),
  );
  const loop = compileLoop(
    {
      ...def,
      points,
      banking,
      highKerbs: [],
      kerbStretches,
      sectorPoints: undefined,
      runoffWidth: 0,
      runoffs: undefined,
    },
    route,
  );
  const span: BranchSpan = {
    from: loop.track.samples[loop.controlIndices[around.length - 1]!]!.distance,
    to: loop.track.length,
    mainFrom: main.track.samples[main.controlIndices[lane.fromPoint]!]!.distance,
    mainTo: main.track.samples[main.controlIndices[lane.toPoint]!]!.distance,
    start: main.track.samples[main.controlIndices[lane.toPoint]!]!.distance,
    mainLength: main.track.length,
  };
  const onLane = (i: number): boolean => loop.track.samples[i]!.distance >= span.from;
  // The lane's rules come in metres along its points (from `fromPoint`): onto the route's distances.
  const routeAt = (k: number): number =>
    loop.track.samples[loop.controlIndices[around.length - 1 + k]!]!.distance;
  const polyline = [def.points[lane.fromPoint]!, ...lane.points].map((p) => p.at);
  const metres = polyline.map((_, k) =>
    polyline
      .slice(1, k + 1)
      .reduce((sum, p, j) => sum + Math.hypot(p.x - polyline[j]!.x, p.z - polyline[j]!.z), 0),
  );
  const toRoute = (m: number): number => {
    const k = Math.max(0, Math.min(metres.length - 2, metres.findIndex((v) => v > m) - 1));
    const f = (m - metres[k]!) / (metres[k + 1]! - metres[k]! || 1);
    return routeAt(k) + (routeAt(k + 1) - routeAt(k)) * f;
  };
  const side = lane.side === 'right' ? 1 : -1;
  const pitRules: PitLaneRules = {
    limitFrom: toRoute(lane.limit.from),
    limitTo: toRoute(lane.limit.to),
    speedLimit: lane.speedLimit,
    boxes: lane.boxes.map(toRoute),
    side,
    // The garages are beyond the lane, away from the track, but for Monaco's.
    garageSide: lane.garagesInside ? (-side as 1 | -1) : side,
  };
  const noKerbs = (kerb: readonly KerbKind[]): KerbKind[] =>
    kerb.map((k, i) => (onLane(i) ? 'none' : k));
  const { left, right: rightSide } = loop.track.sides;
  const samples = loop.track.elevated
    ? levelWithRoad(main.track, loop.track, onLane)
    : loop.track.samples;
  return {
    ...loop.track,
    samples,
    sectorStarts: main.track.sectorStarts,
    sides: {
      left: { ...left, kerb: noKerbs(left.kerb) },
      right: { ...rightSide, kerb: noKerbs(rightSide.kerb) },
    },
    walls: loop.track.walls.map((w) => ({ ...w, progress: routeProgress(span, w.progress) })),
    branch: span,
    pit: true,
    pitRules,
    routes: [],
  };
}

/**
 * The pit lane's samples (`onLane` of `lane`), level with `road` wherever they reach into its asphalt
 * or its run-off (flat across): the two are one surface there. Past it the difference fades out over
 * `laneLevelFade` m along the lane, nowhere steeper than `laneMaxGrade`.
 */
function levelWithRoad(road: Track, lane: Track, onLane: (i: number) => boolean): TrackSample[] {
  const fade = TRACK_RULES.laneLevelFade;
  const samples = [...lane.samples];
  const n = samples.length;
  const ease = (f: number): number => f * f * (3 - 2 * f);
  // What each sample inside the road's edges is off by, and the steepest it may be.
  const steepest = samples.map((): number => TRACK_RULES.laneMaxGrade);
  const off = samples.map((s, i): number | undefined => {
    if (!onLane(i)) return undefined;
    const loc = locateOnLoop(road, s.position);
    const edge = loc.halfWidth + runoffAt(road, loc.lateral >= 0 ? 'right' : 'left', loc.index);
    if (Math.abs(loc.lateral) - s.halfWidth > edge) return undefined;
    steepest[i] = Math.max(steepest[i]!, Math.abs(loc.grade) * 1.1);
    return loc.height - s.height;
  });
  const level = samples.map((s, i) => {
    if (!onLane(i)) return s.height;
    const own = off[i];
    if (own !== undefined) return s.height + own;
    // The nearest samples inside the edges behind and ahead.
    let behind = i;
    while (behind >= 0 && off[behind] === undefined) behind--;
    let ahead = i;
    while (ahead < n && off[ahead] === undefined) ahead++;
    const before = behind >= 0 ? s.distance - samples[behind]!.distance : Infinity;
    const after = ahead < n ? samples[ahead]!.distance - s.distance : Infinity;
    const a = behind >= 0 ? off[behind]! : 0;
    const b = ahead < n ? off[ahead]! : 0;
    if (before + after < 2 * fade) return s.height + a + (b - a) * ease(before / (before + after));
    if (before < fade) return s.height + a * ease(1 - before / fade);
    if (after < fade) return s.height + b * ease(1 - after / fade);
    return s.height;
  });
  // The grade limited from either end, the two averaged.
  const [up, down] = [[...level], [...level]];
  const limited = (h: number, from: number, most: number): number => {
    return Math.min(from + most, Math.max(from - most, h));
  };
  for (let i = 1; i < n; i++) {
    const gap = samples[i]!.distance - samples[i - 1]!.distance;
    if (onLane(i)) up[i] = limited(up[i]!, up[i - 1]!, steepest[i]! * gap);
  }
  for (let i = n - 2; i >= 0; i--) {
    const gap = samples[i + 1]!.distance - samples[i]!.distance;
    if (onLane(i)) down[i] = limited(down[i]!, down[i + 1]!, steepest[i]! * gap);
  }
  const heights = level.map((h, i) => (up[i] === down[i] ? h : (up[i]! + down[i]!) / 2));
  return samples.map((s, i) => {
    const [prev, next] = [(i - 1 + n) % n, (i + 1) % n];
    if (![prev, i, next].some((k) => heights[k] !== samples[k]!.height)) return s;
    const run = (samples[next]!.distance - samples[prev]!.distance + lane.length) % lane.length;
    return { ...s, height: heights[i]!, grade: (heights[next]! - heights[prev]!) / run };
  });
}

/**
 * One outline for all the roads: the main loop's walls plus each route's walls along its branch,
 * leaving out every segment that lies entirely inside another road's drivable area (asphalt +
 * run-off), so the roads open into each other where they split and join. Segments only partly
 * inside stay: they close the corners there, leaving no gap a car could slip through.
 */
function outlineWalls(main: Track, routes: readonly Track[]): WallSegment[] {
  const roads: { track: Track; branchOnly: boolean }[] = [
    { track: main, branchOnly: false },
    ...routes.map((track) => ({ track, branchOnly: true })),
  ];
  const onBranch = (track: Track, distance: number): boolean =>
    !track.branch || (distance >= track.branch.from && distance <= track.branch.to);
  const inside = (road: Track, p: Vec2): boolean => {
    const loc = locateOnLoop(road, p);
    if (!onBranch(road, loc.distance)) return false;
    const side = loc.lateral >= 0 ? 'right' : 'left';
    return Math.abs(loc.lateral) < loc.halfWidth + runoffAt(road, side, loc.index) - 0.01;
  };
  const walls: WallSegment[] = [];
  roads.forEach(({ track, branchOnly }, r) => {
    const others = roads.filter((_, k) => k !== r).map((o) => o.track);
    for (const wall of track.walls) {
      if (branchOnly && !onBranch(track, track.samples[wall.sample]!.distance)) continue;
      const covered = others.some((other) => inside(other, wall.a) && inside(other, wall.b));
      if (!covered) walls.push(wall);
    }
  });
  return walls;
}

/** The track's sides, their kerbs left out where the pit lane opens onto it: nobody drives in over one. */
function openKerbs(main: Track, lane: Track, side: TrackSide): Track['sides'] {
  const out = side === 'right' ? 1 : -1;
  const n = main.samples.length;
  const open = main.samples.map((s) => {
    const loc = locateOnLoop(lane, add(s.position, scale(s.normal, out * s.halfWidth)));
    return loc.distance >= lane.branch!.from && Math.abs(loc.lateral) < loc.halfWidth;
  });
  const kerb = main.sides[side].kerb.map((k, i) => (open[i] || open[(i + 1) % n] ? 'none' : k));
  return { ...main.sides, [side]: { ...main.sides[side], kerb } };
}

/** One closed road: samples, kerbs, run-off and its own walls (`route`: -1 = main loop). */
function compileLoop(def: TrackDefinition, route: number): Loop {
  const rules = TRACK_RULES;
  const {
    samples: points,
    params,
    controlIndices,
  } = sampleClosedSpline(
    def.points.map((p) => p.at),
    rules.sampleSpacing,
  );
  const n = points.length;
  const at = <T>(list: readonly T[], i: number): T => list[((i % n) + n) % n]!;

  const tangents = points.map((_, i) => normalize(sub(at(points, i + 1), at(points, i - 1))));
  const spacing = (i: number): number =>
    Math.hypot(at(points, i + 1).x - at(points, i).x, at(points, i + 1).z - at(points, i).z);

  let distance = 0;
  const samples: TrackSample[] = points.map((position, i) => {
    const tangent = tangents[i]!;
    // Heading decreases when turning right, so negate to make right turns positive.
    const turn = wrapAngle(headingOf(at(tangents, i + 1)) - headingOf(at(tangents, i - 1)));
    const sample: TrackSample = {
      position,
      tangent,
      normal: right(headingOf(tangent)),
      distance,
      curvature: -turn / (spacing(i - 1) + spacing(i)),
      halfWidth: widthAt(def, params[i]!) / 2,
      height: heightAt(def, params[i]!),
      grade: 0,
      bank: 0,
      bankCurve: 0,
    };
    distance += spacing(i);
    return sample;
  });
  const length = distance;
  // Grade: the height's change over the samples either side.
  if (def.points.some((p) => p.height !== undefined)) {
    samples.forEach((s, i) => {
      const rise = at(samples, i + 1).height - at(samples, i - 1).height;
      samples[i] = { ...s, grade: rise / (spacing(i - 1) + spacing(i)) };
    });
  }

  for (const corner of def.banking ?? []) tilt(samples, controlIndices, length, corner);

  // Side of the corner's inside for each sample (curvature > 0 = right turn = inside is right).
  const inside = (i: number): TrackSide => (samples[i]!.curvature > 0 ? 'right' : 'left');
  const opposite = (side: TrackSide): TrackSide => (side === 'right' ? 'left' : 'right');

  const kerb: Record<TrackSide, KerbKind[]> = {
    left: Array(n).fill('none'),
    right: Array(n).fill('none'),
  };
  const runoff: Record<TrackSide, RunoffKind[]> = {
    left: Array(n).fill('grass'),
    right: Array(n).fill('grass'),
  };
  const toSamples = (metres: number): number => Math.round(metres / rules.sampleSpacing);

  // Low kerbs: both sides of every real corner, extended a little before and after
  // (or of every sample, on tracks with kerbs everywhere), or the circuit's real ones.
  const kerbsEverywhere = def.kerbs === 'everywhere';
  for (const side of ['left', 'right'] as const) {
    for (const range of def.kerbStretches?.[side] ?? []) {
      for (const { i } of stretch(samples, controlIndices, length, range, 1)) kerb[side][i] = 'low';
    }
  }
  samples.forEach((sample, i) => {
    if (def.kerbStretches) return;
    if (!kerbsEverywhere && Math.abs(sample.curvature) < rules.kerbMinCurvature) return;
    for (let k = -toSamples(rules.kerbExtension); k <= toSamples(rules.kerbExtension); k++) {
      const j = (((i + k) % n) + n) % n;
      kerb.left[j] = 'low';
      kerb.right[j] = 'low';
    }
  });

  // A banked corner is one corner: kerbed all along, however little it bends halfway round.
  for (const corner of def.banking ?? []) {
    for (const { i } of stretch(samples, controlIndices, length, corner, 1)) {
      kerb.left[i] = 'low';
      kerb.right[i] = 'low';
    }
  }

  // Gravel traps outside tight corners, mostly downstream where cars run wide (a circuit with its
  // real run-offs has its own).
  const real = def.runoffs && realRunoffs(def, def.runoffs, samples, controlIndices);
  samples.forEach((sample, i) => {
    if (real || Math.abs(sample.curvature) < rules.gravelMinCurvature) return;
    const outside = opposite(inside(i));
    for (let k = -toSamples(rules.gravelBefore); k <= toSamples(rules.gravelAfter); k++) {
      runoff[outside][(((i + k) % n) + n) % n] = 'gravel';
    }
  });

  // High kerbs on the inside of the declared corners (e.g. a chicane), replacing low ones.
  for (const { fromPoint, toPoint } of def.highKerbs) {
    const from = controlIndices[fromPoint]!;
    const span = (controlIndices[toPoint]! - from + n) % n;
    for (let k = 0; k <= span; k++) {
      const i = (from + k) % n;
      if (Math.abs(samples[i]!.curvature) >= rules.highKerbMinCurvature)
        kerb[inside(i)][i] = 'high';
    }
  }

  // A banked corner's outside is paved: its road runs up to the barrier.
  for (const corner of def.banking ?? []) {
    for (const { i } of stretch(samples, controlIndices, length, corner, 1)) {
      if (!real) runoff[opposite(corner.inside)][i] = 'asphalt';
    }
  }
  if (real) {
    for (const side of ['left', 'right'] as const) runoff[side] = real[side].bands.map(widest);
  }
  const open = real ? { left: real.left.extra, right: real.right.extra } : null;
  const extra = def.crossing ? narrowCrossing(def, def.crossing, samples, open) : open;
  const walls = [
    ...buildWall(samples, def, 'left', route, extra?.left),
    ...buildWall(samples, def, 'right', route, extra?.right),
  ];
  const centerSegments = samples.map((s, i) => [s.position, at(samples, i + 1).position] as const);

  const track: Track = {
    name: def.name,
    maxHalfWidth: Math.max(...samples.map((s) => s.halfWidth)),
    elevated: def.points.some((p) => p.height !== undefined),
    runoffWidth: def.runoffWidth,
    ...(extra && {
      maxRunoffWidth: def.runoffWidth + Math.max(...extra.left, ...extra.right),
    }),
    ...(real && def.gradedRunoffs && { gradedRunoffs: true }),
    kerbInset: def.kerbBand?.inset ?? rules.kerbInset,
    kerbOutset: def.kerbBand?.outset ?? rules.kerbOutset,
    length,
    sectorStarts: sectorStarts(def, samples, controlIndices, length),
    samples,
    sides: {
      left: {
        kerb: kerb.left,
        runoff: runoff.left,
        ...(real && { bands: real.left.bands }),
        ...(extra && { extraRunoff: extra.left }),
      },
      right: {
        kerb: kerb.right,
        runoff: runoff.right,
        ...(real && { bands: real.right.bands }),
        ...(extra && { extraRunoff: extra.right }),
      },
    },
    walls,
    centerGrid: new SegmentGrid(centerSegments),
    wallGrid: new SegmentGrid(walls.map((w) => [w.a, w.b] as const)),
    routes: [],
  };
  return { track, controlIndices };
}

/** Where each timing sector starts: at the declared control points, or every length / count. */
function sectorStarts(
  def: TrackDefinition,
  samples: readonly TrackSample[],
  controlIndices: readonly number[],
  length: number,
): number[] {
  const ends = def.sectorPoints
    ? def.sectorPoints.map((p) => samples[controlIndices[p]!]!.distance)
    : Array.from(
        { length: TRACK_RULES.sectorCount - 1 },
        (_, i) => ((i + 1) * length) / TRACK_RULES.sectorCount,
      );
  return [0, ...ends];
}

/** Width at spline parameter `param`, eased between control points so edges stay smooth. */
function widthAt(def: TrackDefinition, param: number): number {
  const n = def.points.length;
  const i = Math.floor(param);
  const f = param - i;
  const a = def.points[i % n]!.width;
  const b = def.points[(i + 1) % n]!.width;
  return a + ((b - a) * (1 - Math.cos(Math.PI * f))) / 2;
}

/**
 * Height at spline parameter `param`: a Catmull-Rom curve through the points' heights (0 where they
 * have none), so the grade changes smoothly too.
 */
function heightAt(def: TrackDefinition, param: number): number {
  const n = def.points.length;
  const i = Math.floor(param);
  const t = param - i;
  const h = (k: number): number => def.points[(((i + k) % n) + n) % n]!.height ?? 0;
  const [p0, p1, p2, p3] = [h(-1), h(0), h(1), h(2)];
  return (
    0.5 *
    (2 * p1 +
      (p2 - p0) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
      (3 * p1 - p0 - 3 * p2 + p3) * t * t * t)
  );
}

/** Wall polyline offset from the centreline (local width + run-off), each segment facing the track. */
function buildWall(
  samples: readonly TrackSample[],
  def: TrackDefinition,
  side: TrackSide,
  route: number,
  extra?: readonly number[],
): WallSegment[] {
  const sign = side === 'right' ? 1 : -1;
  const points = samples.map((s, i) =>
    add(s.position, scale(s.normal, sign * (s.halfWidth + def.runoffWidth + (extra?.[i] ?? 0)))),
  );
  return points.map((a, i) => {
    const b = points[(i + 1) % points.length]!;
    const toRight = right(headingOf(sub(b, a)));
    // The right wall faces left (towards the track) and vice versa.
    return {
      a,
      b,
      normal: side === 'right' ? scale(toRight, -1) : toRight,
      route,
      sample: i,
      progress: samples[i]!.distance,
    };
  });
}

/** The surface most of a run-off is made of. */
function widest(bands: readonly RunoffBand[]): RunoffKind {
  return bands.reduce((most, band) => (band.width > most.width ? band : most)).kind;
}

/**
 * The real run-offs (`def.runoffs`) per side and sample: their bands, and the run-off's width beyond
 * `runoffWidth`. The barrier moves from one stretch's distance to the next over `runoffEase` m; on a
 * corner's inside it stays within `insideRunoffShare` of the radius from the centreline, so it never
 * folds, opening again at 45°. With `def.gradedRunoffs` the bands' edges are eased as the barrier is,
 * and that limit over `insideRunoffEase` m.
 */
function realRunoffs(
  def: TrackDefinition,
  runoffs: Readonly<Record<TrackSide, readonly RunoffStretch[]>>,
  samples: readonly TrackSample[],
  controlIndices: readonly number[],
): Record<TrackSide, { bands: (readonly RunoffBand[])[]; extra: number[] }> {
  const { runoffEase, insideRunoffShare, insideRunoffMin, insideRunoffEase, sampleSpacing } =
    TRACK_RULES;
  const n = samples.length;
  const reach = Math.round(runoffEase / 2 / sampleSpacing);
  const insideReach = Math.round(insideRunoffEase / 2 / sampleSpacing);
  const compile = (side: TrackSide): { bands: (readonly RunoffBand[])[]; extra: number[] } => {
    const stretches = runoffs[side];
    if (stretches.length === 0) throw new Error(`${def.name}: no run-off on the ${side}`);
    // Before the first stretch's start, the last one runs on over the line.
    let current = stretches[stretches.length - 1]!;
    const starts = new Map(stretches.map((s) => [controlIndices[s.fromPoint]!, s]));
    const bands = samples.map((_, i) => {
      current = starts.get(i) ?? current;
      return current.bands;
    });
    const widths = bands.map((list) => list.reduce((sum, band) => sum + band.width, 0));
    const sign = side === 'right' ? 1 : -1;
    const most = samples.map((s) =>
      s.curvature * sign > 0
        ? Math.max(insideRunoffMin, insideRunoffShare / Math.abs(s.curvature) - s.halfWidth)
        : Infinity,
    );
    // Away from a corner's inside the limit grows a metre per metre; twice round, over the line.
    for (let k = 1; k < 2 * n; k++) {
      const [i, before] = [k % n, (k - 1) % n];
      most[i] = Math.min(most[i]!, most[before]! + sampleSpacing);
    }
    for (let k = 2 * n - 2; k >= 0; k--) {
      const [i, after] = [k % n, (k + 1) % n];
      most[i] = Math.min(most[i]!, most[after]! + sampleSpacing);
    }
    // The least of the limits near each sample, then their mean: never above its own.
    const even = def.gradedRunoffs
      ? overNear(overNear(most, insideReach, Math.min), insideReach, mean)
      : most;
    const extra = overNear(widths, reach, mean).map(
      (width, i) => Math.min(width, even[i]!) - def.runoffWidth,
    );
    return { bands: def.gradedRunoffs ? gradeBands(bands, reach) : bands, extra };
  };
  return { left: compile('left'), right: compile('right') };
}

const mean = (...values: number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** `of` the values within `reach` samples of each one, round the loop. */
function overNear(
  values: readonly number[],
  reach: number,
  of: (...near: number[]) => number,
): number[] {
  const n = values.length;
  return values.map((_, i) =>
    of(...Array.from({ length: 2 * reach + 1 }, (_, k) => values[(i + k - reach + n) % n]!)),
  );
}

/** Each sample's `bands` as wide as the mean of those within `reach` samples of the same surfaces. */
function gradeBands(
  bands: readonly (readonly RunoffBand[])[],
  reach: number,
): (readonly RunoffBand[])[] {
  const n = bands.length;
  return bands.map((own, i) => {
    const sums = own.map((band) => band.width);
    let count = 1;
    for (const way of [-1, 1]) {
      for (let k = 1; k <= reach; k++) {
        const near = bands[(i + way * k + n) % n]!;
        if (!sameSurfaces(own, near)) break;
        near.forEach((band, b) => (sums[b]! += band.width));
        count++;
      }
    }
    return own.map(({ kind }, b) => ({ kind, width: sums[b]! / count }));
  });
}

/**
 * The run-off either side at a crossing (`def.crossing`), down to `TRACK_RULES.crossingRunoff` m
 * between the bridge's walls and under it, eased out linearly over `crossingRamp` m; `extra`:
 * what the run-off already has beyond `runoffWidth`.
 */
function narrowCrossing(
  def: TrackDefinition,
  center: Vec2,
  samples: readonly TrackSample[],
  extra: Record<TrackSide, number[]> | null,
): Record<TrackSide, number[]> {
  const { crossingRadius, crossingRunoff, crossingRamp } = TRACK_RULES;
  const narrowed = (side: TrackSide): number[] =>
    samples.map((s, i) => {
      const own = extra?.[side][i] ?? 0;
      const past = (distance(s.position, center) - crossingRadius) / crossingRamp;
      const share = 1 - Math.min(1, Math.max(0, past));
      const cut = Math.min(0, crossingRunoff - def.runoffWidth - own);
      return own + cut * share;
    });
  return { left: narrowed('left'), right: narrowed('right') };
}

/**
 * The samples from control point `fromPoint` to `toPoint` (over the line if it must), each with how
 * far into the stretch it is: 0 at its ends, 1 from `ramp` m inside them.
 */
function stretch(
  samples: readonly TrackSample[],
  controlIndices: readonly number[],
  length: number,
  { fromPoint, toPoint }: PointRange,
  ramp: number,
): { readonly i: number; readonly f: number }[] {
  const n = samples.length;
  const from = controlIndices[fromPoint]!;
  const span = (controlIndices[toPoint]! - from + n) % n;
  /** Metres along it from its start to sample `i`. */
  const along = (i: number): number =>
    (samples[i]!.distance - samples[from]!.distance + length) % length;
  const total = along((from + span) % n);
  return Array.from({ length: span + 1 }, (_, k) => {
    const i = (from + k) % n;
    const m = along(i);
    return { i, f: Math.min(1, Math.min(m, total - m) / ramp) };
  });
}

/** Tilts the samples of a banked corner (`BankedCorner`), eased in and out (smoothstep). */
function tilt(
  samples: TrackSample[],
  controlIndices: readonly number[],
  length: number,
  corner: BankedCorner,
): void {
  const slope = (degrees: number): number => Math.tan((degrees * Math.PI) / 180);
  const [bottom, top] = [slope(corner.bottom), slope(corner.top)];
  // Rising away from the inside, steeper as it rises.
  const sign = corner.inside === 'left' ? 1 : -1;
  for (const { i, f } of stretch(samples, controlIndices, length, corner, TRACK_RULES.bankRamp)) {
    const share = f * f * (3 - 2 * f);
    const s = samples[i]!;
    samples[i] = {
      ...s,
      bank: ((sign * (bottom + top)) / 2) * share,
      bankCurve: ((top - bottom) / (2 * s.halfWidth)) * share,
    };
  }
}
