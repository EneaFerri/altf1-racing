/**
 * A real circuit's pit lane from OpenStreetMap (Phase 4): the real lane in driving order
 * (`realPitLane`, also the decorative one in scenery.ts), and the drivable one written into the
 * game layout by layout.ts (`pitLaneOf`): where it really leaves and rejoins the track, its
 * speed-limited stretch, the boxes along the real garages. See 01_docs/pitlane.md.
 */
import {
  locateOnTrack,
  runoffAt,
  MAX_PLAYERS,
  vec2,
  type PitLaneDefinition,
  type Track,
  type TrackDefinition,
  type TrackPoint,
} from '../../01_packages/shared/src/index.ts';
import type { CircuitConfig } from './circuits.ts';
import { chain, type Point } from './geometry.ts';
import { realLocator, type RealLocation } from './locate.ts';
import { osmToProfile, type CircuitProfile, type RawScenery } from './openf1.ts';
import { ownPitLane } from './ownPitLane.ts';
import { pitMouth, wrapped } from './pitMouth.ts';

export { wrapped };

/** Pit lane: width (m, real), and the pit wall between it and the track's wall (m, game). */
export const PIT_LANE_WIDTH = 12;
export const PIT_WALL = 1;
/** Each pit lane point is located within this (plus the step) along the lap of the previous one (m, real). */
const LANE_FOLLOW = 60;
/** The real pit lane speed limit (km/h) unless the circuit gives its own. */
const PIT_SPEED_LIMIT = 80;
/**
 * The real lane counts as fully beside the track from this far beyond the real asphalt (m, real):
 * half its width and a real pit wall. From there it runs behind the game's pit wall; nearer, it is
 * the entry or exit, blending from the real line across the track to there.
 */
const BESIDE_GAP = PIT_LANE_WIDTH / 2 + 1;
/** Pit buildings: within this distance of the pit lane (m, real), at least this long (m, real). */
const PIT_REACH = 80;
const MIN_BUILDING = 12;
/** Without real garages the boxes fill the speed-limited stretch but this share at each end. */
const BOX_ENDS = 0.15;
/** Lane points this close to the control point it leaves or rejoins at are left out (m, game). */
const NEAR_POINT = 3;
/**
 * The real lane is parting from the track up to this far inside the real asphalt's edge, and clear
 * of it from this far beyond (m, real).
 */
const PARTING_GAP = -3;
const CLEAR_GAP = 3;
const CUT_LEAD = 30;
/** A mouth may take up to this much of the lane beyond there, unless the circuit says (`pitMouthReach`; m, game). */
const MOUTH_REACH = 110;
/** …but it is over this long before a limit line round the boxes by the start line (m, game). */
const LIMIT_LEAD = 10;
/** The lane's points are kept at least this far apart (m, game). */
const LANE_SPACING = 4;
/** They are smoothed this many times, unless the circuit asks for more (`pitLaneSmoothing`). */
const LANE_SMOOTHING = 4;
/** A wall at least this far along the lap from the lane's point belongs to another stretch (m, game). */
const OTHER_STRETCH = 60;
/** Squeezed lane points keep this much more room (m): the lane between two of them cuts a bend. */
const SQUEEZE_MARGIN = 0.5;
/** Beside a circuit's real run-offs the lane clears the widest one this far either way (m, game). */
const RUNOFF_REACH = 12;
/** How far the lane must have stepped out to count as beside the pit wall there (0–1). */
const BESIDE_SHARE = 0.8;
/** What smoothing the lane's points may still take off its room to the pit wall (m). */
const SMOOTHING_MARGIN = 0.25;

/** The real pit lane: its points (real m) and where each is on the real circuit, in driving order. */
export interface RealPitLane {
  readonly points: readonly Point[];
  readonly located: readonly RealLocation[];
  /** −1 = left of the track, 1 = right. */
  readonly side: -1 | 1;
}

/**
 * OSM's pit lane ways (entry, lane, exit) joined into one line in the driving direction. Each point
 * is located near the previous one's station, so the lane follows one stretch even where another
 * runs close on its other side (Monaco's pits, between the start straight and the Piscine). Points
 * running back along the lap (a spur into the garages) are left out. A circuit of our own has its
 * own (`ownPitLane`).
 */
