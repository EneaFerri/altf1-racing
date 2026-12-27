/**
 * The pit lane's entry and exit (`pitMouth`), as the real ones are: the lane peels off the track
 * with its outer edge flush with the track's, bending as gently as it can until it is behind the
 * pit wall, and comes back the same way. See 01_docs/pitlane.md#entry-and-exit.
 */
import { runoffAt, type Track } from '../../01_packages/shared/src/index.ts';

export interface Spot {
  readonly x: number;
  readonly z: number;
}

/** A point of the lane: the lap fraction it is beside, and how far the real lane is out there. */
export interface LanePoint extends Spot {
  readonly at: number;
}

export interface MouthOptions {
  readonly track: Track;
  /** −1 = the lane is left of the track, 1 = right. */
  readonly side: -1 | 1;
  /** 1 = the entry, −1 = the exit: the lane from the track inwards runs with, against the lap. */
  readonly way: 1 | -1;
  readonly laneHalf: number;
  /** The lap fractions where the real lane begins (ends, at the exit) and where it is parting from the track. */
  readonly realAt: number;
  readonly parting: number;
  /** How far beyond the asphalt's edge the real lane's centre is beside lap fraction `at` (m, game). */
  readonly realGap: (at: number) => number;
  /** The first of the lane's points where the real lane is clear of the track, and the last one it may join. */
  readonly out: number;
  readonly last: number;
  /** Whether the lane has room at a point beside lap fraction `at` (other stretches' walls). */
  readonly fits: (p: Spot, at: number) => boolean;
}

/** Tried: leaving the track every STEP m, from REACH m before the real place (m, game). */
const STEP = 3;
const REACH = 90;
/** How far each curve pulls along its two tangents (shares of its chord). */
const PULLS = [0.6, 0.8, 1, 1.25, 1.5];
/** The curve is measured in this many pieces, and written into the lane as points this far apart (m). */
const PIECES = 24;
const SPACING = 9;
/**
 * What makes a mouth good: little bending (∫ curvature² along it) for its length, close to the real
 * place (all per m). LENGTH makes a 16 m step aside about 120 m long.
 */
const LENGTH = 6e-5;
const AWAY = 1.2e-4;
/** …and out of the track where the real one is (per m² nearer it than STRAY m, per m). */
const ON_TRACK = 4e-5;
const STRAY = 1.5;
/** Bends tighter than this count for more and more (m). */
const TIGHT = 22;
/** On the track the lane moves over from its middle in LEAD m, and OVER more for each metre across. */
const LEAD = 12;
const OVER = 5;
/** The lane's outer edge may cut inside the track's by this much on the way out (m). */
const CUT = 0.6;
/** Its other edge stays this far inside the track's own walls until it leaves it (m). */
const WALL_MARGIN = 0.4;

