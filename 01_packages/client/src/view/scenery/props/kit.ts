import {
  locateOnTrack,
  runoffAt,
  surfaceHeight,
  TRACK_RULES,
  widestRunoffAt,
  type Track,
  type Vec2,
} from '@altf1/shared';
import { clearance } from '../placement';
import {
  box,
  moved,
  pipe,
  prism,
  sheet,
  steps,
  tube,
  type Finish,
  type KerbStretch,
  type Mural,
  type P3,
  type PaintBand,
  type Prop,
  type Solid,
  type SweepMark,
} from './solids';
import { fbm } from '../../textures/noise';

/** Parts several circuits' props share (`props/<id>.ts`). Pure. */

/** The lap's sample at fraction `at` (0 = the line). */
export function sampleAt(track: Track, at: number): Track['samples'][number] {
  const n = track.samples.length;
  return track.samples[((Math.round(at * n) % n) + n) % n]!;
}

/** The yaw a prop faces with its +z along (x, z). */
export const facing = (x: number, z: number): number => Math.atan2(x, z);

/**
 * A place `gap` m beyond the wall on `side` at lap fraction `at`, facing the track. Its x runs along
 * the lap.
 */
export function beside(
  track: Track,
  at: number,
  side: 'left' | 'right',
  gap: number,
): { at: Vec2; yaw: number; level: number } {
  const s = sampleAt(track, at);
  const k = side === 'right' ? 1 : -1;
  const i = track.samples.indexOf(s);
  const out = k * (s.halfWidth + runoffAt(track, side, i) + gap);
  return {
    at: { x: s.position.x + s.normal.x * out, z: s.position.z + s.normal.z * out },
    yaw: facing(-k * s.normal.x, -k * s.normal.z),
    level: surfaceHeight(s, out),
  };
}

/** How much further out than at `at` the wall gets within `length` m, beside real run-offs (m). */
function wallAlong(track: Track, at: number, side: 'left' | 'right', length: number): number {
  if (!track.sides[side].bands) return 0;
  const n = track.samples.length;
  const middle = track.samples.indexOf(sampleAt(track, at));
  const out = (i: number): number => track.samples[i]!.halfWidth + runoffAt(track, side, i);
  const reach = Math.ceil(((length / 2) * n) / track.length);
  const wall = Array.from({ length: 2 * reach + 1 }, (_, k) => out((middle + k - reach + n) % n));
  return Math.max(...wall) - out(middle);
}

/** Across the track at lap fraction `at`: its middle, its x across the road, z back along the lap. */
export function across(
  track: Track,
  at: number,
): { at: Vec2; yaw: number; level: number; half: number } {
  const s = sampleAt(track, at);
  return {
    at: s.position,
    yaw: facing(-s.tangent.x, -s.tangent.z),
    level: s.height,
    half: s.halfWidth + widestRunoffAt(track, track.samples.indexOf(s)),
  };
}

/** A footprint's oriented box: its middle, half sizes along and across, facing the track. */
export function frameOf(
  track: Track,
  ring: readonly Vec2[],
): { at: Vec2; yaw: number; length: number; depth: number } {
  let best = { area: Infinity, angle: 0, u: [0, 0], v: [0, 0] };
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const angle = Math.atan2(b.z - a.z, b.x - a.x);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const us = ring.map((p) => p.x * c + p.z * s);
    const vs = ring.map((p) => -p.x * s + p.z * c);
    const u = [Math.min(...us), Math.max(...us)];
    const v = [Math.min(...vs), Math.max(...vs)];
    const area = (u[1]! - u[0]!) * (v[1]! - v[0]!);
    if (area < best.area) best = { area, angle, u, v };
  });
  const { angle, u, v } = best;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const [mu, mv] = [(u[0]! + u[1]!) / 2, (v[0]! + v[1]!) / 2];
  const at = { x: mu * c - mv * s, z: mu * s + mv * c };
  let length = u[1]! - u[0]!;
  let depth = v[1]! - v[0]!;
  // Its short axis across (depth), towards the track.
  let [nx, nz] = [-s, c];
  if (depth > length) {
    [length, depth] = [depth, length];
    [nx, nz] = [c, s];
  }
  const near = locateOnTrack(track, at);
  const p = sampleAt(track, near.distance / track.length).position;
  const k = (p.x - at.x) * nx + (p.z - at.z) * nz >= 0 ? 1 : -1;
  return { at, yaw: facing(k * nx, k * nz), length, depth };
}