export function realPitLane(
  profile: CircuitProfile,
  circuit: CircuitConfig,
  raw: RawScenery,
): RealPitLane {
  const toProfile = osmToProfile(profile.osmFrame);
  const laneFollow = circuit.pitLaneFollow ?? LANE_FOLLOW;
  const relative = realLocator(profile, circuit, laneFollow);
  const ways = circuit.ownLap
    ? [ownPitLane(circuit, circuit.ownLap, profile)]
    : raw.features.filter((f) => f.kind === 'pitLane').map((f) => f.points.map(toProfile));
  if (ways.length === 0) throw new Error(`${circuit.name}: no pit lane in the OSM data`);
  const joined = chain(ways).reduce((longest, l) => (l.length > longest.length ? l : longest));
  const line = circuit.pitLaneStep ? split(joined, circuit.pitLaneStep) : joined;
  const follow = (ps: readonly Point[]): RealLocation[] => {
    const out: RealLocation[] = [];
    ps.forEach((p, i) => {
      if (i === 0) return out.push(relative(p));
      const step = Math.hypot(p[0] - ps[i - 1]![0], p[1] - ps[i - 1]![1]);
      return out.push(relative(p, out[i - 1]!.index, laneFollow + step));
    });
    return out;
  };
  const ats = follow(line).map((r) => r.at);
  const forward = ats.slice(1).reduce((sum, at, i) => sum + wrapped(at - ats[i]!), 0) > 0;
  const ordered = forward ? line : [...line].reverse();
  const located = follow(ordered);
  const keep = located.map(() => true);
  let last = located[0]!.at;
  located.forEach((r, i) => {
    if (i > 0 && wrapped(r.at - last) < -0.002) keep[i] = false;
    else last = r.at;
  });
  // Cut where it reaches `pitLaneEnd` along the lap (Spa's, before it rounds La Source's inside).
  const end = circuit.pitLaneEnd;
  if (end !== undefined) {
    const cut = located.findIndex((r, i) => i > 0 && wrapped(r.at - end / profile.length) > 0);
    if (cut > 0) keep.fill(false, cut);
  }
  const start = circuit.pitLaneStart;
  if (start !== undefined) {
    const from = located.findIndex((r) => wrapped(r.at - start / profile.length) >= 0);
    if (from > 0) keep.fill(false, 0, from);
  }
  const kept = located.filter((_, i) => keep[i]);
  return {
    points: ordered.filter((_, i) => keep[i]),
    located: kept,
    side: kept.reduce((sum, r) => sum + r.lateral, 0) >= 0 ? 1 : -1,
  };
}

/** `line` with every segment longer than `step` split into equal parts of at most that (m). */
function split(line: readonly Point[], step: number): Point[] {
  return line.flatMap((b, i): Point[] => {
    const a = line[i - 1];
    if (!a) return [b];
    const parts = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
    return Array.from({ length: parts }, (_, k): Point => {
      const f = (k + 1) / parts;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    });
  });
}

/** The drivable pit lane and what the tool reports about it. */
export interface PitLane {
  readonly definition: PitLaneDefinition;
  /** Lane points whose edge comes closer than the pit wall to another stretch's wall. */
  readonly conflicts: readonly {
    readonly at: number;
    readonly clearance: number;
    readonly x: number;
    readonly z: number;
  }[];
  /** Length of its centreline (m, game). */
  readonly length: number;
  /** Metres along the lane of each of `definition.points`. */
  readonly along: readonly number[];
  /** Where the boxes come from: the real pit buildings, or spread over the limited stretch. */
  readonly boxesFrom: 'pit buildings' | 'spread' | 'start line';
}

/**
 * The game's pit lane of `circuit` on its game `track` (built from `definition`). Along the lap
 * every point stays where the real one is. Across it: on the real asphalt it follows the real line
 * over the (wider) game track; fully beside the track it runs right behind the game's pit wall,
 * keeping the real lane's shape beyond that, but never nearer than the pit wall to another stretch
 * (the wider game track leaves less room: Monaco's lane, by the Piscine); in between (entry and
 * exit) it blends.
 */
