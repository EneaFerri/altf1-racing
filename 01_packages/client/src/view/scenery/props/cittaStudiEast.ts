import { CITTA_STUDI_PLACES } from '../../themes/cittaStudiLayout';
import {
  block,
  corners,
  modern,
  outline,
  PARAPET,
  solar,
  tiled,
  type Rect,
} from './cittaStudiCampus';
import { alongWalls, archPanel, hipped, windowRows } from './masonry';
import { box, moved, prism, sheet, sign, steps, tube, type P3, type Solid } from './solids';

/**
 * Città Studi round the campus: the Politecnico's newer buildings on Via Ponzio, Via Bassini and Via
 * Clericetti (19 to 26, 41), the churches of Santa Monica and San Pio X, the Romano swimming pool,
 * the Giuriati's athletics track, a historic tram. In world coordinates, y from the ground. Pure.
 * See 01_docs/cittaStudi.md.
 */

const P = CITTA_STUDI_PLACES;
const WINDOWS = { frame: 'frame', glass: 'pane' };

/** Building 41, "Ebony" (2025): three pairs of black boxes, one behind fine louvres, glass between. */
function ebony(): Solid[] {
  const top = 26;
  return [
    ...[48.4, 86.2, 124.4].flatMap((x): Solid[] => {
      const north: Rect = [x, -262.6, x + 21.4, -249.4];
      const south: Rect = [x + 3, -248.4, x + 18.4, -224.4];
      return [
        block('ebony', north, 3.6, top + 3),
        block('ebonyGlass', north, 0, 3.6, -1.2),
        // The louvres, floor after floor, up past its roof.
        ...steps(30, 3.9, top + 2.8).map((y) => block('ebonyFin', north, y, y + 0.22, 0.28)),
        ...solar([x + 2, -261, x + 19, -251.5], top + 2.9),
        block('ebonyGlass', [x + 3, -249.4, x + 18.4, -248.4], 0, top - 0.5),
        block('ebony', south, 3.6, top),
        block('ebonyGlass', south, 0, 3.6, -1.2),
        ...steps(5, 7.2, top - 3.4).map((y) => block('ebonyFin', south, y, y + 0.07, 0.05)),
        // Tall slots of windows between its smooth panels.
        ...alongWalls(corners(south), 3.1, () => [
          box('ebonyGlass', [0, 14.6, 0], [1, 20.4, 0.12]),
        ]),
        ...solar([x + 5, -246, x + 16.4, -227], top),
      ];
    }),
    // The glazed links between the three.
    ...[69.8, 107.6].flatMap((x) => [
      block('ebonyGlass', [x, -261, x + 16.6, -251], 0, top - 5),
      block('roofGrey', [x, -261, x + 16.6, -251], top - 5, top - 4.7),
    ]),
  ];
}

/** Building 25, "Emilio Massa": four floors under one low metal pyramid with a round lantern. */
function building25(): Solid[] {
  const rect: Rect = [264.8, -75, 296, -46];
  const [w, n, e, s] = rect;
  const top = 15.4;
  return [
    prism('clinkerBrown', corners(rect), -1, top),
    ...windowRows(WINDOWS, corners(rect), [1.2, 5, 8.8, 12.2], 3, [1.6, 1.7]),
    ...[4.2, 8, 11.6].map((y) => block('concretePale', rect, y, y + 0.35, 0.1)),
    ...moved(hipped('roofMetal', e - w, s - n, top, 4.4), [(w + e) / 2, 0, (n + s) / 2]),
    block('roofMetal', rect, top - 0.3, top + 0.05, 0.6),
    tube('glass', [283, top + 1, -61], [283, top + 6, -61], 3.6, 3.6, 20),
    tube('roofMetal', [283, top + 6, -61], [283, top + 7.2, -61], 4, 0.5, 20),
    sign('EDIFICIO 25', [e + 0.12, 3.9, -52], [4.6, 0.6], ['#ffffff', '#102c53'], {
      yaw: Math.PI / 2,
    }),
  ];
}

/** Building 26: two long glazed floors, cars on the roof under rows of solar panels. */
function building26(): Solid[] {
  const rect: Rect = [237, 114.9, 304.6, 160];
  const [w, n, e, s] = rect;
  return [
    block('labGlass', rect, 0, 8.2, -0.5),
    block('panelGrey', rect, -1, 0.9),
    block('panelGrey', rect, 3.9, 5.2),
    block('panelGrey', rect, 8, 9.2),
    ...alongWalls(corners(rect), 3.6, () => [box('steelGrey', [0, 4.5, 0.02], [0.18, 8.4, 0.3])]),
    ...steps(8, n + 3.5, s - 3.5).flatMap((z) => [
      box('solar', [(w + e) / 2, 11.9, z], [e - w - 6, 0.1, 3.7], { pitch: 0.12 }),
      ...steps(6, w + 5, e - 5).map((x) => tube('steelGrey', [x, 9, z], [x, 11.8, z], 0.09)),
    ]),
    block('concretePale', [260, 130, 280, 141], 9, 13),
    sign('EDIFICIO 26', [271, 6.6, n - 0.1], [6, 0.8], ['#ffffff', '#102c53'], { yaw: Math.PI }),
  ];
}

