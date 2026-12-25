import { archPanel, hipped, nave, windowRows } from './masonry';
import { box, moved, pipe, prism, sheet, sign, steps, tube, type P3, type Solid } from './solids';

/**
 * Piacenza's everyday landmarks beside the lap (owner, 2026-12-26): Astrua's and Bardini's palace on
 * the corner of the Corso, the porticoes of Viale Risorgimento, the Osteria della Balera under the
 * walls, Santa Brigida. Each in a frame facing the road (+z). Pure. See 01_docs/piacenza.md.
 */

type Ring = readonly (readonly [number, number])[];

/** A shop's pavement under a portico: its depth (m). */
export const PORTICO_DEPTH = 3.6;
/** The portico's height, to the slab over it (m). */
const PORTICO_HEIGHT = 4.3;

/** The part of an outline more than `z` m back (its shops' wall, under a portico). */
function behind(ring: Ring, z: number): [number, number][] {
  return ring.flatMap(([x, d], i): [number, number][] => {
    const [bx, bd] = ring[(i + 1) % ring.length]!;
    const kept: [number, number][] = d <= z ? [[x, d]] : [];
    if (d <= z === bd <= z) return kept;
    const f = (z - d) / (bd - d);
    return [...kept, [x + (bx - x) * f, z]];
  });
}

/** The point `f` of the way along an outline's edge `i`, and the way that wall faces. */
function onWall(ring: Ring, i: number, f: number): { readonly at: P3; readonly yaw: number } {
  const area = ring.reduce((sum, [x, z], k) => {
    const [bx, bz] = ring[(k + 1) % ring.length]!;
    return sum + (x * bz - bx * z) / 2;
  }, 0);
  const [x, z] = ring[i]!;
  const [bx, bz] = ring[(i + 1) % ring.length]!;
  const k = Math.sign(area);
  return {
    at: [x + (bx - x) * f, 0, z + (bz - z) * f],
    yaw: Math.atan2((bz - z) * k, (x - bx) * k),
  };
}

/**
 * The corner palace of Astrua and Bardini, seen from the Corso and from Corso Garibaldi: stone in
 * courses at street level, tall windows under their pediments with iron balconies on the first
 * floor, two more floors, a deep cornice.
 */
export function astruaPalace(ring: Ring): Solid[] {
  const [street, eaves] = [4.9, 17];
  const edges = ring.map(([x, z], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length]!;
    return Math.hypot(bx - x, bz - z);
  });
  const band = (finish: string, y: number, tall: number, out: number): Solid[] =>
    edges.map((length, i) => {
      const { at, yaw } = onWall(ring, i, 0.5);
      return box(finish, [at[0], y + tall / 2, at[2]], [length + out, tall, out], { yaw });
    });
  const upright = (finish: string, y: number, wide: number, tall: number, z: number): Solid =>
    box(finish, [0, y + tall / 2, z], [wide, tall, 0.08]);
  const bays = edges.flatMap((length, i) => {
    const count = Math.max(length > 1.8 ? 1 : 0, Math.floor(length / 2.7));
    return Array.from({ length: count }, (_, j) => onWall(ring, i, (j + 0.5) / count));
  });
  return [
    prism('travertine', ring, 0, street),
    prism('cream', ring, street, eaves, 'tiles'),
    ...[0.9, 1.7, 2.5, 3.3, 4.1].flatMap((y) => band('stoneWarm', y, 0.07, 0.03)),
    ...band('stone', street, 0.45, 0.6),
    ...band('stone', 9.9, 0.25, 0.35),
    ...band('stone', eaves - 0.5, 0.4, 0.5),
    ...band('stone', eaves, 0.5, 1.4),
    ...bays.flatMap(({ at, yaw }) =>
      moved(
        [
          // First floor: a French window, its pediment, its balcony.
          upright('stone', 5.5, 1.75, 3.2, 0.03),
          upright('shadow', 5.6, 1.2, 2.8, 0.08),
          upright('stone', 5.6, 0.07, 2.8, 0.12),
          sheet('stone', [
            [
              [-1.1, 8.7, 0.25],
              [1.1, 8.7, 0.25],
            ],
            [
              [-0.01, 9.3, 0.25],
              [0.01, 9.3, 0.25],
            ],
          ]),
          box('stone', [0, 8.68, 0.14], [2.2, 0.12, 0.28]),
          box('stone', [0, 5.42, 0.4], [2.1, 0.16, 0.8]),
          box('iron', [0, 6.4, 0.76], [2, 0.06, 0.05]),
          ...steps(8, -1, 1).map((x) => box('iron', [x, 5.95, 0.76], [0.035, 0.9, 0.035])),
          ...[-1, 1].map((k) => box('iron', [k, 6.4, 0.4], [0.05, 0.06, 0.72])),
          // The floors above.
          upright('stone', 10.6, 1.55, 2.4, 0.03),
          upright('shadow', 10.75, 1.1, 2.1, 0.08),
          box('stone', [0, 13.05, 0.12], [1.8, 0.14, 0.26]),
          upright('stone', 14, 1.45, 1.8, 0.03),
          upright('shadow', 14.12, 1.05, 1.55, 0.08),
        ],
        at,
        yaw,
      ),
    ),
  ];
}

