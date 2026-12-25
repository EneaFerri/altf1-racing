import { locateOnTrack, vec2, type Track, type Vec2 } from '@altf1/shared';
import { clearance } from '../placement';
import { PIACENZA_MOATS, PIACENZA_PLACES, PIACENZA_SHOPS } from '../../themes/piacenzaLayout';
import type { ShopFront } from '../shops';
import {
  across,
  area,
  beside,
  COMMON,
  facing,
  flags,
  frameOf,
  inFrame,
  PropSet,
  screen,
  startGantry,
  type Place,
} from './kit';
import {
  arcade,
  archPanel,
  campanile,
  drum,
  hipped,
  nave,
  swallowtails,
  windowRows,
} from './masonry';
import {
  astruaPalace,
  osteria,
  osteriaYard,
  PORTICO_DEPTH,
  porticoBlock,
  santaBrigida,
} from './piacenzaTown';
import { SHOP_FINISHES, shopFront } from './shops';
import {
  box,
  moved,
  pipe,
  prism,
  sheet,
  steps,
  tube,
  type CircuitProps,
  type P3,
  type Solid,
} from './solids';

const TOWER = { wall: 'brick', stone: 'stone', dark: 'shadow', roof: 'tiles' };

/**
 * The Palazzo Gotico (1281): five pointed arches of pale marble open on the square, three on the
 * sides; over them the brick floor with its six arched windows, the swallowtail battlements,
 * turrets on the corners.
 */
function gotico(length: number, depth: number): Solid[] {
  const [loggia, top] = [9.2, 18.6];
  const front = depth / 2;
  const side = (k: number): Solid[] =>
    moved(
      [
        ...arcade('marble', depth, 3, {
          spring: 3.4,
          top: loggia,
          pier: 1.5,
          depth: 1.2,
          pointed: true,
        }),
        archPanel('terracotta', [0, 11, 0.06], 5, 2.4),
        archPanel('shadow', [0, 11.2, 0.1], 4.2, 2.3),
      ],
      [(k * length) / 2, 0, 0],
      (k * Math.PI) / 2,
    );
  const bay = length / 6;
  const windows = steps(5, -2.5 * bay, 2.5 * bay).flatMap((x): Solid[] => [
    archPanel('terracotta', [x, 10.8, front + 0.06], bay * 0.74, 2.6),
    archPanel('shadow', [x, 11, front + 0.1], bay * 0.6, 2.5),
    ...[-1, 0, 1].map((k) =>
      tube(
        'marble',
        [x + k * bay * 0.15, 11, front + 0.16],
        [x + k * bay * 0.15, 13.6, front + 0.16],
        0.11,
      ),
    ),
    box('marble', [x, 13.7, front + 0.16], [bay * 0.6, 0.22, 0.2]),
  ]);
  const arches = arcade('marble', length, 5, {
    spring: 3.4,
    top: loggia,
    pier: 1.7,
    depth: 1.4,
    pointed: true,
  });
  return [
    ...moved(arches, [0, 0, front]),
    ...moved(arches, [0, 0, -front], Math.PI),
    ...side(1),
    ...side(-1),
    // The loggia's own row of piers, its vaults, the hall over it.
    ...steps(3, -length * 0.3, length * 0.3).map((x) =>
      box('brick', [x, loggia / 2, 0], [1.2, loggia, 1.2]),
    ),
    box('brick', [0, (loggia + top) / 2, 0], [length, top - loggia, depth]),
    box('stone', [0, loggia, 0], [length + 0.4, 0.45, depth + 0.4]),
    ...windows,
    box('terracotta', [0, top - 0.5, 0], [length + 0.5, 1, depth + 0.5]),
    ...[0, Math.PI].flatMap((turn) =>
      moved(swallowtails('brick', length, top, front + 0.2), [0, 0, 0], turn),
    ),
    ...[-1, 1].flatMap((k) =>
      moved(swallowtails('brick', depth, top, length / 2 + 0.2), [0, 0, 0], (k * Math.PI) / 2),
    ),
    ...hipped('tiles', length - 3, depth - 3, top + 0.2, 2.4),
    ...[-1, 1].flatMap((k) =>
      moved(
        [
          box('brick', [0, top + 2.4, 0], [2.6, 4.8, 2.6]),
          ...[0, 1, 2, 3]
            .map((q) =>
              moved(
                [archPanel('shadow', [0, top + 2.6, 1.34], 1.2, 0.9)],
                [0, 0, 0],
                (q * Math.PI) / 2,
              ),
            )
            .flat(),
          tube('tiles', [0, top + 4.8, 0], [0, top + 7.6, 0], 1.9, 0.1, 4),
        ],
        [k * (length / 2 - 1.6), 0, front - 1.6],
      ),
    ),
  ];
}

