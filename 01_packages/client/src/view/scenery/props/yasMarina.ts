import type { Vec2 } from '@altf1/shared';
import { YAS_MARINA_PLACES } from '../../themes/yasMarinaLayout';
import {
  across,
  beside,
  COMMON,
  flags,
  frameOf,
  PropSet,
  offRoad,
  round,
  screen,
  startGantry,
  type StandShape,
} from './kit';
import { box, prism, sheet, steps, tube, type CircuitProps, type P3, type Solid } from './solids';

const MAIN: StandShape = {
  length: 250,
  tiers: [15, 13],
  crowd: 'seats',
  structure: 'concrete',
  glass: 'litGlass',
  roof: { finish: 'shade', over: 1, sweep: 6 },
};

const FLOOR = 3.8;
const FLOORS = 11;

/** A ring drawn in by `k` towards its middle. */
function inset(ring: readonly Vec2[], k: number): [number, number][] {
  const c = middle(ring);
  return ring.map((p) => [c.x + (p.x - c.x) * k, c.z + (p.z - c.z) * k]);
}

const middle = (ring: readonly Vec2[]): Vec2 => ({
  x: ring.reduce((sum, p) => sum + p.x, 0) / ring.length,
  z: ring.reduce((sum, p) => sum + p.z, 0) / ring.length,
});

/**
 * The W hotel: two rounded blocks either side of the track, a glazed bridge between them over it,
 * and the gridshell of glass diamonds draped over both, lit violet and blue. World coordinates.
 */
function hotel(blocks: readonly (readonly Vec2[])[]): Solid[] {
  const out: Solid[] = blocks.flatMap((ring) =>
    Array.from({ length: FLOORS }, (_, k) => [
      prism('litGlass', inset(ring, 0.93), k * FLOOR, (k + 1) * FLOOR - 0.5),
      prism('white', inset(ring, 1), (k + 1) * FLOOR - 0.5, (k + 1) * FLOOR),
    ]).flat(),
  );
  const [a, b] = blocks.map(middle) as [Vec2, Vec2];
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const yaw = Math.atan2(b.x - a.x, b.z - a.z);
  out.push(
    box('litGlass', [(a.x + b.x) / 2, 17, (a.z + b.z) / 2], [13, 7, length], { yaw }),
    box('white', [(a.x + b.x) / 2, 20.8, (a.z + b.z) / 2], [14, 0.6, length], { yaw }),
    box('white', [(a.x + b.x) / 2, 13.2, (a.z + b.z) / 2], [14, 0.6, length], { yaw }),
  );
  // The shell: arches square to the line through every block's points, end to end.
  const [ux, uz] = [(b.x - a.x) / length, (b.z - a.z) / length];
  const spots = blocks.flat().map((p) => ({
    along: (p.x - a.x) * ux + (p.z - a.z) * uz,
    side: (p.x - a.x) * uz - (p.z - a.z) * ux,
  }));
  const [from, to] = [
    Math.min(...spots.map((s) => s.along)),
    Math.max(...spots.map((s) => s.along)),
  ];
  /** How far the blocks reach sideways near `along`: [least, most]. */
  const reach = (along: number): [number, number] => {
    const near = spots.filter((s) => Math.abs(s.along - along) < 34);
    const all = near.length > 1 ? near : spots;
    return [Math.min(...all.map((s) => s.side)), Math.max(...all.map((s) => s.side))];
  };
  const shell = (lift: number): P3[][] =>
    steps(26, from - 12, to + 12).map((along, i, all) => {
      const [lo, hi] = reach(Math.min(to, Math.max(from, along)));
      const [c, half] = [(lo + hi) / 2, (hi - lo) / 2 + 9];
      const t = i / (all.length - 1);
      // Low at both ends, sagging a little between the two blocks.
      const crown =
        (FLOORS * FLOOR + 7) *
          Math.sin(Math.PI * Math.min(1, Math.max(0, 0.08 + t * 0.84))) ** 0.35 -
        9 * Math.exp(-(((t - 0.5) / 0.12) ** 2));
      return steps(16, 0.06 * Math.PI, 0.94 * Math.PI).map((q): P3 => {
        const side = c + Math.cos(q) * half;
        return [
          a.x + ux * along + uz * side,
          lift + 8 + (crown - 8) * Math.sin(q) ** 0.6,
          a.z + uz * along - ux * side,
        ];
      });
    });
  out.push(sheet('grid', shell(0.2)), sheet('veil', shell(0)));
  return out;
}

