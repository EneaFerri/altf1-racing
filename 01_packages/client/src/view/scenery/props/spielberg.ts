import { SPIELBERG_NORTH, SPIELBERG_PLACES } from '../../themes/spielbergLayout';
import {
  across,
  away,
  bearing,
  beside,
  centreOf,
  COMMON,
  flags,
  hills,
  lowest,
  PropSet,
  screen,
  startGantry,
} from './kit';
import { box, moved, pipe, steps, tube, type CircuitProps, type P3, type Solid } from './solids';

/** A limb of the bull: a line of points, its radius at each. */
const limb = (finish: string, points: readonly (readonly [P3, number])[]): Solid[] =>
  points.slice(1).map(([to, r1], i) => tube(finish, points[i]![0], to, points[i]![1], r1, 14));

/**
 * The Bull of Spielberg: a weathered steel bull with golden horns, 17 m tall, leaping through a
 * steel arch (x: the way it leaps).
 */
const BULL: readonly Solid[] = [
  // The body, tail end low, shoulders high.
  ...limb('corten', [
    [[-6.6, 6.6, 0], 0.7],
    [[-5.6, 7.2, 0], 1.7],
    [[-3.2, 8.2, 0], 2],
    [[-0.4, 9.4, 0], 1.9],
    [[2.4, 11, 0], 2.5],
    [[4.2, 12, 0], 2.1],
    [[5.6, 12.4, 0], 1.3],
    [[7, 11.8, 0], 1],
    [[8.3, 10.7, 0], 0.6],
  ]),
  // The hump over its shoulders.
  ...limb('corten', [
    [[0.6, 11, 0], 0.9],
    [[2.8, 12.8, 0], 1.5],
    [[4.6, 13.4, 0], 0.8],
  ]),
  ...[-1, 1].flatMap((k) => [
    // Hind legs pushing off, fore legs tucked.
    ...limb('corten', [
      [[-5, 6.6, k * 1.1], 1.3],
      [[-5.4, 4.2, k * 1.4], 0.8],
      [[-7.4, 2.6, k * 1.4], 0.45],
      [[-7.6, 0.3, k * 1.4], 0.35],
    ]),
    ...limb('corten', [
      [[3.2, 10, k * 1.2], 1.1],
      [[5.2, 8, k * 1.5], 0.6],
      [[3.9, 6.4, k * 1.5], 0.35],
      [[3.4, 5.8, k * 1.5], 0.4],
    ]),
    // Golden horns, out then forward and up.
    ...limb('goldHorn', [
      [[6.6, 12.6, k * 0.8], 0.4],
      [[7, 13.2, k * 2], 0.3],
      [[8, 14.2, k * 2.4], 0.18],
      [[8.8, 15.2, k * 2.1], 0.03],
    ]),
  ]),
  ...limb('corten', [
    [[-6.6, 7, 0], 0.22],
    [[-8.6, 9, 0], 0.16],
    [[-10, 8.4, 0], 0.3],
  ]),
  // The arch it leaps through, two rings tied together, on a plinth.
  ...[-1.6, 1.6].flatMap((x) =>
    pipe(
      'steel',
      steps(20, -0.12 * Math.PI, 1.12 * Math.PI).map((a): P3 => [
        x,
        8.6 + Math.sin(a) * 8.6,
        Math.cos(a) * 8.2,
      ]),
      0.45,
      8,
    ),
  ),
  ...steps(10, 0, Math.PI).map((a) =>
    tube(
      'steel',
      [-1.6, 8.6 + Math.sin(a) * 8.6, Math.cos(a) * 8.2],
      [1.6, 8.6 + Math.sin(a) * 8.6, Math.cos(a) * 8.2],
      0.18,
    ),
  ),
  box('concrete', [0, 0.2, 0], [22, 0.6, 20]),
];

/**
 * Spielberg (the Red Bull Ring): the steel bull in the infield, navy run-off with white triangles
 * and red bands behind the kerbs, the wooded Seckau and Seetal Alps round the bowl, orange stands.
 */
export const SPIELBERG_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    corten: { color: '#7a4a30', roughness: 0.65, metallic: 0.5 },
    goldHorn: { color: '#e3b341', roughness: 0.25, metallic: 0.9 },
    navy: { color: '#17213f', roughness: 0.6 },
    red: { color: '#c8142c', roughness: 0.6 },
    wood: { color: '#54745a', roughness: 1 },
    alps: { color: '#8aa1ad', roughness: 1 },
    snow: { color: '#e4ebef', roughness: 1 },
  },
  kerbs: ['#d6201e', '#f4f4f2'],
  paint: {
    repeat: 12,
    atKerbs: 30,
    bands: [
      { to: 1.6, color: '#1a2342', alt: '#f1f2f2', pattern: 'diamonds', size: 2 },
      { to: 3, color: '#1a2342' },
      { to: 4.2, color: '#c8142c' },
      { to: 4.7, color: '#f1f2f2' },
      { to: 5.9, color: '#c8142c' },
    ],
  },
  grass: { dark: '#35641f', light: '#6c9f38' },
  crowd: {
    seat: '#1f2b52',
    shirts: [
      '#f58220',
      '#f58220',
      '#f58220',
      '#1b2550',
      '#1b2550',
      '#f0efe9',
      '#d32a24',
      '#22242a',
    ],
  },
  build(track) {
    const set = new PropSet();
    const line = across(track, 0);
    set.put(line, startGantry(line.half, 'darkSteel', 'navy', 'startLamp'));
    const [bull] = SPIELBERG_PLACES.bull;
    // It leaps east, seen side on from the start straight.
    const east = bearing(SPIELBERG_NORTH, 90);
    set.put({ at: bull, yaw: Math.atan2(-east.z, east.x) }, moved(BULL, [0, 0, 0]), [30, -14, 14]);
    set
      .put(beside(track, 0.985, 'left', 34), flags(12, 7, 'white', ['red', 'white']))
      .put(beside(track, 0.11, 'right', 10), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.325, 'left', 10), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.52, 'left', 10), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.94, 'left', 10), screen('screen', 'darkSteel', 14));

    const centre = centreOf(track);
    const level = lowest(track) - 20;
    for (const [degrees, distance, peaks, finish] of RING) {
      set.far(
        { ...away(centre, bearing(SPIELBERG_NORTH, degrees), distance), level },
        hills(peaks, finish),
      );
    }
    return set;
  },
};

/** The mountains round the Murboden: bearing, distance (m), peaks, wooded or bare and snowy. */
const RING: readonly (readonly [
  number,
  number,
  readonly (readonly [number, number, number])[],
  string,
])[] = [
  [
    0,
    2900,
    [
      [-900, 300, 1900],
      [300, 380, 2100],
      [1500, 280, 1900],
    ],
    'wood',
  ],
  [
    60,
    3000,
    [
      [-600, 230, 1900],
      [700, 260, 2000],
    ],
    'wood',
  ],
  [
    125,
    3300,
    [
      [-700, 200, 2000],
      [700, 240, 2200],
    ],
    'wood',
  ],
  [
    200,
    3600,
    [
      [-900, 260, 2300],
      [500, 330, 2400],
    ],
    'wood',
  ],
  [
    275,
    3000,
    [
      [-600, 270, 2000],
      [800, 330, 2100],
    ],
    'wood',
  ],
  [
    335,
    4300,
    [
      [-1500, 700, 2400],
      [0, 820, 2600],
      [1500, 720, 2500],
    ],
    'alps',
  ],
  [
    235,
    4500,
    [
      [-900, 640, 2700],
      [900, 720, 2800],
    ],
    'alps',
  ],
];