/** The Palazzo del Governatore (1787): pale stucco, its clock and sundial, statues on the balustrade. */
function governatore(
  length: number,
  front: number,
  ring: readonly (readonly [number, number])[],
): Solid[] {
  const top = 16;
  return [
    prism('stucco', ring, 0, top, 'tiles'),
    ...windowRows(WINDOWS, ring, [6.4, 11.6], 4.3, [1.4, 2.4]),
    box('stone', [0, 5.2, front + 0.1], [length, 0.5, 0.6]),
    box('stone', [0, top, front - 0.1], [length + 0.6, 0.7, 1.4]),
    // The balustrade and its statues.
    box('stucco', [0, top + 1.5, front], [length, 0.25, 0.5]),
    ...steps(Math.round(length / 1.1), -length / 2, length / 2).map((x) =>
      tube('stone', [x, top + 0.3, front], [x, top + 1.4, front], 0.13, 0.13, 6),
    ),
    ...steps(7, -length * 0.46, length * 0.46)
      .filter((x) => Math.abs(x) > 5)
      .flatMap((x): Solid[] => [
        box('stone', [x, top + 1.9, front], [0.8, 0.8, 0.8]),
        tube('stone', [x, top + 2.3, front], [x, top + 3.7, front], 0.42, 0.26, 7),
        tube('stone', [x, top + 3.7, front], [x, top + 4.15, front], 0.2, 0.2, 7),
      ]),
    // The attic in the middle: the clock, the sundial under it, the bells in their iron cage.
    box('stucco', [0, top + 2.9, front - 0.8], [9, 5.8, 2]),
    box('stone', [0, top + 5.9, front - 0.8], [9.8, 0.45, 2.6]),
    tube('stone', [0, top + 3.4, front + 0.18], [0, top + 3.4, front + 0.32], 1.75, 1.75, 28),
    tube('white', [0, top + 3.4, front + 0.32], [0, top + 3.4, front + 0.38], 1.5, 1.5, 28),
    box('shadow', [0.32, top + 3.72, front + 0.42], [0.14, 1.05, 0.05], { roll: -0.8 }),
    box('shadow', [-0.2, top + 3.9, front + 0.42], [0.1, 1.3, 0.05], { roll: 0.35 }),
    ...[-1, 1].flatMap((k) =>
      [-1, 1].map((d) =>
        tube(
          'iron',
          [k * 1.1, top + 6.1, front - 0.8 + d],
          [k * 0.8, top + 9, front - 0.8 + d * 0.7],
          0.09,
        ),
      ),
    ),
    tube('iron', [0, top + 9, front - 0.8], [0, top + 10.4, front - 0.8], 1.3, 0.05, 8),
    tube('bronze', [0, top + 7, front - 0.8], [0, top + 8.3, front - 0.8], 0.75, 0.35, 12),
    ...[-4, -2, 0, 2, 4].map((k) =>
      archPanel('shadow', [(k * length) / 11, 0, front + 0.05], 2.6, 2.3),
    ),
  ];
}