export function pitLaneOf(
  circuit: CircuitConfig,
  profile: CircuitProfile,
  raw: RawScenery,
  track: Track,
  definition: TrackDefinition,
): PitLane {
  const real = realPitLane(profile, circuit, raw);
  const n = track.samples.length;
  const sampleAt = (at: number) => track.samples[((Math.round(at * n) % n) + n) % n]!;
  const laneHalf = (PIT_LANE_WIDTH * circuit.scale) / 2;
  const elevated = definition.points[0]!.height !== undefined;
  const smoothing = circuit.pitLaneSmoothing ?? LANE_SMOOTHING;
  const outset = circuit.pitLaneOutset ?? 0;

  /** How far the lane's edge at (x, z) is from the nearest wall (`among` them). */
  const wallGap = (x: number, z: number, among = (_progress: number): boolean => true): number =>
    track.walls.reduce(
      (gap, wall) =>
        among(wall.progress)
          ? Math.min(gap, segmentDistance({ x, z }, wall.a, wall.b) - laneHalf)
          : gap,
      Infinity,
    );
  /** The same from the walls of every other stretch than `at`'s, beyond the pit wall. */
  const room = (x: number, z: number, at: number): number =>
    wallGap(
      x,
      z,
      (progress) => Math.abs(wrapped(progress / track.length - at)) * track.length >= OTHER_STRETCH,
    ) - PIT_WALL;
  /**
   * The run-off on the lane's side round `at` (m): the widest within RUNOFF_REACH, so the lane
   * clears the wall as it steps out.
   */
  const runoff = (at: number): number => {
    const reach = Math.round((RUNOFF_REACH * n) / track.length);
    const widths = Array.from({ length: 2 * reach + 1 }, (_, i) =>
      runoffAt(
        track,
        real.side > 0 ? 'right' : 'left',
        (((Math.round(at * n) + i - reach) % n) + n) % n,
      ),
    );
    return Math.max(...widths);
  };
  // Each real point's place across the track (signed offset from the centreline): `base` with the
  // real lane's shape beyond the pit wall, `floor` right behind the pit wall.
  const placed = real.located.map((located) => {
    const r = { ...located, edgeGap: located.edgeGap + outset };
    const s = sampleAt(r.at);
    const beside = smoothstep(r.edgeGap / BESIDE_GAP);
    // Nearer than that, down to right beside the track: its mouths take over from there.
    const onTrack = s.halfWidth + laneHalf;
    const wall = s.halfWidth + runoff(r.at) + PIT_WALL + laneHalf;
    // Beyond the pit wall, where the real lane is.
    const extra = Math.max(0, s.halfWidth + r.edgeGap * circuit.scale - wall);
    return {
      r,
      s,
      floor: (1 - beside) * onTrack + beside * wall,
      base: (1 - beside) * onTrack + beside * (wall + extra),
      // Never nearer than right behind the pit wall, however smoothed.
      least: beside > BESIDE_SHARE ? wall + SMOOTHING_MARGIN : 0,
    };
  });
  const at = (p: (typeof placed)[number], offset: number): { x: number; z: number } => ({
    x: p.s.position.x + p.s.normal.x * real.side * offset,
    z: p.s.position.z + p.s.normal.z * real.side * offset,
  });
  // The real points that land on the same spot thinned out, and the offsets smoothed along the
  // lane, so its walls never fold where it steps behind the pit wall.
  let kept = placed.reduce<typeof placed>((list, p) => {
    const last = list[list.length - 1];
    const [a, b] = [last && at(last, last.base), at(p, p.base)];
    return !a || Math.hypot(b.x - a.x, b.z - a.z) >= LANE_SPACING ? [...list, p] : list;
  }, []);
  for (let k = 0; k < smoothing; k++) {
    kept = kept.map((p, i) => {
      const a = kept[i - 1];
      const b = kept[i + 1];
      if (!a || !b) return p;
      return {
        ...p,
        floor: Math.max(p.least, (a.floor + 2 * p.floor + b.floor) / 4),
        base: Math.max(p.least, (a.base + 2 * p.base + b.base) / 4),
      };
    });
  }
  const spaced = kept.map((p) => {
    // Squeezed back towards its own track while another stretch is too close (not past the wall).
    let offset = p.base;
    for (let round = 0; round < 8 && offset > p.floor; round++) {
      const { x, z } = at(p, offset);
      const short = room(x, z, p.r.at) - SQUEEZE_MARGIN;
      if (short >= 0) break;
      offset = Math.max(p.floor, offset + short);
    }
    return { at: p.r.at, gap: p.r.edgeGap, ...at(p, offset) };
  });
  // The lane's points smoothed too (Monaco's turns away from La Rascasse tighter than its
  // half-width), each only where it keeps its room from the other stretches.
  for (let k = 0; k < smoothing; k++) {
    const before = spaced.map((p) => ({ x: p.x, z: p.z }));
    spaced.forEach((p, i) => {
      const a = before[i - 1];
      const b = before[i + 1];
      if (!a || !b) return;
      const x = (a.x + 2 * before[i]!.x + b.x) / 4;
      const z = (a.z + 2 * before[i]!.z + b.z) / 4;
      if (room(x, z, p.at) < SQUEEZE_MARGIN) return;
      p.x = x;
      p.z = z;
    });
  }

  const atLine = circuit.pitBoxesAtLine;
  const lineSpan = atLine ? (MAX_PLAYERS - 1) * atLine.spacing : 0;
  /** Metres along `line` (the lane from either end) from its point `i` to where it passes the start line. */
  const toLine = (line: readonly { x: number; z: number }[], i: number): number => {
    const away = line.map((p) =>
      Math.abs(wrapped(locateOnTrack(track, vec2(p.x, p.z)).distance / track.length)),
    );
    const crossing = away.indexOf(Math.min(...away));
    return (
      Math.sign(crossing - i) *
      polylineLength(
        line
          .slice(Math.min(i, crossing), Math.max(i, crossing) + 1)
          .map((p) => [p.x, p.z] as const),
      )
    );
  };
  /** Whether the lane is clear of the track's own wall there, behind it. */
  const behindWall = (p: { x: number; z: number }): boolean => {
    const { lateral, halfWidth, index } = locateOnTrack(track, vec2(p.x, p.z));
    const wall = halfWidth + runoffAt(track, real.side > 0 ? 'right' : 'left', index);
    return Math.abs(lateral) >= wall && wallGap(p.x, p.z) >= 0.95 * PIT_WALL;
  };
  // Its two mouths, drawn from the track inwards: where the real lane parts from the track's
  // middle, and from where it is clear of it.
  const withMouth = (
    lane: readonly (typeof spaced)[number][],
    way: 1 | -1,
  ): (typeof spaced)[number][] => {
    const located = way > 0 ? real.located : [...real.located].reverse();
    const parted = located.findIndex((r) => r.edgeGap > PARTING_GAP);
    const realAt = located[0]!.at;
    // A lane cut short (`pitLaneStart`, `pitLaneEnd`) may part a little further in.
    const parting = parted > 0 ? located[parted - 1]!.at : realAt + (way * CUT_LEAD) / track.length;
    const realGap = (at: number): number => {
      const k = located.findIndex((r) => way * wrapped(r.at - at) >= 0);
      if (k < 0) return Infinity;
      if (k === 0) return -Infinity;
      const [a, b] = [located[k - 1]!, located[k]!];
      const f = wrapped(at - a.at) / (wrapped(b.at - a.at) || 1);
      return (a.edgeGap + (b.edgeGap - a.edgeGap) * f) * circuit.scale;
    };
    const out = lane.findIndex((p) => p.gap >= CLEAR_GAP);
    // As far as it may reach along the lane, but never past a limit line by the start line.
    let [last, reached] = [out, 0];
    while (last + 2 < lane.length) {
      const [a, b] = [lane[last]!, lane[last + 1]!];
      reached += Math.hypot(b.x - a.x, b.z - a.z);
      if (
        reached > (circuit.pitMouthReach ?? MOUTH_REACH) ||
        (atLine &&
          toLine(lane, last + 1) <
            lineSpan / 2 + atLine.margin + LIMIT_LEAD - way * (atLine.shift ?? 0))
      )
        break;
      last++;
    }
    const fits = (p: { x: number; z: number }, at: number): boolean =>
      room(p.x, p.z, at) >= SQUEEZE_MARGIN;
    const options = {
      track,
      side: real.side,
      way,
      laneHalf,
      realAt,
      parting,
      realGap,
      out,
      last,
      fits,
    };
    return pitMouth(lane, options).map((p) => ({ gap: realGap(p.at) / circuit.scale, ...p }));
  };
  const entered = withMouth(spaced, 1);
  const lane = withMouth([...entered].reverse(), -1).reverse();

  // The main-loop control points it leaves after and rejoins before; the points between them.
  const pointAt = definition.points.map((p) => locateOnTrack(track, p.at).distance / track.length);
  const atOf = (i: number): number => pointAt[i]!;
  const [firstAt, lastAt] = [lane[0]!.at, lane[lane.length - 1]!.at];
  const indices = definition.points.map((_, i) => i);
  const fromPoint = indices.reduce(
    (best, i) => {
      const d = wrapped(atOf(i) - firstAt);
      return d < 0 && d > wrapped(atOf(best) - firstAt) ? i : best;
    },
    indices.find((i) => wrapped(atOf(i) - firstAt) < 0)!,
  );
  const toPoint = indices.reduce(
    (best, i) => {
      const d = wrapped(atOf(i) - lastAt);
      return d > 0 && d < wrapped(atOf(best) - lastAt) ? i : best;
    },
    indices.find((i) => wrapped(atOf(i) - lastAt) > 0)!,
  );
  const near = (p: { x: number; z: number }, i: number): boolean => {
    const { at } = definition.points[i]!;
    return Math.hypot(p.x - at.x, p.z - at.z) < NEAR_POINT;
  };
  const span = wrapped(atOf(toPoint) - atOf(fromPoint));
  const inside = lane.filter((p) => {
    const d = wrapped(p.at - atOf(fromPoint));
    return d > 0 && d < span && !near(p, fromPoint) && !near(p, toPoint);
  });
  // Metres along the lane: from where it leaves the main loop, through its points.
  const start = definition.points[fromPoint]!.at;
  const along: number[] = [];
  inside.forEach((p, i) => {
    const prev = i === 0 ? start : inside[i - 1]!;
    along.push((i === 0 ? 0 : along[i - 1]!) + Math.hypot(p.x - prev.x, p.z - prev.z));
  });

  const heights =
    elevated && circuit.pitLaneMaxGrade !== undefined
      ? gentleHeights(track, definition, inside, along, fromPoint, toPoint, circuit.pitLaneMaxGrade)
      : inside.map((p) => sampleAt(p.at).height);
  const width = round(2 * laneHalf, 1);
  const points: TrackPoint[] = inside.map((p, i) => ({
    at: vec2(round(p.x, 2), round(p.z, 2)),
    width,
    ...(elevated && { height: round(heights[i]!, 2) }),
  }));

  // The speed-limited stretch: where the real lane runs fully beside the track.
  const besideIndices = inside.flatMap((p, i) => (p.gap >= BESIDE_GAP && behindWall(p) ? [i] : []));
  if (besideIndices.length < 2) {
    throw new Error(`${circuit.name}: the pit lane is never beside the track`);
  }
  // At the start line instead (`pitBoxesAtLine`): the boxes close together round where the lane
  // passes it, the limit lines just beyond the first and last.
  const line = atLine && alongAtLine(track, inside, along) + (atLine.shift ?? 0);
  const limit = atLine
    ? { from: line! - lineSpan / 2 - atLine.margin, to: line! + lineSpan / 2 + atLine.margin }
    : {
        from: along[besideIndices[0]!]!,
        to: along[besideIndices[besideIndices.length - 1]!]!,
      };
  /** Metres along the lane where it is beside lap fraction `at` (along its limited stretch). */
  const alongAt = (at: number): number => {
    const ats = besideIndices.map((i) => wrapped(inside[i]!.at - inside[besideIndices[0]!]!.at));
    const d = wrapped(at - inside[besideIndices[0]!]!.at);
    const k = ats.findIndex((a, j) => j + 1 < ats.length && d >= a && d <= ats[j + 1]!);
    if (k < 0) return d < 0 ? limit.from : limit.to;
    const f = (d - ats[k]!) / (ats[k + 1]! - ats[k]! || 1);
    const a = along[besideIndices[k]!]!;
    return a + (along[besideIndices[k + 1]!]! - a) * f;
  };

  // Boxes along the real pit buildings (OSM), else spread over the limited stretch.
  const toProfile = osmToProfile(profile.osmFrame);
  const relative = realLocator(profile, circuit, PIT_REACH);
  const garages = circuit.town
    ? []
    : raw.features
        .filter((f) => f.kind === 'building')
        .map((f) => f.points.map(toProfile))
        .filter(
          (ps) =>
            ps.every((p) =>
              real.points.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < PIT_REACH),
            ) && polylineLength(ps) / 2 >= MIN_BUILDING,
        )
        .flatMap((ps) => ps.map((p) => relative(p)))
        .filter((r) => Math.sign(r.lateral) === real.side)
        .map((r) => alongAt(r.at));
  const limitLength = limit.to - limit.from;
  const fromReal =
    garages.length > 0 && Math.max(...garages) - Math.min(...garages) > 0.3 * limitLength;
  const [boxFrom, boxTo] = fromReal
    ? [Math.min(...garages), Math.max(...garages)]
    : [limit.from + BOX_ENDS * limitLength, limit.to - BOX_ENDS * limitLength];
  const row = circuit.pitBoxRow;
  const boxes = Array.from({ length: MAX_PLAYERS }, (_, i) =>
    row
      ? round(alongAt(row.middle / profile.length) + (i - (MAX_PLAYERS - 1) / 2) * row.spacing, 1)
      : atLine
        ? round(line! - lineSpan / 2 + i * atLine.spacing, 1)
        : round(boxFrom + ((i + 0.5) / MAX_PLAYERS) * (boxTo - boxFrom), 1),
  );

  // Checks: every ~2 m of the lane, its edge stays clear of every other stretch's wall.
  const dense = densify([...inside.map((p) => ({ at: p.at, x: p.x, z: p.z }))], 2);
  const conflicts = dense.flatMap((p) => {
    const clearance = room(p.x, p.z, p.at) + PIT_WALL;
    return clearance < PIT_WALL
      ? [{ at: round(p.at, 5), clearance: round(clearance, 1), x: p.x, z: p.z }]
      : [];
  });

  return {
    definition: {
      side: real.side > 0 ? 'right' : 'left',
      ...(circuit.pitGaragesInside && { garagesInside: true }),
      fromPoint,
      toPoint,
      points,
      limit: { from: round(limit.from, 1), to: round(limit.to, 1) },
      speedLimit: round(((circuit.pitSpeedLimit ?? PIT_SPEED_LIMIT) / 3.6) * circuit.scale, 2),
      boxes,
    },
    conflicts,
    length: polylineLength(inside.map((p) => [p.x, p.z] as const)),
    along,
    boxesFrom: row
      ? 'pit buildings'
      : atLine
        ? 'start line'
        : fromReal
          ? 'pit buildings'
          : 'spread',
  };
}

