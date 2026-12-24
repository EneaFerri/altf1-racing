import { AUSTIN_NORTH, AUSTIN_PLACES } from '../../themes/austinLayout';
import {
  across,
  away,
  bearing,
  beside,
  centreOf,
  COMMON,
  flags,
  footbridge,
  frameOf,
  lowest,
  PropSet,
  screen,
  skyline,
  startGantry,
  type StandShape,
} from './kit';
import {
  box,
  pipe,
  prism,
  sheet,
  steps,
  tube,
  type CircuitProps,
  type P3,
  type Solid,
} from './solids';

const MAIN: StandShape = {
  length: 330,
  tiers: [17, 14],
  crowd: 'seats',
  structure: 'concrete',
  glass: 'glass',
  roof: { finish: 'white', over: -1, sweep: 4 },
};

const HEIGHT = 77;

/**
 * The observation tower: stairs and lifts in a slim frame, the glass deck at 70 m, a veil of red
 * tubes falling from its top down its back and sweeping out over the amphitheatre's stage, `reach`
 * m away (+z).
 */
function observationTower(reach: number): Solid[] {
  const out: Solid[] = [
    box('glass', [0, 34, -1.5], [3.4, 68, 3.4]),
    box('white', [0, 70, 0], [9, 0.5, 9]),
    box('glass', [0, 71, 4.4], [9, 1.6, 0.1]),
    box('glass', [0, 71, -4.4], [9, 1.6, 0.1]),
    box('white', [0, 74.4, 0], [7, 0.4, 7]),
  ];
  for (const x of [-4, 4]) {
    for (const z of [-4, 4]) out.push(tube('white', [x, 0, z], [x * 0.9, 72, z * 0.9], 0.3, 0.24));
  }
  // The stairs, a flight each way every 7 m.
  for (let k = 0; k < 10; k++) {
    const y = 3.5 + k * 7;
    out.push(
      box('steel', [2.9, y, 0], [1.4, 0.3, 8], { pitch: k % 2 ? 0.42 : -0.42 }),
      box('steel', [-2.9, y, 0], [1.4, 0.3, 8], { pitch: k % 2 ? -0.42 : 0.42 }),
    );
  }
  // The veil: tubes side by side, fanning out as they fall.
  for (const u of steps(22, -1, 1)) {
    const line = steps(14).map((f): P3 => {
      const fall = f * 1.5;
      if (fall <= 1) return [u * (3.4 + fall * 1.6), HEIGHT - fall * 60, -5 - fall * 0.8];
      const g = (fall - 1) * 2;
      return [u * (5 + g * 15), 17 - 4.5 * Math.sin((g * Math.PI) / 2), -5.8 + (reach + 14) * g];
    });
    out.push(...pipe('red', line, 0.17, 5));
  }
  return out;
}

/** The amphitheatre: a stage under the veil, rows of seats fanning up in front of it. */
function amphitheatre(radius: number): Solid[] {
  const out: Solid[] = [
    box('darkSteel', [0, 1, -radius * 0.7], [30, 2, 14]),
    box('screen', [0, 8, -radius * 0.7 - 6.6], [22, 9, 0.2]),
  ];
  // The seats: from the front, a tread and a riser per row.
  const rows = steps(24).map((_, i): [number, number] => {
    const k = Math.ceil(i / 2);
    return [radius * 0.4 + k * 2.4, 0.6 + Math.floor(i / 2) * 0.7];
  });
  out.push(
    sheet(
      'lawnSeats',
      rows.map(([r, y]) =>
        steps(20, 0.14 * Math.PI, 0.86 * Math.PI).map((a): P3 => [
          Math.cos(a) * r,
          y,
          Math.sin(a) * r - radius * 0.5,
        ]),
      ),
    ),
  );
  return out;
}

/**
 * Austin (the Circuit of the Americas): the red-veiled tower and the amphitheatre, the stars and
 * stripes painted across the run-offs, red, white and blue kerbs, the main stand opposite the pits,
 * the city's towers far to the north-west.
 */