/** Santa Monica: its grey stone front with two lanterns on Via Ponzio, copper roofs, brick wings. */
function santaMonica(): Solid[] {
  const [shoulder, ridge] = [19, 21.5];
  const half = 10.6;
  const lantern = (x: number, z: number, y: number, r: number): Solid[] => [
    tube('stoneGrey', [x, y, z], [x, y + 1, z], r + 0.35, r + 0.35, 12),
    ...steps(7, 0, (7 / 8) * 2 * Math.PI).map((a) =>
      tube(
        'stoneGrey',
        [x + Math.cos(a) * r, y + 1, z + Math.sin(a) * r],
        [x + Math.cos(a) * r, y + 4, z + Math.sin(a) * r],
        0.2,
        0.2,
        6,
      ),
    ),
    tube('shadow', [x, y + 1, z], [x, y + 4, z], r * 0.6, r * 0.6, 10),
    tube('stoneGrey', [x, y + 4, z], [x, y + 4.5, z], r + 0.4, r + 0.4, 12),
    tube('copper', [x, y + 4.5, z], [x, y + 5.6, z], r + 0.2, r * 0.7, 12),
    tube('copper', [x, y + 5.6, z], [x, y + 6.8, z], r * 0.7, 0.1, 12),
  ];
  const front: Solid[] = [
    box('stoneGrey', [0, shoulder / 2, -1.2], [2 * half, shoulder, 2.4]),
    // Its two towers, narrower as they rise.
    ...[-1, 1].flatMap((k) => [
      box('stoneGrey', [k * 8.2, 7.2, 0.2], [5.4, 14.4, 1.4]),
      box('stoneGrey', [k * 8.2, 10, -1.6], [4.6, 20, 4]),
      box('stoneDark', [k * 8.2, 14.5, -0.4], [5.8, 0.4, 3.4]),
      box('stoneDark', [k * 8.2, 20.1, -1.6], [5, 0.4, 4.4]),
    ]),
    // The gable, the great blind arch over the door.
    sheet('stoneGrey', [
      [
        [-5.6, shoulder, 0.02],
        [5.6, shoulder, 0.02],
      ],
      [
        [-0.05, ridge + 0.6, 0.02],
        [0.05, ridge + 0.6, 0.02],
      ],
    ]),
    archPanel('stoneDark', [0, 5.8, 0.06], 7.4, 7.2),
    archPanel('shadow', [0, 7.2, 0.12], 4.6, 5.4),
    box('stoneDark', [0, 5.7, 0.5], [7, 0.7, 1.2]),
    ...[-2.5, 2.5].map((x) => tube('marbleOchre', [x, 0.6, 0.8], [x, 5.4, 0.8], 0.42, 0.36, 12)),
    archPanel('stoneDark', [0, 0.3, 0.1], 4, 3.2),
    archPanel('copperDark', [0, 0.3, 0.16], 3, 3),
    box('stoneGrey', [0, 0.2, 1.4], [8, 0.4, 2.2]),
  ];
  const middle = -353.9;
  return [
    ...moved(front, [-106.9, 0, middle], -Math.PI / 2),
    ...[-8.2, 8.2].flatMap((dz) => lantern(-105.2, middle + dz, 20.2, 1.5)),
    block('stoneGrey', [-104.4, -363.5, -75.5, -344.6], 0, 16.4),
    sheet('copper', [
      [
        [-104.4, 16.4, -364.3],
        [-75.2, 16.4, -364.3],
      ],
      [
        [-104.4, ridge, middle],
        [-75.2, ridge, middle],
      ],
      [
        [-104.4, 16.4, -343.8],
        [-75.2, 16.4, -343.8],
      ],
    ]),
    tube('stoneGrey', [-79, 15, middle], [-79, 23.5, middle], 4.6, 4.6, 16),
    tube('copper', [-79, 23.5, middle], [-79, 26.4, middle], 4.9, 3.1, 16),
    tube('copper', [-79, 26.4, middle], [-79, 28, middle], 3.1, 0.2, 16),
    ...lantern(-79, middle, 27.4, 0.9),
  ];
}