/**
 * Metres along the lane where it passes the start line: where its points, located on the track,
 * go over lap fraction 0 (the points' own `at` lag behind on a smoothed lane).
 */
function alongAtLine(
  track: Track,
  inside: readonly { x: number; z: number }[],
  along: readonly number[],
): number {
  const ats = inside.map((p) =>
    wrapped(locateOnTrack(track, vec2(p.x, p.z)).distance / track.length),
  );
  const k = ats.findIndex((a, i) => {
    const b = ats[i + 1];
    return b !== undefined && a <= 0 && b > 0 && b - a < 0.1;
  });
  if (k < 0) throw new Error('the pit lane never passes the start line');
  const [a, b] = [ats[k]!, ats[k + 1]!];
  return along[k]! + ((along[k + 1]! - along[k]!) * -a) / (b - a);
}

/** Smoothing passes over the lane's heights, each averaging a point with its neighbours. */
const HEIGHT_SMOOTHING = 12;
/** A lane point's own stretch: the track this far either way along the lap of its fraction (m). */
const OWN_STRETCH = 150;

/**
 * The lane's heights (`pitLaneMaxGrade`): each point at the height of its own stretch's nearest
 * sample (within OWN_STRETCH m along the lap of its lap fraction: never the stretch on its other
 * side), so it runs level with the track beside it; smoothed, then never steeper than `maxGrade`
 * (a pass each way), its ends at the heights of the main-loop points it leaves and rejoins.
 */
