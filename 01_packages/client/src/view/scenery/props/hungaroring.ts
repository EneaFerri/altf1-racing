import { HUNGARORING_NORTH, HUNGARORING_PLACES } from '../../themes/hungaroringLayout';
import {
  across,
  away,
  bearing,
  beside,
  centreOf,
  COMMON,
  flags,
  frameOf,
  hills,
  lowest,
  PropSet,
  round,
  screen,
  startGantry,
  type StandShape,
} from './kit';
import { box, prism, steps, tube, type CircuitProps, type Solid } from './solids';

/** The new main stand (2025), under its long flat roof. */
const MAIN: StandShape = {
  length: 330,
  tiers: [16, 12],
  crowd: 'seats',
  structure: 'concrete',
  glass: 'glass',
  roof: { finish: 'roof', over: -1, sweep: 2.4 },
};

/** The water tower on its ridge: a slim shaft, a conical tank. */
const WATER_TOWER: readonly Solid[] = [
  tube('concrete', [0, 0, 0], [0, 30, 0], 2.2, 1.8, 16),
  tube('white', [0, 28, 0], [0, 35, 0], 2.2, 8, 24),
  tube('white', [0, 35, 0], [0, 38, 0], 8, 7.4, 24),
  tube('red', [0, 35, 0], [0, 35.8, 0], 8.1, 8.1, 24),
  tube('white', [0, 38, 0], [0, 39.6, 0], 7.4, 1, 24),
];

/** Race control by the last corner: a concrete tower with a glazed head. */
const CONTROL: readonly Solid[] = [
  box('concrete', [0, 8, 0], [14, 16, 12]),
  prism('glass', round(8.6, 8), 16, 20),
  prism('concrete', round(9.4, 8), 20, 21.2),
  tube('steel', [0, 21, 0], [0, 32, 0], 0.25, 0.08),
];

/**
 * The Hungaroring in its dry bowl near Mogyoród: red, white and green kerbs, the run-off in green
 * and navy, the new main stand, the water tower on the ridge, the Gödöllő hills round it.
 */
export const HUNGARORING_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    seats: {
      pattern: 'crowd',
      color: '#9aa3ab',
      shirts: [
        '#f58220',
        '#d32a24',
        '#1b2550',
        '#f1f0ea',
        '#cd2a3e',
        '#436f4d',
        '#202329',
        '#d9d4c6',
      ],
    },
    roof: { color: '#e7eaec', roughness: 0.4, metallic: 0.4 },
    red: { color: '#cd2a3e', roughness: 0.6 },
    green: { color: '#2f7a4c', roughness: 0.6 },
    hill: { color: '#8a9a62', roughness: 1 },
    ridge: { color: '#94a69a', roughness: 1 },
  },
  kerbs: ['#cf2434', '#f3f3f1', '#2a7f4e'],
  paint: {
    repeat: 12,
    atKerbs: 25,
    bands: [
      { to: 1.6, color: '#1f8a63' },
      { to: 3, color: '#1b2c66' },
    ],
  },
  grass: { dark: '#5a6f2c', light: '#9ba452' },
  build(track) {
    const set = new PropSet();
    const line = across(track, 0);
    set.put(line, startGantry(line.half, 'darkSteel', 'red', 'startLamp'));
    set.stand(track, 0.022, 'left', 4, MAIN);
    set.put(frameOf(track, HUNGARORING_PLACES.waterTower), WATER_TOWER, [20, -10, 10]);
    set.put(beside(track, 0.975, 'right', 46), CONTROL, [16, -8, 8]);
    set
      .put(beside(track, 0.105, 'left', 12), flags(12, 6, 'white', ['red', 'white', 'green']))
      .put(beside(track, 0.165, 'left', 10), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.5, 'left', 10), screen('screen', 'darkSteel'))
      .put(beside(track, 0.83, 'left', 10), screen('screen', 'darkSteel', 14));

    const centre = centreOf(track);
    const level = lowest(track) - 25;
    for (const [i, degrees] of steps(7, 0, 315).entries()) {
      set.far(
        { ...away(centre, bearing(HUNGARORING_NORTH, degrees), 2700 + (i % 2) * 500), level },
        hills(
          [
            [-800, 95 + (i % 3) * 22, 1700],
            [500, 120 - (i % 2) * 25, 1900],
          ],
          i % 2 ? 'ridge' : 'hill',
        ),
      );
    }
    return set;
  },
};
