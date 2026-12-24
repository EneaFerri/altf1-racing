import { ZANDVOORT_NORTH, ZANDVOORT_PLACES } from '../../themes/zandvoortLayout';
import {
  across,
  away,
  bearing,
  beside,
  centreOf,
  COMMON,
  flags,
  PropSet,
  round,
  screen,
  startGantry,
} from './kit';
import { box, moved, prism, steps, tube, type CircuitProps, type Solid } from './solids';

/** The town's water tower: a tall white shaft, a wider head with a ring of windows. */
const WATER_TOWER: readonly Solid[] = [
  prism('white', round(5, 8), 0, 40, 'white'),
  prism('brick', round(7.4, 8), 40, 50, 'white'),
  prism('glass', round(7.6, 8), 50, 54, 'white'),
  prism('white', round(8, 8), 54, 55.4, 'white'),
  tube('steel', [0, 55, 0], [0, 64, 0], 0.3, 0.08),
];

/** The look-out in the infield. */
const LOOKOUT: readonly Solid[] = [
  ...[-2, 2].flatMap((x) => [-2, 2].map((z) => tube('steel', [x, 0, z], [x, 12, z], 0.25))),
  box('white', [0, 13.5, 0], [6, 3, 6]),
  box('glass', [0, 13.8, 0], [6.1, 1.4, 6.1]),
  box('orange', [0, 15.3, 0], [7, 0.6, 7]),
];

/** A wind turbine out at sea. */
const turbine = (turn: number): Solid[] => [
  tube('white', [0, 0, 0], [0, 88, 0], 2.4, 1.4, 10),
  box('white', [0, 89, 1], [4, 4, 9]),
  ...[0, 1, 2].map((k) => {
    const a = turn + (k * 2 * Math.PI) / 3;
    return tube('white', [0, 89, 6], [Math.cos(a) * 52, 89 + Math.sin(a) * 52, 6], 1.6, 0.3, 5);
  }),
];

/**
 * Zandvoort in the dunes: the stands orange from top to bottom, the beach and the North Sea behind
 * the dunes with the wind farm on its horizon, the town's water tower, Dutch flags.
 */
export const ZANDVOORT_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    orange: { color: '#f58220', roughness: 0.6 },
    red: { color: '#ae1c28', roughness: 0.6 },
    blue: { color: '#21468b', roughness: 0.6 },
    brick: { pattern: 'windows', color: '#9a5b40', accent: '#e8e4da' },
    beach: { color: '#dcc79c', roughness: 0.95 },
    sea: { color: '#4f7f93', roughness: 0.15 },
  },
  kerbs: ['#d6211c', '#f4f4f2'],
  paint: {
    repeat: 12,
    atKerbs: 20,
    bands: [
      { to: 1.1, color: '#1c2b4a' },
      { to: 1.7, color: '#f58220' },
    ],
  },
  grass: { dark: '#6a7a3c', light: '#b3a86c' },
  crowd: {
    seat: '#e07b22',
    shirts: [
      '#f58220',
      '#ff7a00',
      '#f58220',
      '#ff8c1a',
      '#f07010',
      '#f58220',
      '#21468b',
      '#f3f1ea',
    ],
  },
  build(track) {
    const set = new PropSet();
    const line = across(track, 0);
    set.put(line, startGantry(line.half, 'darkSteel', 'orange', 'startLamp'));
    set.put({ at: ZANDVOORT_PLACES.waterTower[0], yaw: 0.3 }, WATER_TOWER, [18, -9, 9]);
    set.put({ at: ZANDVOORT_PLACES.tower[0], yaw: 0 }, LOOKOUT, [8, -4, 4]);
    set
      .put(
        beside(track, 0.05, 'left', 7),
        flags(12, 6, 'white', ['red', 'white', 'blue', 'orange']),
      )
      .put(beside(track, 0.12, 'left', 8), screen('screen', 'darkSteel'))
      .put(beside(track, 0.76, 'left', 8), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.92, 'left', 8), screen('screen', 'darkSteel'));

    // The shore runs north to south, 700 m west of the straight.
    const centre = centreOf(track);
    const shore = away(centre, bearing(ZANDVOORT_NORTH, 270), 1050);
    set.far({ ...shore, level: 0 }, [
      box('beach', [0, 0.2, 30], [7000, 1, 90]),
      box('sea', [0, 0.1, -2000], [9000, 1, 3970]),
      ...steps(8, -2600, 2600).flatMap((x, i) =>
        moved(turbine(i * 0.7), [x, 0, -2300 - (i % 3) * 260]),
      ),
    ]);
    return set;
  },
};
