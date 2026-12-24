import { SUZUKA_NORTH, SUZUKA_PLACES } from '../../themes/suzukaLayout';
import {
  across,
  away,
  bearing,
  beside,
  centreOf,
  coaster,
  COMMON,
  crossingBridge,
  flags,
  frameOf,
  hills,
  lowest,
  PropSet,
  screen,
  startGantry,
  wheel,
  type StandShape,
} from './kit';
import { box, prism, sheet, steps, tube, type CircuitProps, type P3 } from './solids';

/** V1 and V2, the main stand. */
const MAIN: StandShape = {
  length: 300,
  tiers: [14, 16],
  crowd: 'seats',
  structure: 'concrete',
  glass: 'glass',
  roof: { finish: 'white', over: -2, sweep: 3.5 },
};

/** The amusement park's coaster round the wheel: a closed loop in the wheel's frame. */
const COASTER: readonly P3[] = steps(35, 0, (35 / 36) * 2 * Math.PI).map((a) => [
  -62 + Math.cos(a) * 34,
  8 + 6.5 * Math.sin(a * 3 + 0.6) + 2.5 * Math.cos(a * 2),
  -6 + Math.sin(a) * 20,
]);

/**
 * Suzuka: the big wheel and the coaster of the park beside the last corners, the main stand, the
 * white arch over the line and the timing tower, the green strip behind the red and white kerbs,
 * the Suzuka mountains to the west.
 */
export const SUZUKA_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    seats: {
      pattern: 'crowd',
      color: '#3f8f78',
      shirts: ['#f2f2ee', '#c9211e', '#1e2f63', '#20232a', '#e8872a', '#d9d9d4', '#5fb5a8'],
    },
    red: { color: '#cf2320', roughness: 0.5 },
    blue: { color: '#2c5fae', roughness: 0.5 },
    yellow: { color: '#efc21a', roughness: 0.5 },
    green: { color: '#2f9a56', roughness: 0.5 },
    rail: { color: '#d8452f', roughness: 0.4, metallic: 0.3 },
    hill: { color: '#7a93a0', roughness: 1 },
  },
  kerbs: ['#d6211c', '#f4f4f2'],
  paint: { repeat: 12, atKerbs: 25, bands: [{ to: 1.7, color: '#2c7a47' }] },
  grass: { dark: '#3c5f23', light: '#6d9038' },
  build(track) {
    const set = new PropSet();
    const line = across(track, 0);
    set.put(line, startGantry(line.half, 'white', 'white', 'startLamp'));
    set.stand(track, 0.018, 'left', 4, MAIN);
    set.put({ at: { x: 0, z: 0 }, yaw: 0, level: 0 }, crossingBridge(track, 'concrete'));

    // The white deck over the straight, bowed, on slim posts.
    const arch = across(track, 0.057);
    const w = arch.half + 2;
    set.put(arch, [
      sheet(
        'white',
        [0, 1].map((v) =>
          steps(12, -w, w).map((x): P3 => [x, 8 + v * 2.4 + (1 - (x / w) ** 2) * 0.9, 0]),
        ),
      ),
      box('steel', [0, 8.2, -0.8], [2 * w, 0.4, 1.4]),
      ...[-1, 1].map((k) => tube('white', [k * w, 0, 0], [k * w, 10.4, 0], 0.35)),
    ]);
    // The timing tower, a tall screen on each face.
    set.put(beside(track, 0.047, 'left', 6), [
      box('darkSteel', [0, 14, 0], [5, 28, 5]),
      box('screen', [0, 19, 2.6], [4.4, 16, 0.1]),
    ]);

    // The wheel's place is its footprint: the wheel turned to be seen from the straight.
    const park = frameOf(track, SUZUKA_PLACES.wheel);
    set.put(
      park,
      [
        ...wheel(24, 27.5, 32, {
          rim: 'white',
          steel: 'steel',
          cabins: ['red', 'yellow', 'blue', 'green'],
        }),
        ...coaster(COASTER, 'rail', 'white'),
        prism(
          'white',
          [
            [-9, 3],
            [9, 3],
            [9, 11],
            [-9, 11],
          ],
          0,
          4,
          'red',
        ),
      ],
      [70, -18, 18],
    );

    set
      .put(beside(track, 0.09, 'left', 8), flags(10, 5, 'white', ['white', 'red']))
      .put(beside(track, 0.128, 'left', 10), screen('screen', 'darkSteel'))
      .put(beside(track, 0.53, 'left', 8), screen('screen', 'darkSteel'))
      .put(beside(track, 0.945, 'right', 12), screen('screen', 'darkSteel'));

    const west = away(centreOf(track), bearing(SUZUKA_NORTH, 280), 3600);
    set.far(
      { ...west, level: lowest(track) - 10 },
      hills(
        [
          [-2300, 260, 1700],
          [-1300, 380, 1900],
          [-300, 460, 2100],
          [800, 400, 2000],
          [1900, 300, 1900],
        ],
        'hill',
      ),
    );
    return set;
  },
};