/** The lane from the track inwards with its mouth redrawn: the curve's points, then its own. */
export function pitMouth(lane: readonly LanePoint[], options: MouthOptions): LanePoint[] {
  const { track, side, way, laneHalf, realAt, parting, realGap, out, last, fits } = options;
  const n = track.samples.length;
  const sample = (i: number) => track.samples[((i % n) + n) % n]!;
  const spacing = track.length / n;
  /** Metres of lap from the real place to lap fraction `at`, inwards. */
  const inwards = (at: number): number => way * wrapped(at - realAt) * track.length;
  /** The nearest the lane's centre may come to the far wall, where the track is narrower than it. */
  const nearest = (i: number): number =>
    laneHalf + WALL_MARGIN - sample(i).halfWidth - farRunoff(((i % n) + n) % n);
  const farRunoff = (i: number): number => runoffAt(track, side > 0 ? 'left' : 'right', i);
  /** The lane's centre with its outer edge on the track's (never past the track's middle). */
  const flush = (i: number): number => Math.max(0, sample(i).halfWidth - laneHalf, nearest(i));
  /** The point `offset` m to the lane's side of the track's middle. */
  const beside = (i: number, offset: number): Spot => {
    const { position, normal } = sample(i);
    return { x: position.x + normal.x * side * offset, z: position.z + normal.z * side * offset };
  };
  /** The track's own bending from `u` to `to` m inwards of the real place. */
  const corners = (u: number, to: number): number => {
    let sum = 0;
    for (let v = to; v > u; v -= spacing) {
      sum += tight(sample(Math.round(realAt * n) + Math.round((way * v) / spacing)).curvature);
    }
    return sum * spacing;
  };

  // The lane's own bending from each point on to `last`, so that joining it later is a fair choice.
  const bending = lane.map((_, i) => (i > 0 && i < last ? bendAt(lane, i) : 0));
  const rest = lane.map((_, i) => bending.slice(i + 1, last).reduce((a, b) => a + b, 0));

  const tries: { cost: number; curve: Spot[]; first: number; join: number }[] = [];
  for (let u = -REACH; u <= Math.max(0, inwards(parting)); u += STEP) {
    const first = Math.round(realAt * n) + Math.round((way * u) / spacing);
    const s = sample(first);
    if (s.bank !== 0) continue;
    // A mouth never reaches back past a corner, nor opens in the middle of one.
    const away = AWAY * Math.max(0, -u) + corners(u - LEAD, Math.max(0, u));
    const from = beside(first, flush(first));
    for (let join = out; join <= last; join++) {
      const to = lane[join]!;
      if (inwards(to.at) <= u) continue;
      const [before, after] = [lane[Math.max(0, join - 1)]!, lane[join + 1]!];
      const chord = Math.hypot(to.x - from.x, to.z - from.z);
      const ahead = Math.hypot(after.x - before.x, after.z - before.z);
      const beyond = length(lane.slice(out, join + 1));
      for (const a of PULLS) {
        for (const b of PULLS) {
          const curve = hermite(
            from,
            { x: s.tangent.x * way * chord * a, z: s.tangent.z * way * chord * a },
            to,
            {
              x: ((after.x - before.x) / ahead) * chord * b,
              z: ((after.z - before.z) / ahead) * chord * b,
            },
          );
          const bend = curve.reduce((sum, _, i) => sum + bendAt(curve, i), 0);
          const cost = bend + rest[join]! + LENGTH * (length(curve) + beyond) + away;
          tries.push({ cost, curve, first, join });
        }
      }
    }
  }
  tries.sort((a, b) => a.cost - b.cost);

  /** The curve's points beside the track; undefined if it cuts across it or has no room. */
  const placed = ({ curve, first, join }: (typeof tries)[number]): LanePoint[] | undefined => {
    const reach = Math.ceil((Math.abs(inwards(lane[join]!.at)) + length(curve)) / spacing);
    let near = first;
    const points: LanePoint[] = [];
    for (const p of curve) {
      let best = Infinity;
      const start = near;
      for (let k = 0; k <= reach; k++) {
        const c = sample(start + way * k).position;
        const d = Math.hypot(p.x - c.x, p.z - c.z);
        if (d < best) [best, near] = [d, start + way * k];
        else if (d > best + 40) break;
      }
      const at = sample(near).distance / track.length;
      if (across(p, near) < Math.max(flush(near) - CUT, nearest(near)) || !fits(p, at)) {
        return undefined;
      }
      points.push({ ...p, at });
    }
    return points;
  };
  const across = (p: Spot, i: number): number => {
    const { position, normal } = sample(i);
    return side * ((p.x - position.x) * normal.x + (p.z - position.z) * normal.z);
  };
  /** What it costs that the lane is on the track where the real one is out of it. */
  const onTrack = (points: readonly LanePoint[]): number =>
    points.slice(1).reduce((sum, p, i) => {
      const s = sample(Math.round(p.at * n));
      const short =
        s.halfWidth + Math.min(0, realGap(p.at)) - STRAY - across(p, Math.round(p.at * n));
      const step = Math.hypot(p.x - points[i]!.x, p.z - points[i]!.z);
      return sum + ON_TRACK * Math.max(0, short) ** 2 * step;
    }, 0);

  let best: { cost: number; points: LanePoint[]; first: number; join: number } | undefined;
  for (const t of tries) {
    if (best && t.cost >= best.cost) break;
    const points = placed(t);
    if (!points) continue;
    const cost = t.cost + onTrack(points);
    if (!best || cost < best.cost) best = { cost, points, first: t.first, join: t.join };
  }
  if (!best) throw new Error('the pit lane has no way in from the track');
  const { points, first, join } = best;
  const count = Math.max(2, Math.round(length(points) / SPACING));
  const chosen = Array.from(
    { length: count },
    (_, i) => points[Math.round((i / count) * (points.length - 1))]!,
  );
  // Along the track to there, from its middle to its edge.
  const lead = LEAD + OVER * flush(first);
  const steps = Math.round(lead / SPACING);
  const over = Array.from({ length: steps }, (_, k): LanePoint => {
    const f = k / steps;
    const i = first - way * Math.round((lead * (1 - f)) / spacing);
    const at = sample(i).distance / track.length;
    return { ...beside(i, flush(i) * f * f * (3 - 2 * f)), at };
  });
  return [...over, ...chosen, ...lane.slice(join)];
}

/** A lap fraction difference brought into (-0.5, 0.5]: the short way round the lap. */
export const wrapped = (d: number): number => (((d % 1) + 1.5) % 1) - 0.5;

/** The cubic from `a` to `b` leaving along `ta` and arriving along `tb`, as PIECES + 1 points. */
function hermite(a: Spot, ta: Spot, b: Spot, tb: Spot): Spot[] {
  return Array.from({ length: PIECES + 1 }, (_, k) => {
    const t = k / PIECES;
    const [t2, t3] = [t * t, t * t * t];
    const [ha, hta, hb, htb] = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, 3 * t2 - 2 * t3, t3 - t2];
    return {
      x: ha * a.x + hta * ta.x + hb * b.x + htb * tb.x,
      z: ha * a.z + hta * ta.z + hb * b.z + htb * tb.z,
    };
  });
}

/** Bending per metre at a curvature (1/m): its square, more where it is tight. */
const tight = (curvature: number): number => curvature ** 2 * (1 + (curvature * TIGHT) ** 2);

/** Bending of the line at its point `i` (`tight` × length); 0 at its ends. */
function bendAt(line: readonly Spot[], i: number): number {
  const [a, b, c] = [line[i - 1], line[i]!, line[i + 1]];
  if (!a || !c) return 0;
  const turn = Math.atan2(
    (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x),
    (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z),
  );
  const span = (Math.hypot(b.x - a.x, b.z - a.z) + Math.hypot(c.x - b.x, c.z - b.z)) / 2;
  return span > 0 ? tight(turn / span) * span : Infinity;
}

function length(line: readonly Spot[]): number {
  return line
    .slice(1)
    .reduce((sum, p, i) => sum + Math.hypot(p.x - line[i]!.x, p.z - line[i]!.z), 0);
}
