import {
  across,
  beside,
  COMMON,
  flags,
  PropSet,
  sampleAt,
  screen,
  stand,
  standDepth,
  startGantry,
  umbrella,
  type StandShape,
} from './kit';
import { box, moved, sheet, steps, tube, type CircuitProps, type P3, type Solid } from './solids';

/** The main stand: about 29,000 seats in two tiers under a cantilevered roof. */
const MAIN: StandShape = {
  length: 330,
  tiers: [18, 16],
  crowd: 'seats',
  structure: 'concrete',
  glass: 'glass',
  roof: { finish: 'shell', over: 4, sweep: 5 },
};
/** The stands along the end of the back straight, under their lotus leaves. */
const LOTUS: StandShape = { length: 230, tiers: [20], crowd: 'seats', structure: 'concrete' };

/** A wing over the straight: a lens `length` m long across it, on four legs. */
function wing(left: number, right: number): Solid[] {
  const half = 17;
  const skin = (top: number): P3[][] =>
    steps(8, -1, 1).map((v) =>
      steps(20).map((u): P3 => {
        const taper = Math.sin(Math.min(1, Math.max(0, u * 0.96 + 0.02)) * Math.PI) ** 0.45;
        const lens = Math.sqrt(Math.max(0, 1 - v * v));
        return [
          left + (right - left) * u,
          33 + top * lens * taper,
          v * half * (0.45 + 0.55 * taper),
        ];
      }),
    );
  const legs = [left + 14, right - 12];
  return [
    sheet('shell', skin(4.6)),
    sheet('soffit', skin(-3.4)),
    // The glazed gallery between the skins.
    box('glass', [(left + right) / 2, 33.4, 0], [(right - left) * 0.8, 3.2, 2 * half * 0.8]),
    ...legs.flatMap((x) =>
      [-8, 8].flatMap((z) => [
        box('white', [x, 15, z], [3, 30, 5]),
        tube('steel', [x, 20, z], [x + (x < 0 ? 14 : -14), 30.5, z], 0.5),
      ]),
    ),
    ...legs.map((x) => box('glass', [x, 15, 0], [6, 30, 11])),
  ];
}

/**
 * Shanghai: the main stand between its two wings over the start straight, the lotus leaf umbrellas
 * over the stands of the back straight, red and gold seats, the run-off in teal round the snail.
 */
export const SHANGHAI_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    seats: {
      pattern: 'crowd',
      color: '#c5281f',
      shirts: ['#e3b21c', '#d63a2a', '#f1efe8', '#23262d', '#e3b21c', '#d8d3c4', '#b51f1c'],
    },
    shell: { color: '#e4e7e8', roughness: 0.3, metallic: 0.35 },
    soffit: { color: '#c4c9cc', roughness: 0.5, metallic: 0.2 },
    leaf: { color: '#f3f1e8', roughness: 0.6, membrane: true },
    red: { color: '#c8201c', roughness: 0.6 },
    gold: { color: '#e9b417', roughness: 0.6 },
  },
  kerbs: ['#d8231d', '#f3f3f1'],
  paint: {
    repeat: 12,
    atKerbs: 30,
    bands: [
      { to: 3.2, color: '#1f8f7c' },
      { to: 3.7, color: '#eef0ee' },
      { to: 7, color: '#83898b' },
    ],
  },
  grass: { dark: '#566f2a', light: '#93994c' },
  build(track) {
    const set = new PropSet();
    const line = across(track, 0);
    set.put(line, startGantry(line.half, 'darkSteel', 'red', 'startLamp'));
    const middle = 0.012;
    set.stand(track, middle, 'left', 4, MAIN);
    for (const k of [-1, 1]) {
      const place = across(track, middle + (k * (MAIN.length / 2 + 24)) / track.length);
      set.put(place, wing(-place.half - 48, place.half + 54));
    }
    for (const at of [0.8415, 0.9175]) {
      const place = beside(track, at, 'left', 5);
      const depth = standDepth(LOTUS);
      const leaves = steps(7, -LOTUS.length / 2 + 14, LOTUS.length / 2 - 14).flatMap((x) =>
        moved(umbrella('leaf', 'steel', { radius: 17, low: 17.5, high: 23, lobes: 8 }), [
          x,
          0,
          -depth * 0.62,
        ]),
      );
      set.put(place, [...stand(LOTUS), ...leaves], [LOTUS.length + 8, -depth - 6, 1]);
    }
    const start = sampleAt(track, 0.06);
    set
      .put(beside(track, 0.065, 'left', 8), flags(12, 5, 'white', ['red', 'gold']))
      .put(beside(track, 0.19, 'left', 10), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.55, 'right', 10), screen('screen', 'darkSteel', 14))
      .put(
        { ...beside(track, 0.79, 'left', 8), level: start.height },
        screen('screen', 'darkSteel'),
      );
    return set;
  },
};