/**
 * A block of flats over a portico, its front from (−`length`/2, 0) to (`length`/2, 0): slim pillars,
 * the shops' wall `PORTICO_DEPTH` back, floors of windows and balconies, a flat roof.
 */
export function porticoBlock(
  ring: Ring,
  length: number,
  o: {
    readonly wall: string;
    readonly trim: string;
    readonly floors: number;
    /** The new block's look: long loggias behind golden slats, plants hanging off them. */
    readonly slats?: string;
  },
): Solid[] {
  const { wall, trim, floors, slats } = o;
  const floor = 3.15;
  const inner = -PORTICO_DEPTH;
  const top = PORTICO_HEIGHT + floors * floor;
  const count = Math.round(length / 4.6);
  const bay = length / count;
  const middles = steps(count - 1, -length / 2 + bay / 2, length / 2 - bay / 2);
  const levels = steps(floors - 1, 0, floors - 1).map((k) => PORTICO_HEIGHT + k * floor);
  return [
    // In the shade under the block: the shops' wall, glazed from pillar to pillar.
    prism('porticoWall', behind(ring, inner), 0, PORTICO_HEIGHT),
    ...middles.flatMap((x): Solid[] => [
      box('shopBronze', [x, 1.75, inner + 0.02], [bay * 0.84, 3.1, 0.06]),
      box('shopDoor', [x, 1.75, inner + 0.03], [bay * 0.8, 2.9, 0.08]),
      box('shopBronze', [x, 1.75, inner + 0.05], [0.07, 2.9, 0.08]),
    ]),
    prism(wall, ring, PORTICO_HEIGHT, top, 'roofGrey'),
    // The portico's ceiling and its pillars.
    box(
      trim,
      [0, PORTICO_HEIGHT - 0.02, -PORTICO_DEPTH / 2 + 0.1],
      [length, 0.36, PORTICO_DEPTH + 0.2],
    ),
    box('pavingStone', [0, 0, -PORTICO_DEPTH / 2], [length, 0.16, PORTICO_DEPTH]),
    ...steps(count, -length / 2 + 0.3, length / 2 - 0.3).map((x) =>
      box(trim, [x, PORTICO_HEIGHT / 2, -0.35], [0.5, PORTICO_HEIGHT, 0.5]),
    ),
    ...levels.flatMap((y): Solid[] => [
      box(trim, [0, y + 0.02, 0.45], [length, 0.24, 1.1]),
      ...middles.flatMap((x, i): Solid[] => [
        box('shadow', [x, y + 1.35, 0.03], [bay * 0.62, 2.2, 0.08]),
        box('glassRail', [x, y + 0.65, 0.96], [bay * 0.94, 0.95, 0.05]),
        ...(slats
          ? [
              ...[0, 1, 2, 3].map((k) =>
                box(
                  slats,
                  [x + bay * ((i % 2 ? -0.42 : 0.18) + k * 0.075), y + floor / 2, 0.86],
                  [0.07, floor - 0.25, 0.16],
                ),
              ),
              box('leaves', [x + (i % 2 ? 0.7 : -0.9), y + 1.05, 0.9], [bay * 0.36, 0.42, 0.4]),
            ]
          : []),
      ]),
    ]),
    // The far side's windows; the roof's edge.
    ...windowRows(
      { frame: trim, glass: 'shadow' },
      behind(ring, inner),
      levels.map((y) => y + 0.9),
      3.4,
      [1.4, 1.5],
    ),
    box(trim, [0, top + 0.18, 0.2], [length + 1.2, 0.36, slats ? 3.4 : 2]),
  ];
}

