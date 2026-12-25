/**
 * A town circuit's shops (`CircuitConfig.shops`: Piacenza): OSM's shops, bars, banks… beside the
 * lap, each set on the front of its own building, side by side, for the web and the Mac to draw
 * (01_docs/themes.md#shop-fronts). Pure.
 */
import { insidePolygon, type Point } from './geometry.ts';
import type { ShopTrade } from './openf1.ts';

export interface Shop {
  readonly name: string;
  readonly trade: ShopTrade;
  readonly at: Point;
  /** Its front's width (m), when known. */
  readonly width?: number;
}

/** A shop's front: its middle at street level, the way it faces (+z = (sin, cos)), its width (m). */
export interface ShopFront {
  /** '' for a window without a name (`fill`). */
  readonly name: string;
  readonly trade: ShopTrade;
  readonly at: Point;
  readonly yaw: number;
  readonly width: number;
  /** Free ground before it, up to the circuit's barrier (m, at most MOST_ROOM). */
  readonly room: number;
}

/** A front is looked for this far from the shop's own point, and is seen from the lap this far (m). */
const FRONT_REACH = 16;
const SIGHT = 75;
/** A shop front: usual and least width, the wall left between two (m). */
const WIDE = 6;
const NARROW = 3;
const GAP = 0.4;
/** Edges of a building turning less than this are one front (rad). */
const SAME_FRONT = 0.35;
/** A shop pushed further than this along its front by its neighbours is left out (m). */
const MOST_PUSH = 14;
const MOST_ROOM = 4;
/** Least ground before a front: on a bending wall it is narrower instead (m). */
const LEAST_ROOM = 0.2;
/** Most a wall may bulge through a straight front: beyond, the front is narrower (m). */
const MOST_BULGE = 0.25;

/** Shops without a name of theirs, on the walls left between the others (`fill`). */
const NAMELESS: readonly ShopTrade[] = [
  'fashion',
  'home',
  'beauty',
  'fashion',
  'books',
  'jewellery',
];
/** One of them: the least wall it needs, and how much of it one takes at most (m). */
const FILL_LEAST = 3.8;
const FILL_MOST = 7;

interface Front {
  readonly points: Point[];
  readonly length: number;
  readonly shops: { shop: Shop; u: number }[];
}

const distance = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Whether the segments `a`–`b` and `c`–`d` cross. */
function crosses(a: Point, b: Point, c: Point, d: Point): boolean {
  const turn = (p: Point, q: Point, r: Point): number =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

/** Where `p` is nearest to the segment `a`–`b`: how far along (0–1), and how far from it (m). */
function nearest(p: Point, a: Point, b: Point): { f: number; d: number } {
  const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
  const f = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (ex * ex + ey * ey || 1)),
  );
  return { f, d: distance(p, [a[0] + ex * f, a[1] + ey * f]) };
}

/** The point `u` m along `line`. */
function along(line: readonly Point[], u: number): Point {
  let left = Math.max(0, u);
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const l = distance(a, b);
    if (left <= l || i === line.length - 1) {
      const f = l > 0 ? Math.min(1, left / l) : 0;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    left -= l;
  }
  return line[0]!;
}

/**
 * The fronts of `shops` on the `buildings` (outlines, one way round or the other) seen from `road`,
 * the lap's middle; `clear` gives a point's distance beyond the barrier. Where `fill` says so, the
 * walls between them are windows without a name. `bare` buildings have none (a church).
 */