/** The two low brick wings of small arches at Santa Monica's sides, on Via Ponzio. */
const brickWing = (length: number): Solid[] => [
  box('brickRed', [0, 3.1, -1.5], [length, 6.2, 3]),
  box('stoneDark', [0, 6.3, -1.5], [length + 0.2, 0.25, 3.3]),
  ...steps(Math.max(1, Math.floor(length / 2.6) - 1), -length / 2 + 1.5, length / 2 - 1.5).map(
    (x) => archPanel('shadow', [x, 3, 0.06], 1.5, 1.2),
  ),
];

/** San Pio X (1955): a plain front of green mosaic between the houses, a porch up white steps. */
function sanPioX(): Solid[] {
  const [half, shoulder] = [7.8, 14];
  const crown = (up: number, z: number): P3[] =>
    [-1, -0.62, -0.6, -0.3, 0, 0.3, 0.6, 0.62, 1].map((u) => [
      u * half,
      shoulder + up + (Math.abs(u) > 0.61 ? 0 : 0.5 + 0.9 * Math.cos((u / 0.6) * (Math.PI / 2))),
      z,
    ]);
  const foot = (y: number, z: number): P3[] => crown(0, z).map(([x]) => [x, y, z]);
  return [
    sheet('mosaicGreen', [foot(3.4, 0), crown(0, 0)]),
    sheet('stoneDark', [crown(0, 0.12), crown(0.35, 0.12)]),
    sheet('stoneDark', [crown(0.35, 0.12), crown(0.35, -0.8)]),
    box('stuccoPale', [0, 6.8, -16.9], [2 * half, 13.6, 33.6]),
    block('roofGrey', [-half, -33.6, half, 0], 13.6, 13.9),
    box('white', [0, 1.75, 0.5], [2 * half + 1, 3.5, 1.4]),
    // The porch, its low gable, the steps.
    box('shadow', [0, 5, 0.1], [4.6, 3.8, 0.2]),
    ...[-2.6, 2.6].map((x) => box('concretePale', [x, 5, 0.9], [0.4, 3.9, 1.8])),
    box('concretePale', [0, 7.1, 0.95], [6.4, 0.45, 2.4]),
    sheet('concretePale', [
      [
        [-3.2, 7.3, 2.1],
        [3.2, 7.3, 2.1],
      ],
      [
        [-0.05, 8, 2.1],
        [0.05, 8, 2.1],
      ],
    ]),
    sign('S. PIO X', [0, 7.5, 2.16], [2, 0.36], ['#5a564e', '#cfccc4'], { serif: true }),
    ...steps(9, 0.15, 3.1).map((y, i) => box('plinth', [0, y / 2, 5 - i * 0.36], [5, y, 0.4])),
    // The tall thin cross.
    tube('iron', [0, 9.4, 0.3], [0, 17.8, 0.3], 0.07),
    box('iron', [0, 16.9, 0.3], [1.7, 0.12, 0.1]),
  ];
}

/** The Besta institute's offices: orange plaster under a long curved metal roof. */
function besta(): Solid[] {
  const ring = outline(P.besta);
  const arc = (x: number): P3[] =>
    steps(10, -1, 1).map((u) => [x, 14.2 + 3.2 * (1 - u * u), 74.9 + u * 14.6]);
  return [
    prism('orangePlaster', ring, -1, 14.2),
    ...windowRows({ frame: 'white', glass: 'pane' }, ring, [1.4, 4.8, 8.2, 11.4], 3.2, [1.7, 1.6]),
    sheet('roofMetal', [arc(312.4), arc(327.8)]),
    ...[312.6, 327.6].map((x) =>
      sheet('orangePlaster', [arc(x).map(([, , z]): P3 => [x, 14.1, z]), arc(x)]),
    ),
  ];
}

/** An oval ring round (cx, cz): `half` m of straight either way along x, ends of `radius`. */
const oval = (cx: number, cz: number, half: number, radius: number): [number, number][] =>
  steps(47, 0, (47 / 48) * 2 * Math.PI).map((a) => [
    cx + Math.sign(Math.cos(a) || 1) * half + Math.cos(a) * radius,
    cz + Math.sin(a) * radius,
  ]);