/** World points in the frame of `place`, as [x, z]. */
export const inFrame = (
  place: { readonly at: Vec2; readonly yaw: number },
  points: readonly Vec2[],
): [number, number][] => {
  const [c, s] = [Math.cos(place.yaw), Math.sin(place.yaw)];
  return points.map((p) => {
    const [dx, dz] = [p.x - place.at.x, p.z - place.at.z];
    return [dx * c - dz * s, dx * s + dz * c];
  });
};

/** An outline with every point at least `gap` m beyond the walls, the road's run-off being wider. */
export function offRoad(track: Track, ring: readonly Vec2[], gap = 1): Vec2[] {
  return ring
    .flatMap((a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      const count = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 5));
      return steps(count)
        .slice(0, -1)
        .map((f) => ({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f }));
    })
    .map((p) => {
      const short = gap - clearance(track, p);
      if (short <= 0) return p;
      const { lateral, index } = locateOnTrack(track, p);
      const { normal } = track.samples[index]!;
      const out = Math.sign(lateral || 1) * short;
      return { x: p.x + normal.x * out, z: p.z + normal.z * out };
    });
}

/** Points `gap` m beyond the wall on `side`, `height` over the road, from lap fraction `from` to `to`. */
export const alongWall = (
  track: Track,
  from: number,
  to: number,
  side: 'left' | 'right',
  gap: number,
  height: number,
): P3[] =>
  steps(Math.ceil(((to - from) * track.length) / 3), from, to).map((at) => {
    const place = beside(track, at, side, gap);
    return [place.at.x, place.level + height, place.at.z];
  });

/** The ground corners of a prop's box (`length` along x, from z = `back` to `front`). */
export function area(
  prop: { readonly at: Vec2; readonly yaw: number },
  length: number,
  back: number,
  front: number,
): Vec2[] {
  const [c, s] = [Math.cos(prop.yaw), Math.sin(prop.yaw)];
  return (
    [
      [-length / 2, back],
      [length / 2, back],
      [length / 2, front],
      [-length / 2, front],
    ] as const
  ).map(([x, z]) => ({ x: prop.at.x + x * c + z * s, z: prop.at.z - x * s + z * c }));
}

/** A regular outline of `sides` round (0, 0). */
export const round = (radius: number, sides = 24, squash = 1): [number, number][] =>
  steps(sides - 1, 0, ((sides - 1) / sides) * 2 * Math.PI).map((a) => [
    Math.cos(a) * radius,
    Math.sin(a) * radius * squash,
  ]);

export interface StandShape {
  readonly length: number;
  /** Rows of each tier, bottom first. */
  readonly tiers: readonly number[];
  readonly row?: number;
  readonly rise?: number;
  /** The first row this high over the ground. */
  readonly foot?: number;
  readonly crowd: string;
  readonly structure: string;
  readonly roof?: { readonly finish: string; readonly over: number; readonly sweep: number };
  /** Boxes behind glass between the tiers. */
  readonly glass?: string;
}

/** How deep a stand is behind its front (m). */
export const standDepth = (s: StandShape): number =>
  s.tiers.reduce((sum, rows) => sum + rows * (s.row ?? 0.9), 0) + 3;

/**
 * A permanent grandstand facing +z, its front at z = 0: tiers of seats rising back, raked beams under
 * them, a glazed level between tiers, a back wall and a roof held by columns behind the seats,
 * reaching `over` m forward and swept up by `sweep` at its front edge.
 */