/** A parked car, `length` m long along x. */
function parked(paint: string, length = 4.3, cabin = 0.5): Solid[] {
  return [
    box(paint, [0, 0.62, 0], [length, 0.55, 1.75]),
    box('shopDoor', [-length * 0.04, 1.08, 0], [length * cabin, 0.46, 1.5]),
    box(paint, [-length * 0.05, 1.33, 0], [length * cabin * 0.82, 0.07, 1.42]),
    ...[-1, 1].flatMap((k) =>
      [-1, 1].map((s) =>
        tube(
          'shopDark',
          [k * length * 0.31, 0.33, s * 0.7],
          [k * length * 0.31, 0.33, s * 0.92],
          0.33,
          0.33,
          12,
        ),
      ),
    ),
  ];
}

/** A wooden table with its two benches, `parasol` closed beside it. */
const benchTable = (parasol: boolean): Solid[] => [
  box('shopWood', [0, 0.74, 0], [1.9, 0.07, 0.8]),
  ...[-0.7, 0.7].map((x) => box('shopWood', [x, 0.37, 0], [0.09, 0.74, 0.6])),
  ...[-0.75, 0.75].map((z) => box('shopWood', [0, 0.44, z], [1.9, 0.06, 0.3])),
  ...(parasol
    ? [
        tube('shopWood', [1.4, 0, 0], [1.4, 2.7, 0], 0.035),
        tube('awningCream', [1.4, 1.35, 0], [1.4, 2.65, 0], 0.2, 0.05, 7),
      ]
    : []),
];

/** A string of lights sagging between two poles, at [x, z]. */
function lights(a: readonly [number, number], b: readonly [number, number]): Solid[] {
  const at = steps(9).map((f): P3 => [
    a[0] + (b[0] - a[0]) * f,
    3.5 - Math.sin(f * Math.PI) * 0.6,
    a[1] + (b[1] - a[1]) * f,
  ]);
  return [
    ...pipe('shopDark', at, 0.012, 3),
    ...at.slice(1, -1).map(([x, y, z]) => tube('bulb', [x, y - 0.17, z], [x, y, z], 0.07, 0.04, 6)),
  ];
}

/** The glasshouse's width (m): the yard begins beyond it. */
const GLASSHOUSE = 4.8;

/** A thing in the osteria's yard, at [x, z] in the house's frame: each stands on its own ground. */
interface InYard {
  readonly at: readonly [number, number];
  readonly solids: readonly Solid[];
}

/**
 * West of the Osteria della Balera (`width` m wide): the gravel yard with its old green American
 * car and the guests' ones, the terrace and the garden's tables under strings of lights, the white
 * gazebo, the wooden kiosk.
 */