/** The Giuriati's athletics track behind the pits: red lanes round a football pitch. */
function giuriati(): Solid[] {
  const [cx, cz] = [108, -99.5];
  const ring = (radius: number, y: number): P3[] => {
    const points = oval(cx, cz, 35, radius);
    return [...points, points[0]!].map(([x, z]) => [x, y, z]);
  };
  return [
    sheet('tartan', [ring(51, 0.12), ring(41.4, 0.12)]),
    ...steps(5, 43, 49.4).map((r) => sheet('lineWhite', [ring(r, 0.15), ring(r + 0.09, 0.15)])),
    prism('pitch', oval(cx, cz, 35, 41.4), 0.09, 0.1),
    ...[-1, 1].flatMap((k) => [
      ...[-3.66, 3.66].map((z) =>
        tube('white', [cx + k * 50, 0, cz + z], [cx + k * 50, 2.44, cz + z], 0.07),
      ),
      box('white', [cx + k * 50, 2.44, cz], [0.14, 0.14, 7.4]),
    ]),
  ];
}

/** The Romano swimming pool (Secchi, 1929): its yellow pavilion on Via Ampère, white sail shades. */
function romano(): Solid[] {
  const [x, z] = [-150.5, -415];
  return [
    ...modern('yellow', [x - 6.5, z - 11, x + 6.5, z + 11], 8, { sills: [1.4, 5], bay: 3.4 }),
    ...tiled([x - 6.5, z - 11, x + 6.5, z + 11], 8.8),
    ...[-262, -248, -230, -208, -194].flatMap((sx): Solid[] => [
      tube('steelGrey', [sx, 0, -371.8], [sx, 5, -371.8], 0.08, 0.05),
      sheet('sail', [
        [
          [sx - 3.2, 2.4, -376],
          [sx + 3.2, 2.4, -376],
        ],
        [
          [sx - 0.1, 4.9, -371.8],
          [sx + 0.1, 4.9, -371.8],
        ],
      ]),
    ]),
  ];
}

/** Generic modern buildings of the Politecnico and the CNR, after the photograph from above. */
const MODERN: readonly { readonly at: readonly [number, number]; readonly solids: Solid[] }[] = [
  {
    at: [-30, -205],
    solids: [
      ...modern('panelWhite', [-47.6, -211.4, -10, -193.4], 11.2, { sills: [1.2, 4.8, 8.4] }),
      ...modern('panelWhite', [-51, -231, -23.6, -211.4], 11.2, { sills: [1.2, 4.8, 8.4] }),
    ],
  },
  {
    at: [76, -195],
    solids: [
      ...modern('panelWhite', [30, -202.6, 123, -186.4], 18, { sills: [1.4, 5.6, 9.8, 14] }),
      ...solar([42, -200, 116, -189], 18 + PARAPET),
      prism('clinkerBrown', outline(P.ed20).slice(3, 6), 0, 7, 'roofPale'),
    ],
  },
  {
    // Building 21: six floors behind upright concrete blades, stepped terraces.
    at: [179, -235],
    solids: [
      prism('concretePale', outline(P.ed21), -1, 21.4, 'roofGrey'),
      ...windowRows(WINDOWS, outline(P.ed21), [1.4, 4.9, 8.4, 11.9, 15.4, 18.6], 2.6, [1.7, 1.8]),
      ...alongWalls(outline(P.ed21), 2.6, () => [
        box('concretePale', [1.3, 11.6, 0.45], [0.22, 19.6, 0.9]),
      ]),
      block('panelGrey', [172, -246, 188, -232], 21.4, 24.6),
    ],
  },
  {
    // Building 22: two square towers with white frames on their roofs' edges.
    at: [262, -111],
    solids: [
      ...[
        [232.8, -120.6, 258, -101.4],
        [264.6, -120.6, 291, -101.4],
      ].flatMap((r) => {
        const rect = r as unknown as Rect;
        return [
          prism('concretePale', corners(rect), -1, 24, 'roofPale'),
          ...steps(6, 1.2, 21).map((y) => block('ribbon', rect, y, y + 1.7, 0.03)),
          ...alongWalls(corners(rect), 3.2, () => [
            box('concretePale', [0, 12, 0.16], [0.5, 24, 0.4]),
          ]),
          // The open white frame round its roof.
          ...(
            [
              [rect[0], rect[1], rect[2], rect[1] + 1],
              [rect[0], rect[3] - 1, rect[2], rect[3]],
              [rect[0], rect[1], rect[0] + 1, rect[3]],
              [rect[2] - 1, rect[1], rect[2], rect[3]],
            ] as const
          ).map((side) => block('white', side, 25.4, 25.8)),
          ...alongWalls(corners(rect), 3.2, () => [box('white', [0, 24.8, -0.2], [0.3, 1.8, 0.3])]),
        ];
      }),
      block('labGlass', [258, -118, 264.6, -104], 0, 21),
      block('panelGrey', [240, -116, 252, -107], 24, 27),
    ],
  },
  {
    at: [264, -84],
    solids: [
      ...modern('panelWhite', [244.2, -91.6, 284, -77.2], 5, { sills: [1.2], bay: 3.8 }),
      ...steps(3, -89.4, -79.4).map((z) =>
        box('white', [264, 5.9, z], [39, 0.16, 3.4], { pitch: 0.3 }),
      ),
    ],
  },
  {
    at: [244, -60],
    solids: [
      ...modern('clinkerPale', [233.6, -72.6, 249.4, -48.4], 14.4, {
        sills: [1.2, 4.7, 8.2, 11.7],
      }),
      ...modern('clinkerPale', [249.4, -64.2, 254.4, -48.4], 11, { sills: [1.2, 4.7, 8.2] }),
      block('hedge', [234.4, -51.4, 254, -49.2], 11.6, 12.6),
    ],
  },
  {
    // The Giuriati's gym by the line: white panels, solar roof.
    at: [-12, -35],
    solids: [
      ...modern('panelWhite', [-23.4, -45, -1.2, -20.8], 8, { sills: [1.2, 4.8], bay: 3.6 }),
      ...solar([-21.6, -43, -3, -23], 8 + PARAPET),
      sign('GIURIATI FIT CENTER', [-12.3, 6.9, -20.6], [10, 0.9], ['#ffffff', '#102c53']),
    ],
  },
];