export function stand(s: StandShape): Solid[] {
  const row = s.row ?? 0.9;
  const rise = s.rise ?? 0.48;
  const out: Solid[] = [];
  let z = 0;
  let y = s.foot ?? 1.6;
  out.push(box(s.structure, [0, y / 2, -0.2], [s.length, y, 0.4]));
  s.tiers.forEach((rows, t) => {
    if (t > 0) {
      // The glazed level: hospitality, set back under the next tier.
      out.push(box(s.glass ?? s.structure, [0, y + 1.7, z - 0.6], [s.length, 3.4, 1.2]));
      y += 3.4;
      out.push(box(s.structure, [0, y - 0.15, z + 0.4], [s.length, 0.5, 2.2]));
    }
    const profile: [number, number][] = [[y, z]];
    for (let k = 0; k < rows; k++) {
      z -= row;
      profile.push([y, z]);
      y += rise;
      profile.push([y, z]);
    }
    out.push(
      sheet(
        s.crowd,
        profile.map(([h, d]) => [-s.length / 2, s.length / 2].map((x): P3 => [x, h, d])),
      ),
      // Its ends, closed.
      ...[-1, 1].map((k) =>
        sheet(s.structure, [
          [
            [(k * s.length) / 2, profile[0]![0], profile[0]![1]],
            [(k * s.length) / 2, y, z],
          ],
          [
            [(k * s.length) / 2, 0, profile[0]![1]],
            [(k * s.length) / 2, 0, z],
          ],
        ]),
      ),
    );
  });
  const top = y;
  // Raked beams and columns, a bay every 10 m.
  const bays = Math.max(1, Math.round(s.length / 10));
  for (const x of steps(bays, -s.length / 2 + 0.4, s.length / 2 - 0.4)) {
    out.push(
      tube(s.structure, [x, (s.foot ?? 1.6) - 0.6, -1], [x, top - 0.8, z], 0.35, 0.35, 4),
      box(s.structure, [x, top / 2, z + 0.4], [0.6, top, 0.8]),
    );
  }
  out.push(box(s.structure, [0, top / 2, z - 1.5], [s.length, top, 0.3]));
  if (s.roof) {
    const { finish, over, sweep } = s.roof;
    const height = top + 6;
    const curve = steps(8).map((f): readonly [number, number] => [
      height + sweep * f * f - Math.sin(f * Math.PI) * 0.4,
      z - 3 + (over - (z - 3)) * f,
    ]);
    const half = s.length / 2 + 2;
    out.push(
      sheet(
        finish,
        curve.map(([h, d]) => steps(6, -half, half).map((x): P3 => [x, h, d])),
      ),
      sheet(
        finish,
        curve.map(([h, d]) => steps(6, -half, half).map((x): P3 => [x, h - 0.5, d])),
      ),
      box(finish, [0, height + sweep - 0.25, over], [2 * half, 0.6, 0.25]),
      box(finish, [0, height - 0.25, z - 3], [2 * half, 0.6, 0.25]),
    );
    for (const x of steps(Math.max(1, Math.round(s.length / 20)), -s.length / 2, s.length / 2)) {
      out.push(
        tube(s.structure, [x, 0, z - 1.6], [x, height - 0.4, z - 1.6], 0.4, 0.3, 8),
        tube(s.structure, [x, height - 0.6, z - 1.6], [x, height + sweep - 0.8, over - 0.5], 0.22),
      );
    }
  }
  return out;
}

/**
 * A footbridge over the track (x across it, z along the lap): towers with stairs either side, a
 * trussed deck `height` m over the road, glazed or open, a plain band along it.
 */
export function footbridge(
  half: number,
  o: { readonly steel: string; readonly band: string; readonly deck: string; height?: number },
): Solid[] {
  const h = o.height ?? 7;
  const x = half + 2.5;
  const out: Solid[] = [
    box(o.deck, [0, h, 0], [2 * x + 3, 0.4, 3.4]),
    box(o.deck, [0, h + 3.1, 0], [2 * x + 3, 0.2, 3.8]),
  ];
  for (const z of [-1.6, 1.6]) {
    out.push(
      box(o.band, [0, h + 0.65, z], [2 * x + 3, 1.3, 0.12]),
      box(o.steel, [0, h + 2.9, z], [2 * x + 3, 0.25, 0.2]),
    );
    const bays = Math.round(x / 2);
    steps(bays, -x, x).forEach((b, i, all) => {
      out.push(tube(o.steel, [b, h + 1.3, z], [b, h + 2.9, z], 0.08, 0.08, 4));
      const next = all[i + 1];
      if (next !== undefined) {
        const [a, c] = i % 2 ? [h + 1.3, h + 2.9] : [h + 2.9, h + 1.3];
        out.push(tube(o.steel, [b, a, z], [next, c, z], 0.06, 0.06, 4));
      }
    });
  }
  for (const k of [-1, 1]) {
    for (const [dx, dz] of [
      [0, -1.4],
      [0, 1.4],
      [2.6, -1.4],
      [2.6, 1.4],
    ] as const) {
      out.push(tube(o.steel, [k * (x + dx), 0, dz], [k * (x + dx), h + 3, dz], 0.18));
    }
    // The stairs, away from the track along the lap.
    out.push(
      box(o.deck, [k * (x + 1.3), h / 2, -1.7 - h * 0.7], [2.2, 0.3, h * 1.75], {
        pitch: -Math.atan2(h, h * 1.4),
      }),
    );
  }
  return out;
}

