import { SEPANG_PLACES } from '../../themes/sepangLayout';
import {
  across,
  beside,
  COMMON,
  flags,
  frameOf,
  PropSet,
  screen,
  standDepth,
  startGantry,
  type StandShape,
} from './kit';
import { box, moved, sheet, steps, tube, type CircuitProps, type P3, type Solid } from './solids';

/** One of the main stand's two banks: one on the start straight, one on the back straight. */
const BANK: StandShape = {
  length: 300,
  tiers: [15, 13],
  crowd: 'seats',
  structure: 'concrete',
  glass: 'glass',
};

/** A leaf of the roof: a long petal over both banks, cupped, ribbed, on a leaning mast. */
function leaf(width: number, reach: number, height: number): Solid[] {
  const point = (u: number, v: number): P3 => {
    // v along the leaf (−1..1), u across it (−1..1): pointed ends, edges lifted.
    const wide = (width / 2) * (1 - v * v) ** 0.55;
    return [u * wide, height + 5 * v * v + 3.2 * u * u * (1 - v * v), v * reach];
  };
  const across = steps(6, -1, 1);
  const along = steps(18, -0.995, 0.995);
  return [
    sheet(
      'canopy',
      along.map((v) => across.map((u) => point(u, v))),
    ),
    ...along.slice(1).map((v, i) => tube('steel', point(0, along[i]!), point(0, v), 0.3, 0.3, 5)),
    tube('steel', [0, 0, 0], [0, height + 0.2, 0], 0.8, 0.55, 10),
    ...[-1, 1].flatMap((k) => [
      tube('steel', [0, height - 9, 0], point(0, k * 0.55), 0.3, 0.22, 6),
      tube('steel', [0, height - 9, 0], point(0, k * 0.28), 0.25, 0.2, 6),
    ]),
  ];
}

/** The control tower at the pits' end: a grey block, the dark slab above it, its open green head. */
const CONTROL: readonly Solid[] = [
  box('cladding', [0, 9, 0], [22, 18, 16]),
  box('glass', [0, 6, 8.1], [20, 8, 0.2]),
  box('cladding', [0, 22, 0], [12, 8, 10]),
  box('darkGrid', [0, 37, 0], [7, 22, 6]),
  ...[-3.2, 3.2].flatMap((x) => [-2.7, 2.7].map((z) => box('jade', [x, 53, z], [0.7, 10, 0.7]))),
  box('jade', [0, 58.2, 0], [7.4, 0.8, 6.4]),
  box('jade', [0, 53, 0], [7, 0.4, 6]),
];

/**
 * Sepang: the double main stand between the two straights under its hibiscus leaves, the control
 * tower with its open green head, palms and rainforest green.
 */
export const SEPANG_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    seats: {
      pattern: 'crowd',
      color: '#2f6f8f',
      shirts: ['#f0efe9', '#e8c21c', '#1f4fa0', '#d32a24', '#20232a', '#35a08e', '#e2ddd0'],
    },
    canopy: { color: '#e3dac2', roughness: 0.6, membrane: true },
    cladding: { pattern: 'panels', color: '#8f969b', roughness: 0.5, metallic: 0.3 },
    darkGrid: { pattern: 'windows', color: '#2c3137', accent: '#4a525a' },
    jade: { color: '#5fae9b', roughness: 0.4, metallic: 0.3 },
    blue: { color: '#1f3f94', roughness: 0.6 },
    yellow: { color: '#f1c40f', roughness: 0.6 },
    red: { color: '#cf2027', roughness: 0.6 },
  },
  kerbs: ['#d6211c', '#f4f4f2'],
  paint: {
    repeat: 12,
    atKerbs: 25,
    bands: [
      { to: 1.8, color: '#1f7a4d' },
      { to: 2.3, color: '#f0c419' },
    ],
  },
  grass: { dark: '#2f5a1f', light: '#5f9433' },
  build(track) {
    const set = new PropSet();
    const line = across(track, 0);
    set.put(line, startGantry(line.half, 'darkSteel', 'blue', 'startLamp'));
    const depth = standDepth(BANK);
    set.stand(track, 0.985, 'left', 4, BANK).stand(track, 0.853, 'left', 4, BANK);
    // The leaves over both banks, on the stand's middle line.
    const middle = frameOf(track, SEPANG_PLACES.mainStand);
    const reach = Math.max(middle.depth / 2, depth + 8);
    set.put(
      { at: middle.at, yaw: middle.yaw },
      steps(9, -BANK.length / 2 + 14, BANK.length / 2 - 14).flatMap((x) =>
        moved(leaf(33, reach, 27), [x, 0, 0]),
      ),
      [BANK.length + 20, -reach, reach],
    );
    set.put(beside(track, 0.066, 'right', 44), CONTROL, [26, -10, 10]);
    set
      .put(
        beside(track, 0.098, 'left', 14),
        flags(10, 6, 'white', ['blue', 'red', 'white', 'yellow']),
      )
      .put(beside(track, 0.13, 'right', 10), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.58, 'left', 10), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.775, 'right', 10), screen('screen', 'darkSteel', 14));
    return set;
  },
};