export const AUSTIN_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    seats: {
      pattern: 'crowd',
      color: '#5b6873',
      shirts: ['#f2f0ea', '#c8202a', '#1f3f8f', '#20232a', '#bf5700', '#8fb4d6', '#e0dccf'],
    },
    lawnSeats: {
      pattern: 'crowd',
      color: '#2c3238',
      shirts: ['#f2f0ea', '#c8202a', '#1f3f8f', '#bf5700', '#e0dccf'],
    },
    red: { color: '#c4161c', roughness: 0.35, metallic: 0.3 },
    blue: { color: '#1f3f8f', roughness: 0.6 },
    limestone: { pattern: 'panels', color: '#d8cbb0', roughness: 0.85 },
    cityBlue: { pattern: 'glass', color: '#93a7b5', tile: 12, roughness: 0.3, metallic: 0.3 },
    cityGrey: { pattern: 'windows', color: '#b3b9bc', accent: '#cbd1d4', tile: 12 },
    crown: { color: '#aeb9c0', roughness: 0.6 },
  },
  kerbs: ['#cf1f26', '#f4f4f2', '#23479c', '#f4f4f2'],
  paint: {
    repeat: 18,
    atKerbs: 40,
    bands: [
      { to: 2.2, color: '#c4202b' },
      { to: 3.8, color: '#eef0f0' },
      { to: 9, color: '#1f3f8f', alt: '#eef0f0', pattern: 'stars', size: 6 },
      { to: 10.8, color: '#eef0f0' },
      { to: 13.4, color: '#c4202b' },
    ],
  },
  grass: { dark: '#4f6a2a', light: '#929a50' },
  build(track) {
    const set = new PropSet();
    const line = across(track, 0);
    set.put(line, startGantry(line.half, 'darkSteel', 'red', 'startLamp'));
    set.stand(track, 0.022, 'right', 4, MAIN);

    // The tower faces its amphitheatre.
    const tower = frameOf(track, AUSTIN_PLACES.tower).at;
    const stage = frameOf(track, AUSTIN_PLACES.amphitheatre);
    const [dx, dz] = [stage.at.x - tower.x, stage.at.z - tower.z];
    const yaw = Math.atan2(dx, dz);
    set.put({ at: tower, yaw }, observationTower(Math.hypot(dx, dz)), [16, -8, 8]);
    set.put({ at: stage.at, yaw }, amphitheatre(stage.length / 2), [56, -26, 30]);
    set.put({ at: tower, yaw: yaw + Math.PI / 2 }, [
      prism(
        'limestone',
        [
          [-16, 8],
          [16, 8],
          [16, 14],
          [-16, 14],
        ],
        0,
        5,
        'white',
      ),
    ]);
    for (const at of [0.42, 0.56, 0.7]) {
      const place = across(track, at);
      set.put(place, footbridge(place.half, { steel: 'steel', band: 'red', deck: 'concrete' }));
    }
    set
      .put(beside(track, 0.13, 'left', 14), flags(7, 6, 'white', ['red', 'white', 'blue']))
      .put(beside(track, 0.14, 'right', 14), screen('screen', 'darkSteel', 16))
      .put(beside(track, 0.48, 'right', 12), screen('screen', 'darkSteel', 16))
      .put(beside(track, 0.7, 'right', 12), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.99, 'right', 12), screen('screen', 'darkSteel', 14));

    set.far(
      {
        ...away(centreOf(track), bearing(AUSTIN_NORTH, 318), 4300),
        level: lowest(track) - 10,
      },
      skyline(
        [
          [-420, 30, 30, 90, 'cityGrey'],
          [-330, 30, 30, 130, 'cityBlue'],
          [-250, 28, 28, 160, 'cityBlue', 12],
          [-170, 30, 30, 120, 'cityGrey'],
          [-90, 30, 26, 190, 'cityBlue'],
          [-10, 32, 30, 145, 'cityGrey'],
          [70, 28, 28, 208, 'cityBlue'],
          [160, 30, 30, 125, 'cityGrey'],
          [250, 30, 30, 105, 'cityBlue'],
          [360, 34, 30, 80, 'cityGrey'],
        ],
        'crown',
      ),
    );
    return set;
  },
};