export function osteriaYard(width: number): InYard[] {
  const west = -width / 2 - GLASSHOUSE;
  const put = (x: number, z: number, solids: readonly Solid[]): InYard => ({
    at: [west + x, z],
    solids,
  });
  // From the glasshouse's west side: the tables, the poles with their strings of lights.
  const tables: readonly (readonly [number, number])[] = [
    ...[-2.6, -6.6, -10.6].flatMap((x) => [-10.2, -14.4].map((z) => [x, z] as const)),
    [-18.6, -10],
    [-19.4, -14.6],
    [-22.8, -12],
  ];
  const poles: readonly (readonly [number, number])[] = [
    [-0.6, -8],
    [-13.8, -8],
    [-13.8, -17.6],
    [-0.6, -17.6],
  ];
  const [cols, rows] = [5, 6];
  const [wide, deep] = [17 / cols, 20.4 / rows];
  return [
    ...Array.from({ length: cols * rows }, (_, k) => {
      const [c, r] = [k % cols, Math.floor(k / cols)];
      const terrace = c > 0 && r > 1;
      return put(-0.1 - wide * (c + 0.5), -0.8 - deep * (r + 0.5), [
        box(terrace ? 'pavingStone' : 'gravel', [0, -0.3, 0], [wide, 0.76, deep]),
      ]);
    }),
    ...tables.map(([x, z], i) => put(x, z, moved(benchTable(i % 2 === 0), [0, 0.08, 0]))),
    ...poles.map(([x, z]) => put(x, z, [tube('shopWood', [0, -0.3, 0], [0, 3.6, 0], 0.06)])),
    // The strings of lights from pole to pole, all at the terrace's middle's height.
    put(
      -7.2,
      -12.8,
      moved(
        [0, 1, 2, 3].flatMap((k) => lights(poles[k]!, poles[(k + 1) % 4]!)),
        [7.2, 0, 12.8],
      ),
    ),
    put(
      -7.2,
      -12.8,
      moved(
        [0, 1].flatMap((k) => lights(poles[k]!, poles[k + 2]!)),
        [7.2, 0, 12.8],
      ),
    ),
    put(-3.4, -20.5, [
      ...[-1, 1].flatMap((k) =>
        [-1, 1].map((d) => tube('white', [k * 1.9, 0, d * 1.9], [k * 1.9, 2.4, d * 1.9], 0.05)),
      ),
      ...hipped('white', 3.2, 3.2, 2.4, 1.1),
    ]),
    put(-9.4, -20.5, [
      box('shopWood', [0, 1.1, 0], [3.2, 2.6, 2.2]),
      box('shopDark', [0, 1.55, 1.13], [2.2, 0.9, 0.06]),
      ...hipped('tiles', 3.4, 2.4, 2.4, 0.8),
    ]),
    put(-13.4, -4.6, moved(parked('carGreen', 5.4, 0.42), [0, 0.08, 0], 0.5)),
    put(-7.6, -4.4, moved(parked('carGrey'), [0, 0.08, 0], Math.PI / 2)),
    put(-4.4, -4.4, moved(parked('carRed'), [0, 0.08, 0], Math.PI / 2)),
  ];
}

/**
 * The Osteria della Balera (Via Legione Zanardi Landi): a long yellow house with its short side on
 * the road (at z = 0, `width` × `depth`), its glasshouse on the west (−x), its board by the road.
 */