function gentleHeights(
  track: Track,
  definition: TrackDefinition,
  inside: readonly { at: number; x: number; z: number }[],
  along: readonly number[],
  fromPoint: number,
  toPoint: number,
  maxGrade: number,
): number[] {
  const from = definition.points[fromPoint]!;
  const to = definition.points[toPoint]!;
  const end =
    along[along.length - 1]! +
    Math.hypot(to.at.x - inside[inside.length - 1]!.x, to.at.z - inside[inside.length - 1]!.z);
  const d = [0, ...along, end];
  let h = [from.height ?? 0, ...inside.map((p) => ownStretchHeight(track, p)), to.height ?? 0];
  for (let k = 0; k < HEIGHT_SMOOTHING; k++) {
    h = h.map((v, i) => (i === 0 || i === h.length - 1 ? v : (h[i - 1]! + 2 * v + h[i + 1]!) / 4));
  }
  // Grade-limited from either end, then the two averaged (still within the grade): a step between
  // two stretches (São Paulo's, between the top and the bottom of the Senna S) is ramped across
  // evenly, the lane half above one and half below the other, not all on one side.
  const limited = (order: 'forward' | 'back'): number[] => {
    const out = [...h];
    const clamp = (i: number, j: number): void => {
      const rise = maxGrade * Math.abs(d[i]! - d[j]!);
      out[i] = Math.min(out[j]! + rise, Math.max(out[j]! - rise, out[i]!));
    };
    const forward = (): void => {
      for (let i = 1; i < out.length - 1; i++) clamp(i, i - 1);
    };
    const back = (): void => {
      for (let i = out.length - 2; i > 0; i--) clamp(i, i + 1);
    };
    if (order === 'forward') {
      forward();
      back();
    } else {
      back();
      forward();
    }
    return out;
  };
  const [a, b] = [limited('forward'), limited('back')];
  return a.slice(1, -1).map((v, i) => (v + b[i + 1]!) / 2);
}

