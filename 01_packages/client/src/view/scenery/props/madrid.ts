import { MADRID_NORTH, MADRID_PLACES } from '../../themes/madridLayout';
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
  screen,
  startGantry,
  type StandShape,
} from './kit';
import { moved, prism, sheet, steps, tube, type CircuitProps, type P3, type Solid } from './solids';

const MAIN: StandShape = {
  length: 250,
  tiers: [15, 13],
  crowd: 'seats',
  structure: 'concrete',
  glass: 'glass',
  roof: { finish: 'white', over: 0, sweep: 3 },
};
/** One piece of La Monumental's ring. */
const RING: StandShape = {
  length: 27,
  tiers: [13, 14],
  crowd: 'seats',
  structure: 'concrete',
  glass: 'red',
};

/** The Cuatro Torres and Caleido: glass to 250 m, one with its slit, one sliced on top. */
const CUATRO_TORRES: readonly Solid[] = [
  ...towerAt(-250, 44, 34, 250, 'towerSteel', [0.72, 0.82]),
  ...towerAt(-90, 38, 38, 249, 'towerGlass', [0.99, 1]),
  ...towerAt(70, 40, 34, 236, 'towerPale', [0.99, 1]),
  ...towerAt(230, 42, 38, 224, 'towerGlass', [0.99, 1]),
  ...towerAt(370, 30, 60, 165, 'towerPale', [0.99, 1]),
];

/** A tower in two parts, open between the heights `gap` (shares of its own). */
function towerAt(
  x: number,
  width: number,
  depth: number,
  height: number,
  finish: string,
  gap: readonly [number, number],
): Solid[] {
  const rect = (k: number): [number, number][] => [
    [(-width / 2) * k, (-depth / 2) * k],
    [(width / 2) * k, (-depth / 2) * k],
    [(width / 2) * k, (depth / 2) * k],
    [(-width / 2) * k, (depth / 2) * k],
  ];
  return moved(
    [
      prism(finish, rect(1), 0, height * gap[0], 'towerSteel'),
      prism('towerSteel', rect(0.94), height * gap[1], height, 'towerSteel'),
      ...[-0.46, 0.46].map((k) =>
        tube('towerSteel', [k * width, 0, 0], [k * width, height, 0], 3, 3, 6),
      ),
    ],
    [x, 0, 0],
  );
}

/**
 * Madrid (the Madring, round the IFEMA fairground): La Monumental's ring of stands outside its long
 * banked corner, the two tunnels, the congress palace, the Cuatro Torres and the Sierra de
 * Guadarrama on the skyline, run-offs in Spain's colours.
 */
export const MADRID_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    seats: {
      pattern: 'crowd',
      color: '#b3202a',
      shirts: [
        '#d32a24',
        '#1f7a4d',
        '#f1c40f',
        '#f2f0ea',
        '#1b2550',
        '#20232a',
        '#c9d6df',
        '#d32a24',
      ],
    },
    red: { color: '#c1121f', roughness: 0.6 },
    gold: { color: '#f1bf00', roughness: 0.6 },
    palace: { pattern: 'glass', color: '#9a7a45', roughness: 0.15, metallic: 0.6 },
    towerSteel: { color: '#a7b2ba', roughness: 0.4, metallic: 0.5 },
    towerGlass: { pattern: 'glass', color: '#6f8a9d', tile: 12, roughness: 0.2, metallic: 0.4 },
    towerPale: { pattern: 'glass', color: '#93a6b2', tile: 12, roughness: 0.2, metallic: 0.4 },
    sierra: { color: '#92a5b5', roughness: 1 },
  },
  kerbs: ['#c8141f', '#f4f4f2'],
  paint: {
    repeat: 12,
    atKerbs: 28,
    bands: [
      { to: 1.4, color: '#b8101c' },
      { to: 3, color: '#efbc05' },
      { to: 4.4, color: '#b8101c' },
    ],
  },
  grass: { dark: '#6b7038', light: '#b0a463' },
  build(track) {
    const set = new PropSet();
    const line = across(track, 0);
    set.put(line, startGantry(line.half, 'darkSteel', 'red', 'startLamp'));
    set.stand(track, 0.03, 'left', 4, MAIN);
    // La Monumental, turn 12: stands all along its outside.
    const pieces = Math.round((0.084 * track.length) / 32);
    for (const at of steps(pieces, 0.461, 0.545)) set.stand(track, at, 'left', 5, RING);

    const palace = frameOf(track, MADRID_PLACES.congressPalace);
    const [a, b] = [palace.length / 2, palace.depth / 2];
    set.put(
      palace,
      [
        prism(
          'palace',
          [
            [-a, -b],
            [a, -b],
            [a, b],
            [-a, b],
          ],
          0,
          22,
          'white',
        ),
        sheet(
          'white',
          steps(4, -b - 4, b + 4).map((z) =>
            steps(16, -a - 4, a + 4).map((x): P3 => [x, 25 + 3 * Math.cos((x / a) * 1.4), z]),
          ),
        ),
      ],
      [palace.length, -b, b],
    );
    set
      .put(beside(track, 0.066, 'left', 8), flags(9, 6, 'white', ['red', 'gold']))
      .put(beside(track, 0.105, 'left', 8), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.45, 'left', 8), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.745, 'left', 8), screen('screen', 'darkSteel'));

    const centre = centreOf(track);
    const level = lowest(track) - 15;
    set.far({ ...away(centre, bearing(MADRID_NORTH, 278), 3500), level }, CUATRO_TORRES);
    set.far(
      { ...away(centre, bearing(MADRID_NORTH, 325), 4400), level },
      hills(
        [
          [-2400, 260, 2200],
          [-1100, 380, 2400],
          [300, 430, 2600],
          [1700, 330, 2400],
        ],
        'sierra',
      ),
    );
    return set;
  },
};