/** Mochi's horses (1612–1628): a bronze rider on a trotting horse, his cloak flying, on marble. */
const HORSE: readonly Solid[] = [
  box('stone', [0, 0.35, 0], [4.2, 0.7, 6.2]),
  box('marble', [0, 2.4, 0], [2.7, 3.6, 4.5]),
  box('stone', [0, 4.35, 0], [3.2, 0.35, 5]),
  ...[-1, 1].map((k) => box('bronze', [k * 1.38, 2.5, 0], [0.08, 1.9, 3.1])),
  ...moved(
    [
      // Its body, neck and head, bent down to its chest.
      tube('bronze', [0, 2.15, -1.25], [0, 2.2, 1.05], 0.62, 0.66, 12),
      tube('bronze', [0, 2.3, 0.85], [0, 3.3, 1.75], 0.52, 0.32, 10),
      tube('bronze', [0, 3.35, 1.65], [0, 2.85, 2.35], 0.3, 0.17, 8),
      sheet('bronze', [
        [
          [0, 2.6, 0.7],
          [0, 3.55, 1.5],
        ],
        [
          [0.12, 2.2, 0.35],
          [0.12, 3.1, 1.05],
        ],
      ]),
      // Three legs down, one raised.
      ...pipe(
        'bronze',
        [
          [-0.32, 1.9, 0.85],
          [-0.32, 1, 0.95],
          [-0.32, 0, 0.8],
        ],
        0.15,
      ),
      ...pipe(
        'bronze',
        [
          [0.32, 1.9, 0.95],
          [0.34, 1.35, 1.65],
          [0.34, 0.75, 1.4],
        ],
        0.15,
      ),
      ...pipe(
        'bronze',
        [
          [-0.34, 1.9, -1.05],
          [-0.34, 1, -1.35],
          [-0.34, 0, -1.1],
        ],
        0.17,
      ),
      ...pipe(
        'bronze',
        [
          [0.34, 1.9, -1.05],
          [0.34, 1, -0.95],
          [0.34, 0, -1.35],
        ],
        0.17,
      ),
      ...pipe(
        'bronze',
        [
          [0, 2.4, -1.75],
          [0, 2.2, -2.3],
          [0, 0.9, -2.5],
        ],
        0.2,
      ),
      // The rider and his cloak in the wind.
      tube('bronze', [0, 2.7, -0.1], [0, 3.95, -0.1], 0.36, 0.42, 9),
      tube('bronze', [0, 4.05, -0.05], [0, 4.6, -0.05], 0.2, 0.22, 9),
      ...[-1, 1].flatMap((k) =>
        pipe(
          'bronze',
          [
            [k * 0.35, 2.8, -0.05],
            [k * 0.7, 2.2, 0.3],
            [k * 0.68, 1.4, 0.05],
          ],
          0.17,
        ),
      ),
      ...pipe(
        'bronze',
        [
          [0.4, 3.8, -0.1],
          [0.75, 3.3, 0.3],
          [0.5, 3.1, 0.85],
        ],
        0.13,
      ),
      tube('bronze', [0.2, 2.9, 0.75], [0.8, 3.35, 1.15], 0.07),
      sheet(
        'bronze',
        steps(4).map((f) =>
          steps(4, -1, 1).map((u): P3 => [
            u * (0.35 + f * 0.55),
            3.9 - f * 0.7 + Math.sin(u * 3 + f * 4) * 0.12,
            -0.35 - f * 1.7,
          ]),
        ),
      ),
    ],
    [0, 4.5, 0],
  ),
];

/** San Francesco (1278): a brick front with buttresses and pinnacles, the rose window, the steep nave. */
function sanFrancesco(length: number, depth: number): Solid[] {
  const [eave, ridge] = [14, 22];
  const half = depth / 2;
  return [
    ...nave('brick', 'tiles', { width: depth, depth: length, eave, ridge }),
    ...[-1, -0.38, 0.38, 1].flatMap((k): Solid[] => {
      const h = Math.abs(k) > 0.5 ? eave + 2.6 : ridge - 1;
      return [
        box('brick', [k * half, h / 2, 0.4], [1.5, h, 1.9]),
        tube('stone', [k * half, h, 0.4], [k * half, h + 3.6, 0.4], 0.85, 0.06, 8),
      ];
    }),
    tube('marble', [0, 13.8, 0.05], [0, 13.8, 0.25], 2.7, 2.7, 24),
    tube('shadow', [0, 13.8, 0.25], [0, 13.8, 0.32], 2.2, 2.2, 24),
    ...steps(5, 0, (5 / 6) * Math.PI).map((a) =>
      tube(
        'marble',
        [Math.cos(a) * 2.2, 13.8 + Math.sin(a) * 2.2, 0.36],
        [-Math.cos(a) * 2.2, 13.8 - Math.sin(a) * 2.2, 0.36],
        0.1,
      ),
    ),
    archPanel('marble', [0, 0, 0.12], 4.6, 4.2, true),
    archPanel('shadow', [0, 0, 0.2], 3.2, 3.8, true),
    tube('tiles', [0, ridge - 1, -length * 0.62], [0, ridge + 14, -length * 0.62], 2.2, 0.1, 8),
  ];
}

/** The cathedral (1122–1233): its long nave, the octagonal dome, the 71 m bell tower. */
function duomo(length: number, depth: number): Solid[] {
  return [
    ...moved(
      nave('stoneWarm', 'tiles', { width: depth * 0.55, depth: length, eave: 21, ridge: 30 }),
      [0, 0, length / 2],
    ),
    ...moved(
      nave('stoneWarm', 'tiles', { width: depth * 0.38, depth: depth, eave: 21, ridge: 29 }),
      [depth / 2, 0, -length * 0.12],
      Math.PI / 2,
    ),
    ...moved(drum('brick', 'tiles', { radius: 8, bottom: 20, top: 34, peak: 41 }), [
      0,
      0,
      -length * 0.12,
    ]),
    ...moved(campanile(TOWER, 9.5, 56, 15), [-depth * 0.33, 0, length * 0.36]),
  ];
}