export function shopFronts(
  shops: readonly Shop[],
  buildings: readonly (readonly Point[])[],
  road: readonly Point[],
  clear: (p: Point) => number,
  fill: (p: Point) => boolean,
  bare: (ring: readonly Point[]) => boolean,
): ShopFront[] {
  const near = buildings.filter((ring) =>
    ring.some((p) => road.some((q) => distance(p, q) < SIGHT)),
  );
  /** Whether `p`, just off a front, sees the lap: nothing built between them. */
  const seesRoad = (p: Point): boolean => {
    if (near.some((ring) => insidePolygon(p, ring))) return false;
    const walls = near.filter((ring) => ring.some((q) => distance(p, q) < SIGHT * 1.3));
    return road.some(
      (q, i) =>
        i % 3 === 0 &&
        distance(p, q) < SIGHT &&
        !walls.some((ring) => ring.some((a, k) => crosses(p, q, a, ring[(k + 1) % ring.length]!))),
    );
  };

  /** Which way round each outline runs: 1 or -1. */
  const ways = near.map((ring) =>
    Math.sign(
      ring.reduce((sum, [x, z], i) => {
        const [bx, bz] = ring[(i + 1) % ring.length]!;
        return sum + x * bz - bx * z;
      }, 0),
    ),
  );
  /** The point `f` of the way along the edge `a`–`b`, just off the wall. */
  const before = (a: Point, b: Point, f: number, k: number): Point => {
    const l = distance(a, b);
    return [
      a[0] + (b[0] - a[0]) * f + ((b[1] - a[1]) / l) * k * 0.8,
      a[1] + (b[1] - a[1]) * f - ((b[0] - a[0]) / l) * k * 0.8,
    ];
  };

  const fronts: Front[] = [];
  /** Each edge's front, by outline and edge: a wall belongs to one front only. */
  const owners = new Map<string, Front>();
  /** The whole front of edge `i` of outline `r`: the edges before and after it that hardly turn. */
  const frontOf = (r: number, i: number): Front => {
    const ring = near[r]!;
    const n = ring.length;
    const keyOf = (j: number): string => `${r}:${(j + n) % n}`;
    const owner = owners.get(keyOf(i));
    if (owner) return owner;
    const heading = (j: number): number => {
      const [a, b] = [ring[(j + n) % n]!, ring[(j + 1 + n) % n]!];
      return Math.atan2(b[1] - a[1], b[0] - a[0]);
    };
    const bend = (j: number): number =>
      Math.abs(Math.atan2(Math.sin(heading(j) - heading(i)), Math.cos(heading(j) - heading(i))));
    let [from, to] = [i, i];
    while (from > i - n + 1 && bend(from - 1) < SAME_FRONT && !owners.has(keyOf(from - 1))) from--;
    while (to < from + n - 1 && bend(to + 1) < SAME_FRONT && !owners.has(keyOf(to + 1))) to++;
    const line = Array.from({ length: to - from + 2 }, (_, j) => ring[(from + j + n * 2) % n]!);
    // One way round for all: a front's outside is on its right.
    const points = ways[r]! > 0 ? line : line.reverse();
    const length = points.slice(1).reduce((sum, p, j) => sum + distance(p, points[j]!), 0);
    const front: Front = { points, length, shops: [] };
    for (let j = from; j <= to; j++) owners.set(keyOf(j), front);
    fronts.push(front);
    return front;
  };

  for (const shop of shops) {
    // The nearest edge that faces the lap.
    const edges = near.flatMap((ring, r) => {
      if (bare(ring)) return [];
      return ring.flatMap((a, i) => {
        const b = ring[(i + 1) % ring.length]!;
        const to = nearest(shop.at, a, b);
        return to.d < FRONT_REACH && distance(a, b) > 0.2
          ? [{ r, i, a, b, ...to, k: ways[r]! }]
          : [];
      });
    });
    edges.sort((a, b) => a.d - b.d);
    const edge = edges.find(({ a, b, f, k }) => {
      const l = distance(a, b);
      const g = Math.max(Math.min(0.5, 1 / l), Math.min(1 - Math.min(0.5, 1 / l), f));
      return seesRoad(before(a, b, g, k));
    });
    if (!edge) continue;
    const front = frontOf(edge.r, edge.i);
    // Where the shop is along it.
    let [best, at, walked] = [Infinity, 0, 0];
    front.points.slice(1).forEach((b, j) => {
      const a = front.points[j]!;
      const { f, d } = nearest(shop.at, a, b);
      if (d < best) [best, at] = [d, walked + f * distance(a, b)];
      walked += distance(a, b);
    });
    front.shops.push({ shop, u: at });
  }

  near.forEach((ring, r) =>
    ring.forEach((a, i) => {
      if (bare(ring)) return;
      const b = ring[(i + 1) % ring.length]!;
      if (distance(a, b) < FILL_LEAST) return;
      const off = before(a, b, 0.5, ways[r]!);
      if (fill(off) && seesRoad(off)) frontOf(r, i);
    }),
  );

  const placed = fronts.flatMap((front) => {
    const room = front.length - GAP;
    // Side by side in their real order, narrower where they are many; the last ones left out where
    // even the narrowest don't fit.
    const list = [...front.shops].sort((a, b) => a.u - b.u);
    while (list.length * (NARROW + GAP) > room && list.length > 0) list.pop();
    const wish = list.map(({ shop }) => shop.width ?? WIDE);
    const most = room - list.length * GAP;
    const sum = wish.reduce((a, b) => a + b, 0);
    const widths = wish.map((w) =>
      sum <= most
        ? w
        : NARROW + ((w - NARROW) * (most - list.length * NARROW)) / (sum - list.length * NARROW),
    );
    const at = list.map(({ u }) => u);
    for (let i = 0; i < at.length; i++) {
      const least =
        i === 0 ? GAP + widths[0]! / 2 : at[i - 1]! + (widths[i - 1]! + widths[i]!) / 2 + GAP;
      at[i] = Math.max(at[i]!, least);
    }
    for (let i = at.length - 1; i >= 0; i--) {
      const last = at.length - 1;
      const largest =
        i === last
          ? front.length - GAP - widths[i]! / 2
          : at[i + 1]! - (widths[i + 1]! + widths[i]!) / 2 - GAP;
      at[i] = Math.min(at[i]!, largest);
    }
    const spans = list.flatMap(({ shop, u }, i): Span[] =>
      Math.abs(at[i]! - u) > MOST_PUSH
        ? []
        : [{ name: shop.name, trade: shop.trade, at: at[i]!, width: widths[i]! }],
    );
    return [...spans, ...between(spans, front.length)].flatMap(({ name, trade, at, width }) => {
      const ends = (w: number): [Point, Point] => [
        along(front.points, at - w / 2),
        along(front.points, at + w / 2),
      ];
      const roomOf = ([a, b]: [Point, Point]): number =>
        Math.min(clear(a), clear([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), clear(b));
      // How far the wall between two ends comes out before the straight line from one to the other.
      const bulgeOf = (w: number): number => {
        const [a, b] = ends(w);
        const l = distance(a, b);
        return Math.max(
          0,
          ...Array.from({ length: 9 }, (_, k) =>
            along(front.points, at + ((k + 1) / 10 - 0.5) * w),
          ).map((p) => ((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / l),
        );
      };
      let w = width;
      while (w > NARROW && (roomOf(ends(w)) - bulgeOf(w) < LEAST_ROOM || bulgeOf(w) > MOST_BULGE))
        w *= 0.9;
      const bulge = bulgeOf(w);
      const [a, b] = ends(w);
      const wide = distance(a, b);
      const out: Point = [(b[1] - a[1]) / wide, -(b[0] - a[0]) / wide];
      const middle: Point = [
        (a[0] + b[0]) / 2 + out[0] * bulge,
        (a[1] + b[1]) / 2 + out[1] * bulge,
      ];
      const off: Point = [middle[0] + out[0] * 0.8, middle[1] + out[1] * 0.8];
      if (name === '' && !(fill(off) && seesRoad(off))) return [];
      // Another house stands right before it.
      const hidden = [a, middle, b].some((p) => {
        const before: Point = [p[0] + out[0] * (bulge + 0.3), p[1] + out[1] * (bulge + 0.3)];
        return near.some((ring) => insidePolygon(before, ring));
      });
      if (hidden) return [];
      return [
        {
          name,
          trade,
          at: middle,
          yaw: Math.atan2(out[0], out[1]),
          width: wide,
          room: Math.max(0, Math.min(MOST_ROOM, roomOf([a, b]) - bulge)),
        },
      ];
    });
  });
  // Two houses' fronts may meet on one wall: the nameless give way, the others share it.
  const kept: ShopFront[] = [];
  for (const shop of [
    ...placed.filter((s) => s.name !== ''),
    ...placed.filter((s) => s.name === ''),
  ]) {
    const rival = kept.findIndex((k) => overlap(k, shop) > 0);
    if (rival < 0) kept.push(shop);
    else if (shop.name !== '') {
      const half = overlap(kept[rival]!, shop) / 2;
      const [one, other] = [kept[rival]!, shop];
      kept[rival] = cutBack(one, other.at, half);
      kept.push(cutBack(other, one.at, half));
    }
  }
  // The nameless ones in turn, none like the one beside it.
  let next = 0;
  return kept.map((shop) =>
    shop.name === '' ? { ...shop, trade: NAMELESS[next++ % NAMELESS.length]! } : shop,
  );
}

/** How far two shops on one wall reach over each other (m; 0 or less: not at all). */
function overlap(a: ShopFront, b: ShopFront): number {
  const [dx, dz] = [b.at[0] - a.at[0], b.at[1] - a.at[1]];
  const [c, s] = [Math.cos(a.yaw), Math.sin(a.yaw)];
  const sameWall = Math.abs(dx * s + dz * c) < 1.2 && Math.cos(a.yaw - b.yaw) > 0.7;
  return sameWall ? (a.width + b.width) / 2 - Math.abs(dx * c - dz * s) : 0;
}

/** `shop` without the last `by` m of its end towards `other`. */
function cutBack(shop: ShopFront, other: Point, by: number): ShopFront {
  const [c, s] = [Math.cos(shop.yaw), Math.sin(shop.yaw)];
  const towards = Math.sign((other[0] - shop.at[0]) * c - (other[1] - shop.at[1]) * s) || 1;
  const k = (-towards * by) / 2;
  return { ...shop, at: [shop.at[0] + c * k, shop.at[1] - s * k], width: shop.width - by };
}

/** A shop along its front: its middle and its width (m). */
interface Span {
  readonly name: string;
  readonly trade: ShopTrade;
  readonly at: number;
  readonly width: number;
}

/** Nameless shops in the gaps `spans` leave along a front `length` m long. */
function between(spans: readonly Span[], length: number): Span[] {
  const taken = spans.map((s) => [s.at - s.width / 2, s.at + s.width / 2] as const);
  const starts = [0, ...taken.map(([, to]) => to)];
  const ends = [...taken.map(([from]) => from), length];
  return starts.flatMap((from, i) => {
    const gap = ends[i]! - from - GAP;
    if (gap < FILL_LEAST) return [];
    const count = Math.ceil(gap / (FILL_MOST + GAP));
    const each = gap / count;
    return Array.from({ length: count }, (_, k) => ({
      name: '',
      trade: 'fashion' as const,
      at: from + GAP / 2 + each * (k + 0.5),
      width: each - GAP,
    }));
  });
}