/**
 * A road bridge over the track: a concrete deck `width` m along the lap and `length` m across it,
 * its underside `height` m over the road, parapets along both edges, two pairs of piers `pier` m
 * either side of the track's middle. Turn its place's `yaw` for one that crosses at a slant.
 */
export function roadBridge(
  finish: string,
  o: {
    readonly width: number;
    readonly length: number;
    readonly pier: number;
    readonly height?: number;
  },
): Solid[] {
  const h = o.height ?? 6.5;
  const out: Solid[] = [box(finish, [0, h + 0.7, 0], [o.length, 1.4, o.width])];
  for (const z of [-1, 1]) {
    out.push(box(finish, [0, h + 1.9, z * (o.width / 2 - 0.2)], [o.length, 1.1, 0.4]));
    for (const x of [-o.pier, o.pier]) {
      out.push(box(finish, [x, h / 2 - 1, z * o.width * 0.27], [1.6, h + 2, 1.6]));
    }
  }
  return out;
}

/** The start gantry over the line (x across the track): two legs, a truss, the light panels. */
export function startGantry(half: number, steel: string, band: string, lamp: string): Solid[] {
  const x = half + 1.2;
  const h = 7.4;
  const out: Solid[] = [
    box(band, [0, h + 0.5, 0], [2 * x, 1.5, 0.3]),
    box(steel, [0, h - 0.4, 0], [2 * x, 0.3, 1]),
    box(steel, [0, h + 1.4, 0], [2 * x, 0.3, 1]),
  ];
  for (const k of [-1, 1]) {
    out.push(box(steel, [k * x, (h + 1.5) / 2, 0], [0.7, h + 1.5, 1]));
  }
  // Five panels of lights facing the grid.
  for (const i of [-2, -1, 0, 1, 2]) {
    out.push(box(steel, [i * 1.3, h - 1.3, 0.1], [0.7, 1.7, 0.4]));
    for (const y of [-0.45, 0.45]) {
      out.push(tube(lamp, [i * 1.3, h - 1.3 + y, 0.3], [i * 1.3, h - 1.3 + y, 0.36], 0.24));
    }
  }
  return out;
}

/** A parked car, `length` m long along x (its glass and tyres: `SHOP_FINISHES`). */
export function parked(paint: string, length = 4.3, cabin = 0.5): Solid[] {
  return [
    box(paint, [0, 0.62, 0], [length, 0.55, 1.75]),
    box('shopDoor', [-length * 0.04, 1.08, 0], [length * cabin, 0.46, 1.5]),
    box(paint, [-length * 0.05, 1.33, 0], [length * cabin * 0.82, 0.07, 1.42]),
    ...[-1, 1].flatMap((k) =>
      [-1, 1].map((s) =>
        tube(
          'shopDark',
          [k * length * 0.31, 0.33, s * 0.7],
          [k * length * 0.31, 0.33, s * 0.92],
          0.33,
          0.33,
          12,
        ),
      ),
    ),
  ];
}

/** A video wall on two legs, its picture facing +z. */
export function screen(picture: string, frame: string, width = 12): Solid[] {
  const h = (width * 9) / 16;
  return [
    box(picture, [0, 5 + h / 2, 0.42], [width, h, 0.05]),
    box(frame, [0, 5 + h / 2, 0], [width + 0.6, h + 0.6, 0.8]),
    ...[-1, 1].map((k) =>
      tube(frame, [k * width * 0.32, 0, -0.2], [k * width * 0.32, 5.2, -0.2], 0.3),
    ),
  ];
}