/** Sant'Antonino: the lap's first saint, its octagonal brick tower on the crossing. */
function santAntonino(length: number, depth: number): Solid[] {
  return [
    ...moved(nave('brick', 'tiles', { width: depth * 0.5, depth: length, eave: 14, ridge: 20 }), [
      0,
      0,
      length / 2,
    ]),
    ...drum('brick', 'tiles', { radius: 5.6, bottom: 12, top: 38, peak: 42 }),
    ...[22, 30].map((y) => tube('stone', [0, y, 0], [0, y + 0.4, 0], 5.9, 5.9, 8)),
  ];
}

/** Santa Maria di Campagna (Tramello, 1528): a Greek cross of brick, the great octagonal drum. */
function campagna(length: number, depth: number): Solid[] {
  const arm = Math.min(length, depth);
  const block = { width: arm * 0.46, eave: 14, ridge: 18.5 };
  return [
    ...moved(nave('brick', 'tiles', { ...block, depth: arm }), [0, 0, arm / 2]),
    ...moved(nave('brick', 'tiles', { ...block, depth: length }), [length / 2, 0, 0], Math.PI / 2),
    box('brick', [0, 4.8, 0], [arm * 0.84, 9.6, arm * 0.84]),
    ...hipped('tiles', arm * 0.84, arm * 0.84, 9.7, 2.6),
    ...drum('brick', 'tiles', { radius: arm * 0.22, bottom: 13, top: 25, peak: 30.5 }),
    tube('stone', [0, 24.6, 0], [0, 25.2, 0], arm * 0.235, arm * 0.235, 8),
    ...drum('stucco', 'tiles', { radius: 1.6, bottom: 30, top: 33, peak: 34.6 }),
    ...steps(7, 0, (7 / 8) * 2 * Math.PI).flatMap((a) =>
      moved(
        [archPanel('shadow', [0, 17, arm * 0.22 * Math.cos(Math.PI / 8) + 0.06], 1.5, 3.2)],
        [0, 0, 0],
        a + Math.PI / 8,
      ),
    ),
    archPanel('stone', [0, 0, arm / 2 + 0.08], 3.6, 4.4),
    archPanel('shadow', [0, 0, arm / 2 + 0.14], 2.6, 4.1),
    ...[-1, 1].map((k) => archPanel('shadow', [k * arm * 0.13, 8, arm / 2 + 0.1], 1.3, 2.4)),
  ];
}

const WINDOWS = { frame: 'stone', glass: 'shadow' };

/**
 * A palace on its own outline: plain walls, a row of windows at each of `sills`, a string course,
 * a low tiled roof (Palazzo Farnese's bare brick, the Liceo Gioia, the hospital).
 */
function palace(
  finish: string,
  ring: readonly (readonly [number, number])[],
  height: number,
  sills: readonly number[],
  bay: number,
  window: readonly [wide: number, tall: number],
): Solid[] {
  return [
    ...windowRows(WINDOWS, ring, sills, bay, window),
    prism(finish, ring, 0, height, 'tiles'),
    prism('stone', grown(ring, 0.35), height * 0.32, height * 0.32 + 0.4),
    prism('stone', grown(ring, 0.7), height, height + 0.7, 'tiles'),
    ...lowRoof(ring, height + 0.7),
  ];
}

/** An outline grown by about `by` m from its middle. */
function grown(ring: readonly (readonly [number, number])[], by: number): [number, number][] {
  const n = ring.length;
  const [cx, cz] = [
    ring.reduce((sum, p) => sum + p[0], 0) / n,
    ring.reduce((sum, p) => sum + p[1], 0) / n,
  ];
  return ring.map(([x, z]) => {
    const r = Math.hypot(x - cx, z - cz) || 1;
    return [x + ((x - cx) / r) * by, z + ((z - cz) / r) * by];
  });
}

/** A low tiled pyramid over an outline, cut off flat: a big roof seen from the street. */
function lowRoof(ring: readonly (readonly [number, number])[], y: number): Solid[] {
  const inner = grown(ring, -5);
  const edge = (r: readonly (readonly [number, number])[], h: number): P3[] =>
    [...r, r[0]!].map(([x, z]) => [x, h, z]);
  return [
    sheet('tiles', [edge(ring, y), edge(inner, y + 2.4)]),
    prism('tiles', inner, y + 2.4, y + 2.4),
  ];
}