export function osteria(width: number, depth: number): Solid[] {
  const half = width / 2;
  const [eave, ridge] = [5.6, 7.3];
  const house = { width, depth, eave, ridge };
  const window = (at: P3, wide: number, tall: number): Solid[] => [
    box('stone', at, [0.1, tall + 0.24, wide + 0.24]),
    box('shopDark', at, [0.14, tall, wide]),
    ...[-1, 1].map((k) =>
      box('shutter', [at[0], at[1], at[2] + k * wide * 0.78], [0.16, tall, wide * 0.5]),
    ),
  ];
  // The glasshouse: from the house's west wall, `out` m wide, white over dark frames.
  const [out, from, to] = [GLASSHOUSE, -depth * 0.2, -depth * 0.8];
  const west = -half - out;
  const middle = (from + to) / 2;
  return [
    ...nave('ochre', 'tiles', house),
    // Its short front: the door under its sign, two windows over it.
    box('shopWood', [0, 1.2, 0.03], [1.3, 2.4, 0.1]),
    ...[-1, 1].flatMap((k) =>
      moved(window([0, 0, 0], 0.95, 1.3), [k * half * 0.6, 1.75, 0.02], -Math.PI / 2),
    ),
    ...[-1, 1].flatMap((k) =>
      moved(window([0, 0, 0], 0.85, 1.1), [k * half * 0.5, 4.5, 0.02], -Math.PI / 2),
    ),
    box('shopWood', [0, 3.12, 0.05], [width * 0.86, 0.74, 0.1]),
    sign('Osteria della Balera', [0, 3.12, 0.11], [width * 0.82, 0.62], ['#f3dfa6', '#5a2f1c'], {
      serif: true,
    }),
    ...[-1, 1].flatMap((k) =>
      steps(4, -depth * 0.12, -depth * 0.88).flatMap((z) => [
        ...(k > 0 ? window([k * (half + 0.02), 1.75, z], 0.95, 1.3) : []),
        ...window([k * (half + 0.02), 4.45, z], 0.85, 1.1),
      ]),
    ),
    // The glasshouse.
    box('glassRail', [west, 1.4, middle], [0.05, 2.6, from - to]),
    ...[from, to].map((z) => box('glassRail', [west + out / 2, 1.4, z], [out, 2.6, 0.05])),
    ...steps(7, to, from).map((z) => box('shopDark', [west, 1.35, z], [0.1, 2.7, 0.1])),
    ...[west, west + out / 2, -half].flatMap((x) =>
      [from, to].map((z) => box('shopDark', [x, 1.35, z], [0.1, 2.7, 0.1])),
    ),
    box('shopDark', [west, 2.72, middle], [0.14, 0.12, from - to]),
    sheet('white', [
      [
        [-half, 3.5, from + 0.3],
        [-half, 3.5, to - 0.3],
      ],
      [
        [west - 0.3, 2.78, from + 0.3],
        [west - 0.3, 2.78, to - 0.3],
      ],
    ]),
    // Tables laid inside it.
    ...steps(3, to + 1.6, from - 1.6).flatMap((z): Solid[] => [
      box('white', [west + 1.6, 0.75, z], [1.3, 0.06, 0.9]),
      box('shopWood', [west + 1.6, 0.36, z], [0.2, 0.72, 0.2]),
    ]),
    // Its board by the road, towards the cars coming.
    ...[-1, 1].map((k) =>
      tube(
        'shopWood',
        [half + 1.7 + k * 0.75, 0, -1.4 - k * 1.05],
        [half + 1.7 + k * 0.75, 3.1, -1.4 - k * 1.05],
        0.07,
      ),
    ),
    ...moved(
      [
        box('shopWood', [0, 2.45, 0], [3, 1.1, 0.08]),
        sign('Osteria della Balera', [0, 2.45, 0.06], [2.8, 0.95], ['#f3dfa6', '#5a2f1c'], {
          serif: true,
        }),
      ],
      [half + 1.7, 0, -1.4],
      0.95,
    ),
  ];
}

/**
 * Santa Brigida (12th century, on Piazza Borgo): a gabled brick front `width` m wide with its rose
 * window, the white stone porch, three pinnacles, lower aisles, the bell tower with its clock behind.
 */