/** Flags in a row along x, `gap` m apart: poles and cloths waving a little, colours in turn. */
export function flags(
  count: number,
  gap: number,
  pole: string,
  cloths: readonly string[],
): Solid[] {
  return Array.from({ length: count }, (_, i): Solid[] => {
    const x = (i - (count - 1) / 2) * gap;
    const wave = (u: number, v: number): P3 => [
      x + 0.1 + u * 2.4,
      8.8 - v * 1.6 - u * 0.25,
      Math.sin(u * 5 + i) * 0.25 * u,
    ];
    return [
      tube(pole, [x, 0, 0], [x, 9, 0], 0.09, 0.05, 6),
      sheet(
        cloths[i % cloths.length]!,
        [0, 1].map((v) => steps(6).map((u) => wave(u, v))),
      ),
    ];
  }).flat();
}

/**
 * A big wheel facing ±z on its hub `hub` m up: a lit rim on two rings, spokes, `cabins` gondolas in
 * colours in turn, A-frame legs.
 */
export function wheel(
  radius: number,
  hub: number,
  cabins: number,
  o: { readonly rim: string; readonly steel: string; readonly cabins: readonly string[] },
): Solid[] {
  const at = (a: number, r: number, z: number): P3 => [Math.cos(a) * r, hub + Math.sin(a) * r, z];
  const ring = steps(40, 0, 2 * Math.PI);
  const out: Solid[] = [];
  for (const z of [-1.1, 1.1]) {
    out.push(
      ...pipe(
        o.rim,
        ring.map((a) => at(a, radius, z)),
        0.22,
      ),
      ...pipe(
        o.steel,
        ring.map((a) => at(a, radius * 0.86, z)),
        0.12,
      ),
    );
  }
  for (let k = 0; k < cabins; k++) {
    const a = (k / cabins) * 2 * Math.PI;
    out.push(
      tube(o.steel, at(a, 1, -0.9), at(a, radius, -1.1), 0.1, 0.1, 4),
      tube(o.steel, at(a, 1, 0.9), at(a, radius, 1.1), 0.1, 0.1, 4),
      tube(o.steel, at(a, radius, -1.1), at(a, radius, 1.1), 0.12, 0.12, 4),
    );
    const [x, y] = at(a, radius, 0);
    const c = o.cabins[k % o.cabins.length]!;
    out.push(
      tube(c, [x, y - 2.6, 0], [x, y - 0.9, 0], 1.05, 1.05, 10),
      tube(c, [x, y - 0.9, 0], [x, y - 0.3, 0], 1.2, 0.2, 10),
    );
  }
  out.push(tube(o.steel, [0, hub, -3], [0, hub, 3], 0.9, 0.9, 12));
  for (const z of [-3, 3]) {
    for (const k of [-1, 1]) {
      out.push(tube(o.steel, [k * radius * 0.45, 0, z * 1.5], [0, hub, z], 0.5, 0.35));
    }
  }
  return out;
}

/** A roller coaster's track through `line` (closed): two rails on a spine, supports to the ground. */
export function coaster(line: readonly P3[], rail: string, post: string): Solid[] {
  const loop = [...line, line[0]!];
  const out = pipe(rail, loop, 0.28, 6);
  line.forEach((p, i) => {
    if (i % 2 === 0 && p[1] > 2) out.push(tube(post, [p[0], 0, p[2]], p, 0.22, 0.16, 6));
  });
  return out;
}

/** A skyline tower (far off or near): its walls, a set-back crown, a spire when tall. */
export function tower(
  width: number,
  depth: number,
  height: number,
  wall: string,
  crown: string,
  spire = 0,
): Solid[] {
  const rect = (k: number): [number, number][] => [
    [(-width * k) / 2, (-depth * k) / 2],
    [(width * k) / 2, (-depth * k) / 2],
    [(width * k) / 2, (depth * k) / 2],
    [(-width * k) / 2, (depth * k) / 2],
  ];
  return [
    prism(wall, rect(1), 0, height * 0.9, crown),
    prism(wall, rect(0.72), height * 0.9, height, crown),
    ...(spire > 0 ? [tube(crown, [0, height, 0], [0, height + spire, 0], 0.9, 0.15)] : []),
  ];
}

/** A direction by the compass: `north` turned `degrees` clockwise. */
export function bearing(north: Vec2, degrees: number): Vec2 {
  const a = (degrees * Math.PI) / 180;
  // Clockwise seen from above, with z down the map: east = north turned (−z, x).
  const east = { x: -north.z, z: north.x };
  return {
    x: north.x * Math.cos(a) + east.x * Math.sin(a),
    z: north.z * Math.cos(a) + east.z * Math.sin(a),
  };
}