/** Porta Borghetto (Tramello): a brick gate, its great arch between two smaller ones. */
function gate(length: number, depth: number): Solid[] {
  const front = depth / 2;
  return [
    box('brick', [0, 5, 0], [length, 10, depth]),
    ...hipped('tiles', length, depth, 10, 2.6),
    box('stone', [0, 9.7, 0], [length + 0.5, 0.5, depth + 0.5]),
    box('stone', [0, 6.6, front + 0.05], [length, 0.35, 0.3]),
    ...[0, -1, 1].flatMap((k): Solid[] => {
      const wide = k === 0 ? 4 : 1.9;
      const x = k * length * 0.32;
      return [
        archPanel('stone', [x, 0, front + 0.06], wide + 0.9, k === 0 ? 3.4 : 2.4),
        archPanel('shadow', [x, 0, front + 0.12], wide, k === 0 ? 3.3 : 2.3),
      ];
    }),
  ];
}

/** The round of `ring` (Torrione Borghetto's horseshoe), battered brick under a tiled roof. */
const roundTower = (ring: readonly (readonly [number, number])[]): Solid[] => [
  prism('brick', ring, 0, 6.5, 'tiles'),
  prism('stone', grown(ring, 0.25), 5.2, 5.5),
];

/** The Dolmen to the fallen of all wars: three rough slabs, one lying on two. */
const DOLMEN: readonly Solid[] = [
  box('granite', [0, 0.2, 0], [9, 0.4, 7]),
  box('granite', [-2.6, 2.2, 0], [1, 4, 3.4], { roll: 0.05 }),
  box('granite', [2.6, 2.2, 0], [1, 4, 3.4], { roll: -0.05 }),
  box('granite', [0, 4.7, 0], [7.6, 1, 4.2], { pitch: 0.04 }),
  tube('bronze', [0, 0.4, 0], [0, 1.1, 0], 0.7, 0.5, 12),
];

/** The patron saint on his column (turn 1's roundabout). */
const SAINT: readonly Solid[] = [
  tube('stone', [0, 0, 0], [0, 0.5, 0], 4, 4, 24),
  tube('granite', [0, 0.5, 0], [0, 2.2, 0], 1.5, 1.2, 12),
  tube('granite', [0, 2.2, 0], [0, 7.4, 0], 0.65, 0.55, 14),
  box('stone', [0, 7.6, 0], [1.7, 0.4, 1.7]),
  tube('bronze', [0, 7.8, 0], [0, 10, 0], 0.62, 0.36, 9),
  tube('bronze', [0, 10, 0], [0, 10.6, 0], 0.27, 0.24, 9),
  tube('bronze', [0.5, 9.6, 0.1], [0.95, 11.4, 0.2], 0.05),
];

/** The monument to the Pontoneers (1928): a tall stone prow with its bronze figures, over steps. */
const PONTONEERS: readonly Solid[] = [
  ...[0, 1, 2].map((k) => box('stone', [0, 0.25 + k * 0.5, 0], [15 - k * 2.4, 0.5, 11 - k * 2.4])),
  box('stone', [0, 6, -0.8], [4.6, 9, 3.4]),
  box('stone', [0, 13, -0.8], [3.4, 5, 2.6]),
  tube('stone', [0, 15.5, -0.8], [0, 18, -0.8], 1.7, 0.4, 4),
  ...[-1.6, 0, 1.6].flatMap((x): Solid[] => [
    tube('bronze', [x, 1.5, 1.9], [x * 0.9, 4.2, 1.6], 0.5, 0.55, 8),
    tube('bronze', [x * 0.9, 4.3, 1.6], [x * 0.9, 4.95, 1.6], 0.27, 0.27, 8),
    tube('bronze', [x + 0.5, 3.7, 1.8], [x * 0.5 + 1.2, 5.6, 2.2], 0.12),
  ]),
];

/** Metres between the points of a stretch of walls, its terrace's width, its parapet's height. */
const WALL_STEP = 6;
const TERRACE = 2.4;
const PARAPET = 0.95;
/** The walls stand at least this far behind the circuit's barrier (m). */
const BEHIND_BARRIER = 0.75;

/**
 * The Farnese walls (1525–1547) along `line`: their terrace level with the road, the brick parapet,
 * the stone cordon and the scarp down to `bottom`, the way the line leaves on the track's far side.
 */