export function santaBrigida(width: number, depth: number): Solid[] {
  const middle = width * 0.5;
  const [eave, ridge, aisle] = [12, 16.4, 8.2];
  const side = (width - middle) / 2;
  const pinnacle = (x: number, y: number): Solid[] => [
    box('brick', [x, y + 0.7, -0.5], [1, 1.4, 1]),
    tube('stone', [x, y + 1.4, -0.5], [x, y + 3.3, -0.5], 0.62, 0.05, 6),
  ];
  return [
    ...nave('brick', 'tiles', { width: middle, depth, eave, ridge }),
    ...[-1, 1].flatMap((k): Solid[] => [
      box(
        'brick',
        [k * (middle / 2 + side / 2), aisle / 2, -depth / 2 - 0.3],
        [side, aisle, depth - 0.6],
      ),
      sheet('tiles', [
        [
          [k * (middle / 2), aisle + 2.4, -0.2],
          [k * (middle / 2), aisle + 2.4, -depth],
        ],
        [
          [k * (width / 2 + 0.4), aisle - 0.1, -0.2],
          [k * (width / 2 + 0.4), aisle - 0.1, -depth],
        ],
      ]),
      sheet('brick', [
        [
          [k * (middle / 2), aisle, -0.31],
          [k * (width / 2), aisle, -0.31],
        ],
        [
          [k * (middle / 2), aisle + 2.3, -0.31],
          [k * (width / 2), aisle + 0.01, -0.31],
        ],
      ]),
      box('brick', [k * middle * 0.5, eave / 2, 0.15], [0.9, eave, 0.7]),
      archPanel('stone', [k * (middle / 2 + side / 2), 3.4, -0.24], 1.5, 2.2),
      archPanel('shadow', [k * (middle / 2 + side / 2), 3.6, -0.2], 1, 2.1),
      ...pinnacle(k * middle * 0.46, eave + 0.3),
    ]),
    ...pinnacle(0, ridge - 0.2),
    // The rose window.
    tube('stone', [0, 10.4, 0.02], [0, 10.4, 0.2], 1.75, 1.75, 24),
    tube('shadow', [0, 10.4, 0.2], [0, 10.4, 0.25], 1.35, 1.35, 24),
    ...steps(3, 0, (3 / 4) * Math.PI).map((a) =>
      tube(
        'stone',
        [Math.cos(a) * 1.35, 10.4 + Math.sin(a) * 1.35, 0.28],
        [-Math.cos(a) * 1.35, 10.4 - Math.sin(a) * 1.35, 0.28],
        0.07,
      ),
    ),
    // The white gabled porch round the door.
    ...[-1, 1].map((k) => box('marbleWhite', [k * 1.9, 2.6, 0.45], [0.7, 5.2, 0.9])),
    archPanel('marbleWhite', [0, 0, 0.1], 3.4, 3.4),
    archPanel('shopWood', [0, 0, 0.16], 2.3, 3),
    sheet('marbleWhite', [
      [
        [-2.7, 5.1, 0.92],
        [2.7, 5.1, 0.92],
      ],
      [
        [-0.01, 7.4, 0.92],
        [0.01, 7.4, 0.92],
      ],
    ]),
    ...[-1, 1].map((k) =>
      sheet('marbleWhite', [
        [
          [0, 7.45, 0],
          [0, 7.45, 1],
        ],
        [
          [k * 2.85, 5.1, 0],
          [k * 2.85, 5.1, 1],
        ],
      ]),
    ),
    // The bell tower, its clock over the road, a pointed roof.
    ...moved(
      [
        box('brick', [0, 13, 0], [4.6, 26, 4.6]),
        ...[0, 1, 2, 3].flatMap((k) =>
          moved(
            [
              archPanel('stone', [0, 21.2, 2.34], 2, 2.3),
              archPanel('shadow', [0, 21.4, 2.38], 1.5, 2.1),
              tube('white', [0, 18.6, 2.3], [0, 18.6, 2.4], 1, 1, 20),
              box('shadow', [0, 18.95, 2.43], [0.1, 0.7, 0.03]),
              box('shadow', [0.24, 18.6, 2.43], [0.5, 0.1, 0.03]),
            ],
            [0, 0, 0],
            (k * Math.PI) / 2,
          ),
        ),
        box('stone', [0, 26, 0], [5.2, 0.4, 5.2]),
        tube('tiles', [0, 26.2, 0], [0, 31, 0], 3.5, 0.1, 4),
      ],
      [-width * 0.3, 0, -depth * 0.72],
    ),
  ];
}