/** The middle of the track's bounds. */
export function centreOf(track: Track): Vec2 {
  const xs = track.samples.map((s) => s.position.x);
  const zs = track.samples.map((s) => s.position.z);
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    z: (Math.min(...zs) + Math.max(...zs)) / 2,
  };
}

/** A place `distance` m from `from` towards `way`, facing back to it. */
export function away(from: Vec2, way: Vec2, distance: number): { at: Vec2; yaw: number } {
  return {
    at: { x: from.x + way.x * distance, z: from.z + way.z * distance },
    yaw: facing(-way.x, -way.z),
  };
}

/** Where a prop stands. */
export interface Place {
  readonly at: Vec2;
  readonly yaw: number;
  readonly level?: number;
}

/** A circuit's props in the making, with the ground they cover. */
export class PropSet {
  readonly props: Prop[] = [];
  readonly covers: Vec2[][] = [];

  /** `solids` at `place`; `cover`: the ground they take, [length, back, front] in their frame. */
  put(place: Place, solids: readonly Solid[], cover?: readonly [number, number, number]): this {
    const { at, yaw, level } = place;
    this.props.push({ at, yaw, ...(level !== undefined && { level }), solids });
    if (cover) this.covers.push(area(place, ...cover));
    return this;
  }

  /** On the horizon. */
  far(place: Place, solids: readonly Solid[]): this {
    this.props.push({ at: place.at, yaw: place.yaw, level: place.level ?? 0, far: true, solids });
    return this;
  }

  /** A grandstand `gap` m behind the wall all along it, its middle at lap fraction `at`. */
  stand(track: Track, at: number, side: 'left' | 'right', gap: number, shape: StandShape): this {
    const clear = gap + wallAlong(track, at, side, shape.length);
    return this.put(beside(track, at, side, clear), stand(shape), [
      shape.length + 6,
      -standDepth(shape) - 4,
      1,
    ]);
  }
}

/** The lowest point of the lap (m). */
export const lowest = (track: Track): number => Math.min(...track.samples.map((s) => s.height));

/** A tower of a skyline: metres across the view, width, depth, height, spire. */
export type SkylineTower = readonly [
  x: number,
  width: number,
  depth: number,
  height: number,
  finish: string,
  spire?: number,
];

/** A city on the horizon: towers in a row facing the circuit. */
export const skyline = (towers: readonly SkylineTower[], crown: string): Solid[] =>
  towers.flatMap(([x, w, d, h, finish, spire]) =>
    moved(tower(w, d, h, finish, crown, spire), [x, 0, ((x * 7) % 90) - 45]),
  );

/**
 * Mountains on the horizon, one range: `peaks` as [metres across the view, height, width]. A broken
 * crest over them, spurs running down both its sides with valleys between.
 */
export function hills(
  peaks: readonly (readonly [number, number, number])[],
  finish: string,
): Solid[] {
  const left = Math.min(...peaks.map(([x, , w]) => x - w / 2));
  const right = Math.max(...peaks.map(([x, , w]) => x + w / 2));
  const deep = Math.max(...peaks.map(([, , w]) => w)) * 0.32;
  const seed = Math.round(Math.abs(left)) % 97;
  const crest = (x: number): number =>
    Math.max(...peaks.map(([at, h, w]) => h * bell((x - at) / (w / 2))));
  /** Fractal noise over the land, its largest lumps `size` m across. */
  const rough = (x: number, z: number, size: number, octaves: number, salt: number): number =>
    fbm((x - left) / size / 64, z / size / 64 + 0.5, 64, octaves, seed + salt);
  const height = (x: number, z: number): number => {
    // The crest wanders; the spurs' valleys cut deepest halfway down.
    const from = Math.abs(z / deep + (rough(x, 0, 700, 2, 0) - 0.5) * 0.8);
    const spur = Math.abs(2 * rough(x, z * 0.45, 420, 3, 1) - 1);
    const fine = rough(x, z, 170, 3, 2) - 0.5;
    const down = bell(from) * (0.86 + 0.8 * (0.25 - spur)) + fine * 0.2 * bell(from * 0.7);
    return crest(x) * Math.max(0, down) - 14;
  };
  const across = Math.min(110, Math.round((right - left) / 45));
  return [
    sheet(
      finish,
      steps(16, -deep, deep).map((z) =>
        steps(across, left, right).map((x): P3 => [x, height(x, z), z]),
      ),
    ),
  ];
}

