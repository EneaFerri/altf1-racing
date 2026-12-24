import type { Track } from '@altf1/shared';
import { across, alongWall, beside, COMMON, PropSet, round, screen, startGantry } from './kit';
import { box, prism, sheet, steps, tube, type CircuitProps, type P3, type Solid } from './solids';

/** The podium's deck over the pit lane: its height, the garages' face behind the pit wall (m). */
const DECK = 6.6;
const GARAGES = 24;

/**
 * The podium, hung over the pit lane and out to the track: a walkway from the pit building to a round
 * platform, its steps and backdrop, stays back to a mast on the roof.
 */
const PODIUM: readonly Solid[] = [
  box('white', [0, DECK - 0.35, -GARAGES / 2 - 1], [4.4, 0.7, GARAGES - 2]),
  ...[-2.1, 2.1].map((x) =>
    box('steel', [x, DECK + 0.6, -GARAGES / 2 - 3], [0.08, 1.1, GARAGES - 6]),
  ),
  prism('white', moon(4.6), DECK - 0.8, DECK, 'grey'),
  prism('green', moon(4.65), DECK - 0.95, DECK - 0.8),
  // The three steps, the backdrop in the flag's colours.
  box('grey', [0, DECK + 0.45, -2.6], [1.5, 0.9, 1.3]),
  box('grey', [-1.55, DECK + 0.3, -2.6], [1.5, 0.6, 1.3]),
  box('grey', [1.55, DECK + 0.2, -2.6], [1.5, 0.4, 1.3]),
  ...(['green', 'white', 'red'] as const).map((c, i) =>
    box(c, [(i - 1) * 1.9, DECK + 1.7, -3.7], [1.9, 3.2, 0.12]),
  ),
  // Its stays and their masts, on the pit building's side of the lane.
  ...[-2.6, 2.6].flatMap((x) => [
    tube('steel', [x, 0, -GARAGES], [x, 14.5, -GARAGES + 0.8], 0.28, 0.18),
    tube('steel', [x, 14.2, -GARAGES + 0.8], [x * 0.8, DECK, -4.5], 0.07),
    tube('steel', [x, 14.2, -GARAGES + 0.8], [x * 0.8, DECK, -13], 0.07),
  ]),
];

/** The platform's outline: round, its middle 1.6 m behind the wall. */
function moon(radius: number): [number, number][] {
  return round(radius, 28).map(([x, z]) => [x, z - 1.6]);
}

/** Italian flags in a row along x, `gap` m apart. */
const tricolours = (count: number, gap: number): Solid[] =>
  steps(count - 1, (-(count - 1) / 2) * gap, ((count - 1) / 2) * gap).flatMap((x, i) => {
    const wave = (u: number, v: number): P3 => [
      x + 0.1 + u * 2.7,
      9.6 - v * 1.8 - u * 0.25,
      Math.sin(u * 5 + i) * 0.28 * u,
    ];
    const third = (k: number): P3[][] =>
      [0, 1].map((v) => steps(3).map((f) => wave((k + f) / 3, v)));
    return [
      tube('white', [x, 0, 0], [x, 9.8, 0], 0.09, 0.05, 6),
      sheet('green', third(0)),
      sheet('white', third(1)),
      sheet('red', third(2)),
    ];
  });

/** A lattice mast with its lamps, over the trees of the park (the paddock's). */
const mast = (height: number): Solid[] => [
  ...[
    [-0.6, -0.6],
    [0.6, -0.6],
    [0.6, 0.6],
    [-0.6, 0.6],
  ].map(([x, z]) => tube('steel', [x!, 0, z!], [x! * 0.4, height, z! * 0.4], 0.09, 0.06, 5)),
  ...steps(Math.round(height / 2.5), 1, height - 0.5).map((y) =>
    box('steel', [0, y, 0], [1.2 - (0.7 * y) / height, 0.08, 1.2 - (0.7 * y) / height]),
  ),
  box('darkSteel', [0, height + 0.5, 0], [3.4, 1, 0.5]),
];