/** Ferrari World: a low red roof, humped in the middle, on glass walls. World coordinates. */
function ferrariWorld(): Solid[] {
  const ring = YAS_MARINA_PLACES.ferrariWorld;
  const c = middle(ring);
  const closed = [...ring, ring[0]!];
  return [
    prism('litGlass', inset(ring, 0.97), 0, 9),
    sheet(
      'ferrariRed',
      steps(8).map((f) =>
        closed.map((p): P3 => [
          p.x + (c.x - p.x) * f,
          10 + 38 * Math.sin((f * Math.PI) / 2) ** 1.3,
          p.z + (c.z - p.z) * f,
        ]),
      ),
    ),
    tube('ferrariYellow', [c.x, 47.6, c.z], [c.x, 48.6, c.z], 32, 31, 40),
  ];
}

/** The control tower by turn 1: a round shaft of lit glass, a fin, its head under a white disc. */
const CONTROL: readonly Solid[] = [
  prism('litGlass', round(8, 24), 0, 50),
  prism('white', round(9.4, 24), 50, 51),
  prism('litGlass', round(11, 24), 51, 57),
  prism('white', round(12.4, 24), 57, 58.4),
  box('white', [0, 34, -8.6], [1.2, 68, 5]),
  tube('violet', [0, 58, 0], [0, 70, 0], 0.35, 0.1, 6),
];

/**
 * Yas Marina at dusk: the W hotel's glowing shell across the track, the marina's yachts, Ferrari
 * World's red roof, the control tower, the turquoise and blue run-offs, the main stand's sail roof.
 */
export const YAS_MARINA_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    seats: {
      pattern: 'crowd',
      color: '#2d8fa3',
      shirts: ['#f3f1ea', '#f3f1ea', '#d32a24', '#1c1e24', '#f58220', '#1b2550', '#c9bfa6'],
    },
    litGlass: { pattern: 'glass', color: '#8fb0c4', lit: 0.62 },
    grid: { pattern: 'lattice', color: '#d9d2ff', tile: 9, glow: 0.9 },
    veil: { color: '#6a5bff', glow: 0.8, alpha: 0.26 },
    violet: { color: '#a58bff', glow: 2 },
    shade: { color: '#efe9da', roughness: 0.6 },
    ferrariRed: { color: '#c4161c', roughness: 0.35, metallic: 0.2 },
    ferrariYellow: { color: '#f2c200', roughness: 0.4 },
    turquoise: { color: '#26a9b5', roughness: 0.6 },
    red: { color: '#c8102e', roughness: 0.6 },
    green: { color: '#00732f', roughness: 0.6 },
  },
  kerbs: ['#1f6fb0', '#f4f4f2'],
  paint: {
    repeat: 16,
    bands: [
      { to: 3, color: '#2aabb8' },
      { to: 3.5, color: '#eaf0f0' },
      { to: 12.5, color: '#2aabb8', alt: '#1f86ac', pattern: 'stripes', size: 4, slant: 1 },
    ],
  },
  grass: { dark: '#3f6a2c', light: '#6d9440' },
  build(track) {
    const set = new PropSet();
    const line = across(track, 0);
    set.put(line, startGantry(line.half, 'darkSteel', 'turquoise', 'startLamp'));
    set.stand(track, 0.018, 'left', 4, MAIN);

    const world = { at: { x: 0, z: 0 }, yaw: 0, level: 0 };
    const blocks = [YAS_MARINA_PLACES.hotel, YAS_MARINA_PLACES.hotelMarina].map((ring) =>
      offRoad(track, ring),
    );
    set.put(world, hotel(blocks)).put(world, ferrariWorld());
    set.covers.push(...blocks, [...YAS_MARINA_PLACES.ferrariWorld]);
    set.put(frameOf(track, YAS_MARINA_PLACES.controlTower), CONTROL, [26, -13, 13]);
    set
      .put(beside(track, 0.05, 'left', 8), flags(10, 6, 'white', ['red', 'green', 'white']))
      .put(beside(track, 0.3, 'left', 10), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.52, 'left', 10), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.74, 'left', 10), screen('screen', 'darkSteel', 14));
    return set;
  },
};