/** 1 at 0, 0 from ±1 on, smooth. */
const bell = (t: number): number => (Math.abs(t) < 1 ? Math.cos((t * Math.PI) / 2) ** 1.5 : 0);

/** A tensile roof over `length` m along x, from z = `back` to `front`: a peak per bay, valleys between. */
export function tents(
  finish: string,
  mast: string,
  o: {
    readonly length: number;
    readonly back: number;
    readonly front: number;
    readonly eave: number;
    readonly peak: number;
    readonly bays: number;
  },
): Solid[] {
  const { length, back, front, eave, peak, bays } = o;
  const across = steps(8);
  const rows = across.map((v) =>
    steps(bays * 8, -length / 2, length / 2).map((x): P3 => {
      const u = Math.abs(((((x + length / 2) / length) * bays) % 1) - 0.5) * 2; // 1 at the valleys
      const near = Math.hypot(1 - u, 0) * Math.sin(v * Math.PI) ** 0.8;
      return [
        x,
        eave + (peak - eave) * near ** 2.2 - (1 - Math.abs(v - 0.5) * 2) * 0.6,
        back + (front - back) * v,
      ];
    }),
  );
  const middle = (back + front) / 2;
  return [
    sheet(finish, rows),
    ...steps(bays - 1, 0.5, bays - 0.5).map((k) => {
      const x = -length / 2 + (length / bays) * k;
      return tube(mast, [x, 0, middle], [x, peak + 1.6, middle], 0.28, 0.12);
    }),
  ];
}

/** An umbrella roof: a mast opening into a shallow cone, `lobes` petals round its rim. */
export function umbrella(
  canopy: string,
  mast: string,
  o: {
    readonly radius: number;
    readonly low: number;
    readonly high: number;
    readonly lobes?: number;
  },
): Solid[] {
  const { radius, low, high, lobes = 0 } = o;
  const around = steps(28, 0, 2 * Math.PI);
  const rib = (a: number, f: number): P3 => {
    const r = radius * f * (1 + (lobes ? 0.07 * Math.cos(a * lobes) * f : 0));
    return [Math.cos(a) * r, low + (high - low) * f ** 1.5, Math.sin(a) * r];
  };
  return [
    tube(mast, [0, 0, 0], [0, low + 0.4, 0], 0.55, 0.45, 12),
    sheet(
      canopy,
      steps(5, 0.05).map((f) => around.map((a) => rib(a, f))),
    ),
    ...pipe(
      mast,
      around.map((a) => rib(a, 1)),
      0.12,
      4,
    ),
    ...steps(7, 0, (7 / 8) * 2 * Math.PI).map((a) =>
      tube(mast, [0, low - 3, 0], rib(a, 0.55), 0.16, 0.1, 5),
    ),
  ];
}

/** Sail boats scattered round (0, 0): a hull, a mast, a sail each. */
export const sailBoats = (
  spots: readonly (readonly [number, number])[],
  hull: string,
  sails: readonly string[],
): Solid[] =>
  spots.flatMap(([x, z], i) =>
    moved(
      [
        box(hull, [0, 0.35, 0], [1.6, 0.7, 5.6]),
        tube(hull, [0, 0.7, 0.6], [0, 8, 0.6], 0.06, 0.04, 5),
        sheet(sails[i % sails.length]!, [
          [
            [0, 1.3, 0.5],
            [0, 7.8, 0.5],
          ],
          [
            [0.7, 1.3, -2.4],
            [0, 7.7, 0.4],
          ],
        ]),
      ],
      [x, 0, z],
      i * 1.3,
    ),
  );

/** The bridge's deck: thickness, how far past the run-off it reaches (m). */
const DECK = 1.1;
const DECK_EDGE = 0.4;

/**
 * The bridge where the track crosses over itself (Suzuka), in world coordinates: the deck under the
 * higher road, its sides down to the ground either end, the abutments along the lower road.
 */