/** The green screens at the foot of the straight's tall fences. */
const greenScreen = (track: Track, side: 'left' | 'right', from: number, to: number): Solid =>
  sheet('greenScreen', [
    alongWall(track, from, to, side, 0.12, 1.05),
    alongWall(track, from, to, side, 0.12, 1.75),
  ]);

/** The tall fence before the main stand: its net, a post every 3 m. */
const fence = (track: Track, side: 'left' | 'right', from: number, to: number): Solid[] => {
  const foot = alongWall(track, from, to, side, 0.1, 0.9);
  return [
    sheet('net', [foot, alongWall(track, from, to, side, 0.1, 4.2)]),
    ...foot.map(([x, y, z]) => tube('steel', [x, y - 0.9, z], [x, y + 3.4, z], 0.05, 0.05, 5)),
  ];
};

/**
 * Monza, the Temple of Speed: the tricolour's kerbs in blocks of two metres, the main stand's roof,
 * the podium hung over the pit lane, Italian flags, the straight's green screens, the Tifosi in red.
 */
export const MONZA_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    red: { color: '#c8202b', roughness: 0.6 },
    green: { color: '#0b8a4a', roughness: 0.6 },
    net: { pattern: 'lattice', color: '#8f969c', roughness: 0.5, metallic: 0.5, tile: 0.35 },
    greenScreen: { color: '#1c6b45', roughness: 0.8 },
    grey: { color: '#9da2a6', roughness: 0.7 },
    roof: { pattern: 'panels', color: '#dfe2e2', roughness: 0.5, metallic: 0.2 },
    tifosi: {
      pattern: 'crowd',
      color: '#8d9297',
      shirts: [
        '#d3121f',
        '#c40f1c',
        '#e02331',
        '#d3121f',
        '#f2f2f0',
        '#c40f1c',
        '#20242c',
        '#f4c400',
      ],
    },
  },
  kerbs: ['#cf2230', '#f3f3f0', '#12935a', '#f3f3f0'],
  kerbBlock: 1.9,
  // The strip of green concrete behind the kerbs.
  paint: {
    repeat: 12,
    atKerbs: 4,
    bands: [
      { to: 1.05, color: '#4a4b4d' },
      { to: 1.7, color: '#1f7d4c' },
    ],
  },
  crowd: {
    seat: '#8d9297',
    shirts: [
      '#d3121f',
      '#c40f1c',
      '#e02331',
      '#d3121f',
      '#f2f2f0',
      '#b80d19',
      '#20242c',
      '#f4c400',
    ],
  },
  build(track) {
    const set = new PropSet();
    set.put(
      across(track, 0),
      startGantry(across(track, 0).half, 'darkSteel', 'green', 'startLamp'),
    );
    // The main stand (Tribuna Centrale), in place of its plain footprint.
    set.stand(track, 0.0456, 'left', 6, {
      length: 60,
      tiers: [12, 12],
      crowd: 'tifosi',
      structure: 'concrete',
      glass: 'glass',
      roof: { finish: 'roof', over: 1, sweep: 1.6 },
    });
    set.put(beside(track, 0.009, 'right', 0.2), PODIUM);
    set.put(beside(track, 0.074, 'left', 9), tricolours(12, 7));
    set.put(beside(track, 0.9, 'left', 22), tricolours(9, 7));
    set
      .put(beside(track, 0.143, 'right', 9), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.35, 'left', 9), screen('screen', 'darkSteel'))
      .put(beside(track, 0.725, 'left', 9), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.915, 'left', 22), screen('screen', 'darkSteel', 14));
    set
      .put(beside(track, 0.985, 'right', 62), mast(34))
      .put(beside(track, 0.06, 'right', 60), mast(34));
    // On both sides after the pits, down to the Rettifilo's braking.
    set.put({ at: { x: 0, z: 0 }, yaw: 0, level: 0 }, [
      greenScreen(track, 'left', 0.082, 0.138),
      greenScreen(track, 'right', 0.086, 0.138),
      ...fence(track, 'left', 0.0385, 0.0535),
    ]);
    return set;
  },
};