function ramparts(track: Track, line: readonly Vec2[], bottom: number): Solid[] {
  const points = line.slice(1).flatMap((b, i) => {
    const a = line[i]!;
    const count = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / WALL_STEP));
    return steps(count)
      .slice(i === 0 ? 0 : 1)
      .map((f) => vec2(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f));
  });
  const road = points.map((p) => locateOnTrack(track, p));
  const normals = points.map((_, i) => {
    const [a, b] = [points[Math.max(0, i - 1)]!, points[Math.min(points.length - 1, i + 1)]!];
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return vec2((b.z - a.z) / length, -(b.x - a.x) / length);
  });
  // One side all along: the far one from the road, by most of its points beside it.
  const far = points.reduce((sum, _, i) => {
    const { lateral, index } = road[i]!;
    if (Math.abs(lateral) > 25) return sum;
    const n = track.samples[index]!.normal;
    return sum + Math.sign(lateral) * (n.x * normals[i]!.x + n.z * normals[i]!.z);
  }, 0);
  const side = Math.sign(far) || 1;
  /** Each point's profile: metres out from the line (kept off the barrier), and its height. */
  const at = (i: number, out: number, y: number): P3 => {
    const [p, n] = [points[i]!, normals[i]!];
    const q = vec2(p.x + n.x * side * out, p.z + n.z * side * out);
    const short = BEHIND_BARRIER - clearance(track, q);
    if (short <= 0) return [q.x, y, q.z];
    const { lateral, index } = locateOnTrack(track, q);
    const m = track.samples[index]!.normal;
    const k = Math.sign(lateral || 1) * short;
    return [q.x + m.x * k, y, q.z + m.z * k];
  };
  const row = (out: number, y: (level: number) => number): P3[] =>
    points.map((_, i) => at(i, out, y(road[i]!.height)));
  return [
    sheet('gravel', [row(-TERRACE, (h) => h + 0.02), row(-0.55, (h) => h + 0.06)]),
    sheet('brick', [row(-0.55, (h) => h), row(-0.55, (h) => h + PARAPET)]),
    sheet('stone', [row(-0.6, (h) => h + PARAPET), row(0.08, (h) => h + PARAPET)]),
    sheet('brick', [row(0, (h) => h + PARAPET), row(0, (h) => h - 0.25)]),
    ...pipe(
      'stone',
      row(0.08, (h) => h - 0.3),
      0.2,
      6,
    ),
    sheet('brick', [row(0, (h) => h - 0.3), row(1.3, () => bottom - 1)]),
  ];
}

/** Props stand at least this far behind the circuit's barrier (m). */
const CLEAR = 0.6;

/**
 * `place`, moved straight away from the road until its `corners` stand clear of the barrier: the
 * circuit's passes nearer than the streets do.
 */
function cleared(track: Track, place: Place, corners: (place: Place) => readonly Vec2[]): Place {
  const short = CLEAR - Math.min(...corners(place).map((p) => clearance(track, p)));
  if (short <= 0) return place;
  const { lateral, index } = locateOnTrack(track, place.at);
  const { normal } = track.samples[index]!;
  const k = Math.sign(lateral || 1) * short;
  return { ...place, at: vec2(place.at.x + normal.x * k, place.at.z + normal.z * k) };
}

/** A monument's place: `reach` m round the middle of `ring`, clear of the road and facing it. */
function spot(track: Track, ring: readonly Vec2[], reach: number): Place {
  const at = vec2(
    ring.reduce((sum, p) => sum + p.x, 0) / ring.length,
    ring.reduce((sum, p) => sum + p.z, 0) / ring.length,
  );
  const { index } = locateOnTrack(track, at);
  const near = track.samples[index]!.position;
  const place = { at, yaw: facing(near.x - at.x, near.z - at.z) };
  const around = steps(11, 0, (11 / 6) * Math.PI);
  return cleared(track, place, (p) =>
    around.map((a) => vec2(p.at.x + Math.cos(a) * reach, p.at.z + Math.sin(a) * reach)),
  );
}

/** A wall from `a` to `b` as a place: its middle, facing the road, `length` m long. */
function frontOf(track: Track, a: Vec2, b: Vec2): Place & { readonly length: number } {
  const at = vec2((a.x + b.x) / 2, (a.z + b.z) / 2);
  const near = track.samples[locateOnTrack(track, at).index]!.position;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const [nx, nz] = [(b.z - a.z) / length, (a.x - b.x) / length];
  const k = Math.sign((near.x - at.x) * nx + (near.z - at.z) * nz) || 1;
  return { at, yaw: facing(k * nx, k * nz), length };
}

/** The point `[x, z]` of a place's frame, in the world. */
function inWorld({ at, yaw }: Place, [x, z]: readonly [number, number]): Vec2 {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  return vec2(at.x + x * c + z * s, at.z - x * s + z * c);
}

/** The blocks over Viale Risorgimento's porticoes: the corners of their fronts, their look. */
const PORTICOES = [
  { ring: PIACENZA_PLACES.porticoSouth, front: [0, 1], wall: 'clay', trim: 'stone', floors: 4 },
  {
    ring: PIACENZA_PLACES.porticoMiddle,
    front: [0, 1],
    wall: 'panelWhite',
    trim: 'travertine',
    floors: 4,
    slats: 'golden',
  },
  { ring: PIACENZA_PLACES.porticoNorth, front: [0, 1], wall: 'cream', trim: 'stone', floors: 5 },
] as const;