export function crossingBridge(track: Track, finish: string): Solid[] {
  const { crossing } = track;
  if (!crossing) return [];
  const n = track.samples.length;
  const near = (level: 'over' | 'under'): { s: Track['samples'][number]; wide: number }[] => {
    const [first, last] = crossing.spans[level];
    return Array.from({ length: ((last - first + n) % n) + 1 }, (_, k) => (first + k) % n)
      .map((i) => ({
        s: track.samples[i]!,
        wide:
          track.samples[i]!.halfWidth +
          Math.max(runoffAt(track, 'left', i), runoffAt(track, 'right', i)),
      }))
      .filter(
        ({ s }) =>
          Math.hypot(s.position.x - crossing.center.x, s.position.z - crossing.center.z) <
          crossing.radius,
      );
  };
  const [over, under] = [near('over'), near('under')];
  const beside = (s: Track['samples'][number], out: number): Vec2 => ({
    x: s.position.x + s.normal.x * out,
    z: s.position.z + s.normal.z * out,
  });
  const low = Math.min(...under.map(({ s }) => s.height)) - 1;
  const solids: Solid[] = [
    sheet(
      finish,
      over.map(({ s, wide }) =>
        [-1, 1].map((k): P3 => {
          const p = beside(s, k * (wide + DECK_EDGE));
          return [p.x, s.height - DECK, p.z];
        }),
      ),
    ),
  ];
  for (const k of [-1, 1]) {
    solids.push(
      sheet(
        finish,
        over.map(({ s, wide }): P3[] => {
          const p = beside(s, k * (wide + DECK_EDGE));
          const below = locateOnTrack(crossing.under, p);
          const open =
            Math.abs(below.lateral) < below.halfWidth + TRACK_RULES.crossingRunoff + DECK_EDGE;
          return [
            [p.x, s.height - 0.03, p.z],
            [p.x, open ? s.height - DECK : low, p.z],
          ];
        }),
      ),
      sheet(
        finish,
        under
          .map(({ s, wide }) => ({ s, p: beside(s, k * (wide + DECK_EDGE)) }))
          .map(({ s, p }) => ({ s, p, above: locateOnTrack(crossing.over, p) }))
          .filter(
            ({ above }) =>
              Math.abs(above.lateral) < above.halfWidth + TRACK_RULES.crossingRunoff + 1,
          )
          .map(({ s, p, above }): P3[] => [
            [p.x, s.height - 1, p.z],
            [p.x, above.height - DECK + 0.05, p.z],
          ]),
      ),
    );
  }
  return solids;
}

/** How wide each band of a swept mural is in its image (m), and further out than any barrier (m). */
const SWEPT_BAND = 4;
const TO_BARRIER = 99;

/** A real lap's paint, placed in metres along its `lap` m from the line. */
export const paintOn = (lap: number) => ({
  mural: (
    side: Mural['side'],
    from: number,
    to: number,
    bands: readonly PaintBand[],
    repeat = 24,
  ): Mural => ({ side, from: from / lap, to: to / lap, bands, repeat }),
  /**
   * `colors` in bands that swoop: at each mark (m along the lap) where every one but the last ends
   * (m from the road's edge); the last one goes on to the barrier.
   */
  sweep: (
    side: Mural['side'],
    colors: readonly string[],
    marks: readonly SweepMark[],
    repeat = 24,
  ): Mural => ({
    side,
    from: marks[0]![0] / lap,
    to: marks[marks.length - 1]![0] / lap,
    bands: colors.map((color, k) => ({ to: (k + 1) * SWEPT_BAND, color })),
    repeat,
    sweep: marks.map(([at, ...edges]): SweepMark => [at / lap, ...edges, TO_BARRIER]),
  }),
  kerbs: (
    side: KerbStretch['side'],
    from: number,
    to: number,
    colors: KerbStretch['colors'],
  ): KerbStretch => ({ side, from: from / lap, to: to / lap, colors }),
});

/** Finishes every circuit's props share. */
export const COMMON = {
  steel: { color: '#c9ced3', roughness: 0.4, metallic: 0.7 },
  darkSteel: { color: '#34383e', roughness: 0.5, metallic: 0.6 },
  white: { color: '#f1f2f0', roughness: 0.5 },
  concrete: { pattern: 'concrete', color: '#ffffff', roughness: 0.9 },
  glass: { pattern: 'glass', color: '#5f7f93', roughness: 0.08, metallic: 0.55 },
  screen: { pattern: 'screen', color: '#ffffff', roughness: 0.3 },
  startLamp: { color: '#3a0a0a', roughness: 0.3 },
} as const satisfies Readonly<Record<string, Finish>>;