/** Every building east of the campus, the churches, the pool: where, and its solids. */
export const EAST: readonly { readonly at: readonly [number, number]; readonly solids: Solid[] }[] =
  [
    { at: [97, -243], solids: ebony() },
    { at: [280, -60], solids: building25() },
    { at: [271, 137], solids: building26() },
    { at: [-90, -354], solids: santaMonica() },
    { at: [-107, -372], solids: moved(brickWing(10), [-106.4, 0, -370.4], -Math.PI / 2) },
    { at: [-107, -336], solids: moved(brickWing(10), [-106.4, 0, -337.4], -Math.PI / 2) },
    { at: [-423.7, -297], solids: moved(sanPioX(), [-423.7, 0, -279.9]) },
    { at: [320, 75], solids: besta() },
    { at: [108, -99.5], solids: giuriati() },
    { at: [-150, -415], solids: romano() },
    ...MODERN,
  ];

/** A tram of Milan's 1500 series (1928), still in service: `length` along x, cream over yellow. */
export function tram(): Solid[] {
  const [length, half] = [13.6, 1.15];
  const windows = steps(9, -length / 2 + 2, length / 2 - 2);
  return [
    box('tramYellow', [0, 1.25, 0], [length - 1.6, 1.1, 2 * half]),
    box('tramCream', [0, 2.35, 0], [length - 1.6, 1.15, 2 * half - 0.04]),
    ...[-1, 1].flatMap((k) => [
      // Its platforms, narrower at the ends.
      box('tramYellow', [k * (length / 2 - 0.45), 1.25, 0], [0.9, 1.1, 1.7]),
      box('tramCream', [k * (length / 2 - 0.45), 2.35, 0], [0.88, 1.15, 1.66]),
      box('pane', [k * (length / 2 + 0.01), 2.35, 0], [0.04, 0.85, 1.3]),
      tube(
        'lampWarm',
        [k * (length / 2), 1.35, 0],
        [k * (length / 2 + 0.1), 1.35, 0],
        0.16,
        0.16,
        12,
      ),
      box('steelBlack', [k * (length / 2 + 0.05), 0.62, 0], [0.3, 0.16, 1.9]),
      box('steelBlack', [k * 3.1, 0.42, 0], [2.8, 0.5, 1.7]),
      ...[-0.9, 0.9].flatMap((x) =>
        [-1, 1].map((s) =>
          tube('rail', [k * 3.1 + x, 0.34, s * 0.68], [k * 3.1 + x, 0.34, s * 0.8], 0.34, 0.34, 14),
        ),
      ),
    ]),
    ...windows.flatMap((x) =>
      [-1, 1].map((s) => box('pane', [x, 2.36, s * half], [0.95, 0.85, 0.05])),
    ),
    box('roofGrey', [0, 3.02, 0], [length - 0.6, 0.22, 2 * half + 0.1]),
    box('roofGrey', [0, 3.28, 0], [length - 3, 0.34, 1.3]),
    // The pantograph up to its wire.
    tube('steelBlack', [-0.6, 3.4, 0], [0.5, 4.4, 0], 0.04),
    tube('steelBlack', [0.5, 4.4, 0], [-0.4, 5.45, 0], 0.04),
    box('steelBlack', [-0.4, 5.48, 0], [0.12, 0.06, 1.5]),
  ];
}