/** `shop` on its house, or on the wall inside its portico. */
function placed(shop: ShopFront, porticoes: readonly (Place & { length: number })[]): ShopFront {
  const inside = porticoes.some((p) => {
    const [[x, z]] = inFrame(p, [shop.at]) as [[number, number]];
    return Math.abs(z) < 1.5 && Math.abs(x) < p.length / 2;
  });
  if (!inside) return shop;
  const back = PORTICO_DEPTH;
  const at = vec2(shop.at.x - Math.sin(shop.yaw) * back, shop.at.z - Math.cos(shop.yaw) * back);
  // No awning or tables under the vaults.
  return { ...shop, at, room: 1 };
}

/**
 * Piacenza (owner, 2026-12-25: "the surroundings just as the real ones"): the square of the horses
 * with the Gotico and the Governatore, the churches' domes and towers over the roofs, Palazzo
 * Farnese and the Liceo Gioia face to face, the hospital, the Farnese walls round half the lap over
 * their moats. Footprints from OSM; heights and fronts after the real ones, by eye (01_docs/piacenza.md).
 */
export const PIACENZA_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    brick: { pattern: 'brick', color: '#a5583c', roughness: 0.9 },
    terracotta: { color: '#9a4a30', roughness: 0.85 },
    tiles: { pattern: 'tiles', color: '#b4694a', roughness: 0.85 },
    marble: { color: '#cfb6a6', roughness: 0.55 },
    stone: { color: '#cbbfa9', roughness: 0.85 },
    stoneWarm: { color: '#cfae91', roughness: 0.85 },
    granite: { color: '#8d8c88', roughness: 0.8 },
    gravel: { color: '#a99a80', roughness: 1 },
    stucco: { color: '#d6bd8a', roughness: 0.9 },
    school: { color: '#d9b27c', roughness: 0.9 },
    hospital: { color: '#d39b76', roughness: 0.9 },
    shadow: { color: '#2a2320', roughness: 0.9 },
    bronze: { color: '#4d5a4a', roughness: 0.45, metallic: 0.7 },
    iron: { color: '#2b2d2f', roughness: 0.6, metallic: 0.6 },
    red: { color: '#c4161c', roughness: 0.6 },
    travertine: { color: '#d9cdb8', roughness: 0.7 },
    porticoWall: { color: '#7f705f', roughness: 0.9 },
    cream: { color: '#f1e2bd', roughness: 0.9 },
    clay: { color: '#c08a66', roughness: 0.9 },
    ochre: { color: '#e3b85c', roughness: 0.95 },
    shutter: { color: '#4f6b4a', roughness: 0.8 },
    marbleWhite: { color: '#e6e0d4', roughness: 0.5 },
    panelWhite: { pattern: 'panels', color: '#eeece6', roughness: 0.6 },
    golden: { color: '#b98a45', roughness: 0.45, metallic: 0.4 },
    glassRail: { color: '#a9c3c9', roughness: 0.1, alpha: 0.4 },
    leaves: { color: '#4c7038', roughness: 1 },
    roofGrey: { color: '#8f8c86', roughness: 0.95 },
    pavingStone: { color: '#b3aa9a', roughness: 0.9 },
    bulb: { color: '#ffe2a0', glow: 1 },
    carGreen: { color: '#3f6a4e', roughness: 0.25, metallic: 0.3 },
    carGrey: { color: '#8b9096', roughness: 0.25, metallic: 0.4 },
    carRed: { color: '#8c2320', roughness: 0.25, metallic: 0.3 },
    ...SHOP_FINISHES,
  },
  kerbs: ['#c4161c', '#f4f4f2'],
  grass: { dark: '#4c6b2c', light: '#7d9748' },
  build(track) {
    const set = new PropSet();
    const line = across(track, 0);
    set.put(line, startGantry(line.half, 'darkSteel', 'red', 'startLamp'));

    /** A building on its footprint, in its box's frame; `cover`: nothing plain there. */
    const on = (
      ring: readonly Vec2[],
      make: (box: { length: number; depth: number; ring: [number, number][] }) => readonly Solid[],
      turn = 0,
    ): void => {
      const box = frameOf(track, ring);
      const stands = { at: box.at, yaw: box.yaw };
      const outline = inFrame({ ...stands, yaw: box.yaw + turn }, ring);
      const { at } = cleared(track, stands, (p) =>
        steps(8, 1 / 8, 1).flatMap((f) => area(p, box.length * f, -box.depth / 2, box.depth / 2)),
      );
      set.put({ at, yaw: box.yaw + turn }, make({ ...box, ring: outline }));
      set.covers.push([...ring]);
    };
    const P = PIACENZA_PLACES;
    on(P.gotico, (b) => gotico(b.length, b.depth));
    on(P.governatore, (b) => governatore(b.length, Math.max(...b.ring.map(([, z]) => z)), b.ring));
    for (const ring of [P.ranuccio, P.alessandro]) set.put(spot(track, ring, 3.8), HORSE);
    // The churches' gables stand on their short sides.
    const quarter = -Math.PI / 2;
    on(
      P.sanFrancesco,
      (b) => moved(sanFrancesco(b.length, b.depth * 0.62), [0, 0, b.length / 2]),
      quarter,
    );
    on(P.duomo, (b) => duomo(b.length, b.depth), quarter);
    on(P.santAntonino, (b) => santAntonino(b.length, b.depth), quarter);
    on(P.santaMariaDiCampagna, (b) => campagna(b.length, b.depth));
    on(
      P.sanSisto,
      (b) => [
        ...moved(
          nave('brick', 'tiles', {
            width: b.depth * 0.5,
            depth: b.length * 0.8,
            eave: 15,
            ridge: 20,
          }),
          [0, 0, b.length * 0.4],
        ),
        ...drum('brick', 'tiles', { radius: 5, bottom: 15, top: 25, peak: 29 }),
      ],
      quarter,
    );
    on(P.farnese, (b) => palace('brick', b.ring, 27, [2, 8.6, 15, 21.6], 5.4, [1.5, 2.6]));
    on(P.liceoGioia, (b) => palace('school', b.ring, 15, [1.6, 6.4, 11], 4.2, [1.3, 2.2]));
    on(P.ospedale, (b) => palace('hospital', b.ring, 13, [1.4, 5.4, 9.4], 3.8, [1.3, 1.9]));
    on(P.borghetto, (b) => gate(b.length, b.depth));
    on(P.torrione, (b) => roundTower(b.ring));
    set
      .put(spot(track, P.dolmen, 5.7), DOLMEN, [10, -4, 4])
      .put(spot(track, P.statuaSantAntonino, 4.1), SAINT, [9, -4.5, 4.5])
      .put(spot(track, P.pontieri, 9.3), PONTONEERS, [16, -6, 6]);

    // On their own outlines, already cut back clear of the barrier.
    const built = (place: Place, ring: readonly Vec2[], solids: readonly Solid[]): void => {
      set.put(place, solids);
      set.covers.push([...ring]);
    };
    const palazzo = frontOf(track, P.astrua[10]!, P.astrua[0]!);
    built(palazzo, P.astrua, astruaPalace(inFrame(palazzo, P.astrua)));
    const porticoes = PORTICOES.map(({ ring, front, ...look }) => {
      const place = frontOf(track, ring[front[0]]!, ring[front[1]]!);
      built(place, ring, porticoBlock(inFrame(place, ring), place.length, look));
      return place;
    });
    const balera = frontOf(track, P.balera[0]!, P.balera[3]!);
    built(balera, P.balera, osteria(balera.length, 22.5));
    for (const { at, solids } of osteriaYard(balera.length)) {
      set.put({ at: inWorld(balera, at), yaw: balera.yaw }, solids);
    }
    set.covers.push(area({ ...balera, at: inWorld(balera, [-14, 0]) }, 40, -26, 0));
    const brigida = frontOf(track, P.brigidaWest[0]!, P.brigidaEast[0]!);
    set.put(brigida, santaBrigida(brigida.length, 26), [brigida.length, -28, 0]);

    for (const shop of PIACENZA_SHOPS) {
      const { at, yaw, ...front } = placed(shop, porticoes);
      set.put({ at, yaw }, shopFront({ at, yaw, ...front }));
    }

    const [south, north] = PIACENZA_MOATS.map((m) => m.level) as [number, number];
    const world = { at: vec2(0, 0), yaw: 0, level: 0 };
    for (const walls of [P.wallArsenal, P.wallSouth]) set.put(world, ramparts(track, walls, south));
    for (const walls of [P.wallWest, P.wallNorth, P.wallNorthEast]) {
      set.put(world, ramparts(track, walls, north));
    }

    set
      .put(beside(track, 0.012, 'right', 24), flags(9, 5, 'white', ['red', 'white']))
      .put(beside(track, 0.361, 'left', 10), screen('screen', 'darkSteel', 10))
      .put(beside(track, 0.56, 'left', 10), screen('screen', 'darkSteel', 10));
    return set;
  },
};