/** Height of the sample of `p`'s own stretch nearest it (see OWN_STRETCH). */
function ownStretchHeight(track: Track, p: { at: number; x: number; z: number }): number {
  let best = { gap: Infinity, height: 0 };
  for (const s of track.samples) {
    if (Math.abs(wrapped(s.distance / track.length - p.at)) * track.length > OWN_STRETCH) continue;
    const gap = Math.hypot(s.position.x - p.x, s.position.z - p.z);
    if (gap < best.gap) best = { gap, height: s.height };
  }
  return best.height;
}

/** 0 → 0, 1 → 1, smooth at both ends; clamped. */
function smoothstep(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

function polylineLength(ps: readonly Point[]): number {
  return ps.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - ps[i]![0], p[1] - ps[i]![1]), 0);
}

/** Points every ~`step` m along the lane, with their lap fractions interpolated. */
function densify(
  ps: readonly { at: number; x: number; z: number }[],
  step: number,
): { at: number; x: number; z: number }[] {
  const out: { at: number; x: number; z: number }[] = [];
  ps.forEach((p, i) => {
    const q = ps[i + 1];
    if (!q) return out.push(p);
    const count = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / step));
    const dAt = wrapped(q.at - p.at);
    for (let k = 0; k < count; k++) {
      const f = k / count;
      out.push({ at: p.at + dAt * f, x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f });
    }
    return undefined;
  });
  return out;
}

function segmentDistance(
  p: { x: number; z: number },
  a: { x: number; z: number },
  b: { x: number; z: number },
): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)),
  );
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

function round(value: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}
