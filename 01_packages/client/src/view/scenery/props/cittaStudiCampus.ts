import type { Vec2 } from '@altf1/shared';
import { CITTA_STUDI_PLACES } from '../../themes/cittaStudiLayout';
import { hipRoof } from '../roofs';
import { alongWalls, archPanel, hipped, windowRows } from './masonry';
import { box, moved, prism, sheet, sign, steps, tube, type P3, type Solid } from './solids';

/**
 * The Politecnico's first campus on Piazza Leonardo da Vinci (1927): the Rettorato, the old wings of
 * the buildings round it under their tiled roofs, the long modern blocks between them, the brick
 * chimney, the Fantoli laboratory. In world coordinates, y from the street. Pure.
 * See 01_docs/cittaStudi.md.
 */

/** A rectangle on the map (m): its west, north, east and south sides. */
export type Rect = readonly [west: number, north: number, east: number, south: number];
export type Outline = readonly (readonly [number, number])[];

/** The ground floor's walls go this far down, past any dip of the ground (m). */
const FOOT = -1.5;
/** The old wings' height to the eaves, their floors' window sills (m). */
const EAVES = 12.2;
const SILLS = [1.7, 7] as const;
const BAY = 4.1;

export const corners = ([w, n, e, s]: Rect, by = 0): [number, number][] => [
  [w - by, n - by],
  [e + by, n - by],
  [e + by, s + by],
  [w - by, s + by],
];

/** A box on `rect`, `by` m wider all round. */
export const block = (
  finish: string,
  [w, n, e, s]: Rect,
  bottom: number,
  top: number,
  by = 0,
): Solid =>
  box(
    finish,
    [(w + e) / 2, (bottom + top) / 2, (n + s) / 2],
    [e - w + 2 * by, top - bottom, s - n + 2 * by],
  );

export const outline = (ring: readonly Vec2[]): [number, number][] =>
  ring.map(({ x, z }) => [x, z]);

/** A simple outline grown by `by` m on every side (mitred corners). */
export function grown(ring: Outline, by: number): [number, number][] {
  const n = ring.length;
  const area = ring.reduce((sum, [x, z], i) => {
    const [bx, bz] = ring[(i + 1) % n]!;
    return sum + (x * bz - bx * z) / 2;
  }, 0);
  const out = by * Math.sign(area);
  const along = ring.map(([x, z], i) => {
    const [bx, bz] = ring[(i + 1) % n]!;
    const length = Math.hypot(bx - x, bz - z) || 1;
    return [(bx - x) / length, (bz - z) / length] as const;
  });
  return ring.map(([x, z], i) => {
    const [a, b] = [along[(i - 1 + n) % n]!, along[i]!];
    // A sharp corner's mitre cut short.
    const k = Math.max(0.4, 1 + a[0] * b[0] + a[1] * b[1]);
    return [x + ((a[1] + b[1]) * out) / k, z - ((a[0] + b[0]) * out) / k];
  });
}

/** A band round an outline (a cornice, a plinth), `by` m proud of its walls. */
export const band = (finish: string, ring: Outline, y0: number, y1: number, by: number): Solid =>
  prism(finish, grown(ring, by), y0, y1);

/** A hipped roof of clay tiles on `rect`. */
export function tiled([w, n, e, s]: Rect, eaves: number): Solid[] {
  const [length, depth] = [e - w, s - n];
  const [long, short] = [Math.max(length, depth), Math.min(length, depth)];
  return moved(
    hipped('tiles', long, short, eaves, short * 0.2),
    [(w + e) / 2, 0, (n + s) / 2],
    depth > length ? Math.PI / 2 : 0,
  );
}

/** The roof of a block round its court: slopes up from the eaves to a ridge, down to the court. */
function courtRoof(outer: Rect, court: Rect, eaves: number): Solid[] {
  const ridge = outer.map((v, i) => (v + court[i]!) / 2) as unknown as Rect;
  const loop = (rect: Rect, y: number, by = 0): P3[] => {
    const ring = corners(rect, by);
    return [...ring, ring[0]!].map(([x, z]) => [x, y, z]);
  };
  return [
    sheet('tiles', [loop(outer, eaves, 0.7), loop(ridge, eaves + 2.4)]),
    sheet('tiles', [loop(ridge, eaves + 2.4), loop(court, eaves, -0.5)]),
  ];
}

/** An arched window in its stone surround, white frame and glazing bars, its sill at `sill`. */
function archedWindow(sill: number, wide: number, spring: number): Solid[] {
  const top = spring + wide / 2;
  return [
    archPanel('stone', [0, sill - 0.1, 0.05], wide + 0.6, spring + 0.1),
    archPanel('frame', [0, sill, 0.09], wide, spring),
    ...[-1, 1].map((k) =>
      sheet('pane', [
        [
          [k * 0.06, sill + 0.08, 0.12],
          [k * (wide / 2 - 0.1), sill + 0.08, 0.12],
        ],
        [
          [k * 0.06, sill + spring - 0.05, 0.12],
          [k * (wide / 2 - 0.1), sill + spring - 0.05, 0.12],
        ],
      ]),
    ),
    archPanel('pane', [0, sill + spring + 0.05, 0.12], wide - 0.3, 0),
    box('stone', [0, sill - 0.18, 0.14], [wide + 0.7, 0.18, 0.28]),
    box('stone', [0, sill + top + 0.32, 0.1], [0.34, 0.5, 0.2]),
  ];
}

/** The old wings' walls on an outline: plinth, two rows of arched windows, string courses, cornice. */
function oldWalls(ring: Outline, top = EAVES, foot = FOOT): Solid[] {
  return [
    prism('stucco', ring, foot, top),
    band('plinth', ring, foot, 1.1, 0.12),
    band('stone', ring, 5.6, 6, 0.16),
    band('stone', ring, 6.55, 6.75, 0.1),
    band('stone', ring, top - 1.3, top - 1.1, 0.12),
    band('stone', ring, top - 0.4, top, 0.55),
    ...alongWalls(ring, BAY, () => [
      ...archedWindow(SILLS[0], 1.5, 2),
      ...archedWindow(SILLS[1], 1.55, 2.2),
    ]),
  ];
}

/** A stone ball on the balustrades' piers, its foot at `y`. */
const ball = (x: number, y: number, z: number): Solid[] => [
  tube('stone', [x, y, z], [x, y + 0.2, z], 0.12, 0.16, 8),
  tube('stone', [x, y + 0.2, z], [x, y + 0.45, z], 0.16, 0.36, 10),
  tube('stone', [x, y + 0.45, z], [x, y + 0.8, z], 0.36, 0.08, 10),
];

/** A stone balustrade on every side of `rect`, its foot at `y`: rails, balusters, piers with balls. */
function balustrade(rect: Rect, y: number, spacing = 0.8): Solid[] {
  const ring = corners(rect);
  return ring.flatMap(([x, z], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length]!;
    const length = Math.hypot(bx - x, bz - z);
    const yaw = Math.atan2(-(bz - z), bx - x);
    const piers = steps(Math.max(1, Math.round(length / 9)), -length / 2, length / 2).slice(0, -1);
    return moved(
      [
        box('stone', [0, 0.16, 0], [length, 0.32, 0.5]),
        box('stone', [0, 1.16, 0], [length, 0.2, 0.46]),
        ...steps(Math.round(length / spacing), -length / 2, length / 2)
          .slice(1, -1)
          .map((u) => tube('stone', [u, 0.3, 0], [u, 1.08, 0], 0.13, 0.09, 5)),
        ...piers.flatMap((u) => [box('stone', [u, 0.7, 0], [0.8, 1.4, 0.8]), ...ball(u, 1.4, 0)]),
      ],
      [(x + bx) / 2, y, (z + bz) / 2],
      yaw,
    );
  });
}

/** An old wing on `rect`: its walls, a balustrade on the ones by the square, the tiled roof. */
const wing = (rect: Rect, crowned = false): Solid[] => [
  ...oldWalls(corners(rect)),
  ...(crowned ? balustrade(rect, EAVES) : []),
  ...tiled(rect, EAVES),
];

/** An old wing on its own outline (the round ends towards the avenues). */
function apse(ring: Outline): Solid[] {
  const points = ring.map(([x, z]) => ({ x, z }));
  const roof = hipRoof(points);
  const loop = (r: readonly Vec2[], y: number): P3[] => [...r, r[0]!].map(({ x, z }) => [x, y, z]);
  return [
    ...oldWalls(ring),
    ...(roof
      ? [
          sheet('tiles', [loop(points, EAVES), loop(roof.inner, EAVES + roof.rise)]),
          prism('tiles', outline(roof.inner), EAVES + roof.rise, EAVES + roof.rise),
        ]
      : [prism('tiles', ring, EAVES, EAVES + 0.2)]),
  ];
}

/** An old block round a square court. */
const courtBlock = (outer: Rect, court: Rect): Solid[] => [
  ...oldWalls(corners(outer)).filter((s) => s.kind !== 'prism' || s.finish !== 'stucco'),
  ...(
    [
      [outer[0], outer[1], outer[2], court[1]],
      [outer[0], court[3], outer[2], outer[3]],
      [outer[0], court[1], court[0], court[3]],
      [court[2], court[1], outer[2], court[3]],
    ] as const
  ).map((side) => block('stucco', side, FOOT, EAVES)),
  ...courtRoof(outer, court, EAVES),
];

/** A flat roof's kerb over the building's walls (m). */
export const PARAPET = 0.7;

/** Rows of solar panels on a flat roof at `y`. */
export const solar = (rect: Rect, y: number): Solid[] => [
  block('solar', rect, y + 0.3, y + 0.42),
  ...steps(Math.max(1, Math.round((rect[3] - rect[1]) / 20)), rect[1], rect[3])
    .slice(1, -1)
    .map((z) => block('roofPale', [rect[0], z - 0.35, rect[2], z + 0.35], y + 0.3, y + 0.46)),
];

/** A plain modern block of the campus on `rect`, from `foot` up: rows of windows, a flat roof. */
export function modern(
  wall: string,
  rect: Rect,
  top: number,
  o: { readonly foot?: number; readonly sills: readonly number[]; readonly bay?: number },
): Solid[] {
  const ring = corners(rect);
  return [
    prism(wall, ring, o.foot ?? FOOT, top, 'roofGrey'),
    band('roofPale', ring, top, top + PARAPET, 0.05),
    prism('roofGrey', grown(ring, -0.35), top + PARAPET, top + PARAPET + 0.02),
    ...windowRows({ frame: 'frame', glass: 'pane' }, ring, o.sills, o.bay ?? 3.4, [1.9, 1.7]),
  ];
}

const flat = (wall: string, rect: Rect, top: number, foot = FOOT): Solid[] => [
  block(wall, rect, foot, top),
  block('roofGrey', rect, top, top + 0.25, 0.15),
];

/** The Rettorato's front (1927), facing +z at z = 0, 44.5 m wide: after the photographs of 2025–26. */
function rettoratoFront(): Solid[] {
  const [cornice, half] = [15.9, 22.25];
  const windows = [-19.8, -9.2, 9.2, 19.8];
  const doors = [-4.6, 0, 4.6];
  const niches = [-15, 15];
  const upper = [...windows, ...doors];
  /** A segmental pediment: `wide` m, `rise` m. */
  const arc = (wide: number, rise: number, y: number, z: number): P3[] =>
    steps(12, -1, 1).map((u) => [(u * wide) / 2, y + rise * (1 - u * u), z]);
  return [
    box('plinthDark', [0, 0.75, 0.2], [2 * half, 1.5, 0.5]),
    // The order of tall pilasters, their capitals, the entablature with the name on it.
    ...[-22, -17.6, -12.3, -6.9, -2.3, 2.3, 6.9, 12.3, 17.6, 22].flatMap((x) => [
      box('stone', [x, 3.2, 0.35], [1.7, 6.4, 0.8]),
      box('stucco', [x, 9.4, 0.25], [1.25, 6.4, 0.5]),
      box('stone', [x, 12.9, 0.35], [1.6, 1, 0.75]),
    ]),
    box('stone', [0, 6.2, 0.15], [2 * half, 0.4, 0.4]),
    box('stone', [0, 13.6, 0.3], [2 * half, 0.35, 0.8]),
    box('stucco', [0, 14.4, 0.2], [2 * half, 1.3, 0.5]),
    box('stone', [0, 15.3, 0.5], [2 * half + 0.6, 0.35, 1.3]),
    ...steps(Math.round(half * 2), -half + 0.4, half - 0.4).map((x) =>
      box('stone', [x, 15, 0.75], [0.35, 0.35, 0.8]),
    ),
    box('stone', [0, 15.65, 0.65], [2 * half + 1, 0.4, 1.7]),
    // Tall arched windows on their balconies.
    ...upper.flatMap((x) =>
      moved(
        [
          archPanel('stone', [0, 8, 0.1], 2.9, 3.2),
          ...archedWindow(8.2, 2.1, 3),
          box('stone', [0, 6.6, 0.75], [3.1, 0.35, 1.3]),
          box('stone', [0, 7.75, 1.25], [3.1, 0.2, 0.3]),
          ...steps(7, -1.35, 1.35).map((u) =>
            tube('stone', [u, 6.75, 1.25], [u, 7.65, 1.25], 0.12, 0.09, 5),
          ),
        ],
        [x, 0, 0],
      ),
    ),
    // Below: three doors behind iron gates, grated windows.
    ...doors.flatMap((x) => [
      archPanel('stone', [x, 0, 0.62], 3.3, 4.6),
      archPanel('iron', [x, 0.05, 0.68], 2.3, 4.5),
      ...steps(7, -1, 1).map((u) => box('ironLight', [x + u, 2.6, 0.72], [0.05, 5, 0.04])),
      box('ironLight', [x, 4.5, 0.72], [2.3, 0.12, 0.05]),
    ]),
    ...windows.flatMap((x) => [
      box('stone', [x, 3.1, 0.3], [2.1, 3.3, 0.3]),
      box('iron', [x, 3.05, 0.45], [1.4, 2.7, 0.1]),
    ]),
    // The two bays that stand forward: a statue in its niche, a window over it, the curved pediment.
    ...niches.flatMap((x) =>
      moved(
        [
          archPanel('shadow', [0, 1.5, 0.62], 2.4, 3.6),
          box('stone', [0, 1.9, 0.9], [1.2, 1.4, 0.9]),
          tube('bronze', [0, 2.6, 0.9], [0, 4.6, 0.9], 0.42, 0.3, 8),
          tube('bronze', [0, 4.6, 0.9], [0, 5.05, 0.9], 0.2, 0.18, 8),
          box('stone', [0, 6.6, 0.75], [3.2, 0.35, 1.4]),
          box('stone', [0, 7.75, 1.3], [3.2, 0.2, 0.3]),
          box('stone', [0, 9.6, 0.3], [2.5, 3.4, 0.4]),
          box('pane', [0, 9.5, 0.52], [1.3, 2.6, 0.06]),
          box('stone', [0, 11.6, 0.5], [2.8, 0.35, 0.7]),
          // The arms under the pediment.
          tube('stone', [0, 13.4, 0.7], [0, 15.2, 0.7], 0.55, 1, 9),
          box('stone', [0, 15.65, 0.95], [8, 0.4, 2]),
          sheet('stone', [arc(7.6, 0, 15.8, 1.35), arc(7.6, 1.7, 15.8, 1.35)]),
          sheet('stone', [arc(8.2, 1.95, 15.8, 1.7), arc(8.2, 1.95, 15.8, -0.6)]),
          sheet('stone', [arc(7.6, 1.65, 15.8, 1.7), arc(8.2, 1.95, 15.8, 1.7)]),
          // Its pair of obelisks.
          ...[-2.35, 2.35].flatMap((u) => [
            box('stone', [u, cornice + 0.9, -0.2], [1.1, 1.8, 1.1]),
            tube('stone', [u, cornice + 1.8, -0.2], [u, cornice + 6, -0.2], 0.52, 0.2, 4),
            tube('iron', [u, cornice + 6, -0.2], [u, cornice + 6.9, -0.2], 0.05, 0.02, 5),
          ]),
        ],
        [x, 0, 0],
      ),
    ),
    // The balustrade between them.
    ...[
      [-22, -18.8],
      [-11.2, 11.2],
      [18.8, 22],
    ].flatMap(([a, b]) => [
      box('stone', [(a! + b!) / 2, cornice + 0.15, 0.2], [b! - a!, 0.3, 0.5]),
      box('stone', [(a! + b!) / 2, cornice + 1.4, 0.2], [b! - a!, 0.25, 0.5]),
      ...steps(Math.round((b! - a!) / 0.5), a, b).map((x) =>
        tube('stone', [x, cornice + 0.3, 0.2], [x, cornice + 1.3, 0.2], 0.14, 0.09, 5),
      ),
    ]),
    ...[-22, -6.9, -2.3, 2.3, 6.9, 22].flatMap((x) => [
      box('stone', [x, cornice + 0.8, 0.2], [0.85, 1.6, 0.85]),
      ...ball(x, cornice + 1.6, 0.2),
    ]),
    ...(
      [
        ['1863', -4.6, 1.7],
        ['POLITECNICO', 0, 3.4],
        ['DI MILANO', 4.6, 2.8],
      ] as const
    ).map(([text, x, wide]) =>
      sign(text, [x, 14.4, 0.48], [wide, 0.62], ['#2c2925', '#c0b196'], { serif: true }),
    ),
    // The three flags on the balconies.
    ...(
      [
        [-15, ['flagBlue']],
        [0, ['green', 'white', 'red']],
        [15, ['white', 'red', 'white']],
      ] as const
    ).flatMap(([x, cloths]) => [
      tube('ironLight', [x, 7.6, 1.4], [x, 10.6, 3.2], 0.05),
      ...cloths.map((cloth, i) =>
        sheet(
          cloth,
          [0, 1].map((v) =>
            [0, 0.5, 1].map((u): P3 => {
              const f = (i + u) / cloths.length;
              return [
                x + 0.05 + 0.08 * Math.sin(f * 5),
                10.4 - f * 1.9 - v * 1.3,
                3.1 - f * 1.1 + v * 0.1,
              ];
            }),
          ),
        ),
      ),
    ]),
    // The terrace and its steps down to the square, hedges either side.
    box('plinth', [0, 0.05, 3.2], [2 * half, 1.1, 5.6]),
    ...[0, 1, 2].map((k) =>
      box('plinth', [0, 0.41 - 0.15 * k - 0.6, 6.2 + 0.4 * k], [34, 1.2, 0.8]),
    ),
    ...[-1, 1].map((k) => box('hedge', [k * 19.8, 0.75, 7], [4.4, 1.5, 2.4])),
  ];
}

/** The Rettorato: its stone front on the square, its old wings round the glazed court behind. */
function rettorato(): Solid[] {
  const front: Rect = [-341.6, -150.4, -326, -106.4];
  const main: Rect = [-314.6, -147, -277.6, -110];
  const court: Rect = [-306, -137, -290, -122];
  return [
    block('stucco', front, FOOT, 15.6),
    block('plinthDark', front, FOOT, 1.4, 0.2),
    block('stone', front, 6, 6.4, 0.2),
    block('stone', front, 15.3, 15.9, 0.6),
    // Its short sides, in the front's order.
    ...[front[1], front[3]].flatMap((z, i) =>
      moved(
        [-4.6, 0, 4.6].flatMap((x) =>
          moved(
            [
              ...archedWindow(8.2, 2, 3),
              box('stone', [0, 3.1, 0.1], [2.1, 3.3, 0.2]),
              box('pane', [0, 3.05, 0.22], [1.4, 2.7, 0.06]),
            ],
            [x, 0, 0],
          ),
        ),
        [(front[0] + front[2]) / 2, 0, z],
        i === 0 ? Math.PI : 0,
      ),
    ),
    ...balustrade([front[0] + 0.6, front[1], front[2], front[3]], 15.9, 1.2),
    ...tiled([front[0] + 5, front[1] + 7, front[2] - 0.6, front[3] - 7], 15.9),
    // +z of the front's own frame looks west over the square.
    ...moved(rettoratoFront(), [front[0], 0, (front[1] + front[3]) / 2], -Math.PI / 2),
    ...wing([-326, -139, -314.6, -116.8]),
    ...courtBlock(main, court),
    block('glassRoof', court, EAVES - 1.2, EAVES - 1),
  ];
}

/** Buildings 2 and 3, twins either side of the Rettorato: two old wings, a link, the long block. */
function twin(o: {
  readonly wings: readonly [Rect, Rect];
  readonly link: Rect;
  readonly back: Rect;
  readonly long: Rect;
  /** How deep the long block goes: down to the ramp beside Building 2. */
  readonly foot: number;
}): Solid[] {
  const { wings, link, back, long, foot } = o;
  return [
    ...wings.flatMap((rect) => wing(rect, true)),
    block('stucco', link, FOOT, 10.4),
    block('stone', link, 10, 10.5, 0.4),
    block('roofGrey', link, 10.5, 10.6),
    ...windowRows({ frame: 'stone', glass: 'pane' }, corners(link), SILLS, 3.2, [1.7, 2.3]),
    ...flat('stuccoPale', back, 9.4),
    ...modern('stuccoPale', long, 15.2, { foot, sills: [1.1, 4.7, 8.3, 11.9] }),
    ...solar([long[0] + 2.6, long[1] + 2.5, long[2] - 2, long[3] - 2.5], 15.2 + PARAPET),
  ];
}

/** Building 4: the old block round its court, the chimney and its water tank in it (OSM, 2026 photo). */
function building4(): Solid[] {
  const outer: Rect = [-265.3, -220.4, -220.4, -176.4];
  const court: Rect = [-248, -204.5, -235.4, -186.5];
  const [x, z] = [-241.6, -195.5];
  return [
    ...courtBlock(outer, court),
    ...apse([
      [-251, -178],
      [-251, -167.5],
      [-248.2, -165],
      [-235.1, -165],
      [-233, -167.3],
      [-233, -178],
    ]),
    ...wing([-264.6, -245.6, -215.8, -231]),
    ...flat('stuccoPale', [-265, -231, -221.2, -220.4], 5.2),
    ...flat('stuccoPale', [-276.1, -245.6, -264.6, -237], 4.4, -6),
    box('brick', [x, 5, z], [4.6, 13, 4.6]),
    tube('brick', [x, 11, z], [x, 41, z], 1.75, 1.15, 16),
    ...[14, 22, 30, 39.6].map((y) => tube('iron', [x, y, z], [x, y + 0.25, z], 1.75, 1.7, 16)),
    tube('concrete', [x, 13.5, z], [x, 16.5, z], 1.9, 4.6, 20),
    tube('concrete', [x, 16.5, z], [x, 21.5, z], 4.6, 4.6, 20),
    tube('concrete', [x, 21.5, z], [x, 22.6, z], 4.7, 1.8, 20),
  ];
}

/** The Fantoli hydraulics laboratory (4A): a white barrel roof under solar panels. */
function fantoli([w, n, e, s]: Rect): Solid[] {
  const arc = (z: number, up: number, from = 0, to = 1): P3[] =>
    steps(12, from, to).map((f) => [
      w + (e - w) * f,
      6.4 + up + 4.2 * Math.sin(Math.PI * (0.08 + f * 0.84)) - 1,
      z,
    ]);
  const bays = steps(4, n + 1, s - 1);
  return [
    ...modern('panelWhite', [w, n, e, s], 6, { sills: [1.6], bay: 3.8 }),
    sheet('white', [arc(n, 0), arc(s, 0)]),
    ...[n, s].map((z) => sheet('pane', [arc(z, 0).map(([x]): P3 => [x, 5.8, z]), arc(z, 0)])),
    ...bays.slice(1).flatMap((z, i) =>
      [
        [0.06, 0.47],
        [0.53, 0.94],
      ].map(([a, b]) =>
        sheet('solar', [arc(bays[i]! + 0.6, 0.12, a, b), arc(z - 0.6, 0.12, a, b)]),
      ),
    ),
  ];
}

/** Buildings 5 and 6 across Viale Fratelli Palli: old blocks round their courts, round ends on it. */
const building5 = (): Solid[] => [
  ...courtBlock([-262.8, -81.4, -219.8, -38.6], [-248, -66, -234, -51]),
  ...apse([
    [-250.3, -80],
    [-250.3, -91],
    [-248.1, -93.2],
    [-234.8, -93.2],
    [-232.7, -91.2],
    [-232.7, -80],
  ]),
  ...wing([-260.2, -30, -222.6, -13]),
  ...flat('stuccoPale', [-259.5, -38.6, -250, -30], 7),
  ...flat('stuccoPale', [-232, -38.6, -223.4, -30], 7),
  ...modern('stuccoPale', [-219.4, -30, -193, -13.2], 9, { sills: [1.4, 5.2] }),
  ...solar([-217, -28, -195, -15], 9 + PARAPET),
  ...modern('panelGrey', [-213.4, -61.2, -197.6, -32], 9.4, { sills: [1.4, 5.2] }),
];

const building6 = (): Solid[] => [
  ...courtBlock([-222, -154, -186, -104.6], [-213, -140, -200, -118]),
  ...apse([
    [-220, -120],
    [-231, -119.9],
    [-233.9, -122.4],
    [-234.1, -136],
    [-231.9, -138.6],
    [-220, -138.7],
  ]),
  ...wing([-206.8, -104.6, -185.8, -86.8]),
  ...modern('panelGrey', [-207.2, -168.8, -179, -154], 9.4, { sills: [1.4, 5.2] }),
];

/** An old building on its own outline, further from the lap. */
const oldBlock = (ring: readonly Vec2[]): Solid[] => apse(outline(ring));

/**
 * A steel-and-glass canopy of the campus's covered ways on `rect`: pairs of dark round columns, thin
 * beams, a sheet of glass.
 */
function canopy(rect: Rect): Solid[] {
  const [w, n, e, s] = rect;
  const long = e - w >= s - n;
  const [length, depth] = long ? [e - w, s - n] : [s - n, e - w];
  const rows = steps(Math.max(1, Math.round(length / 7)), -length / 2 + 0.6, length / 2 - 0.6);
  return moved(
    [
      box('glassRoof', [0, 3.75, 0], [length, 0.05, depth]),
      ...[-1, 1].map((k) => box('steelBlack', [0, 3.55, (k * depth) / 2], [length, 0.28, 0.12])),
      ...rows.flatMap((x) => [
        box('steelBlack', [x, 3.58, 0], [0.12, 0.22, depth]),
        ...[-1, 1].flatMap((k) =>
          [-0.22, 0.22].map((u) =>
            tube(
              'steelBlack',
              [x + u, 0, k * (depth / 2 - 0.35)],
              [x + u, 3.5, k * (depth / 2 - 0.35)],
              0.08,
            ),
          ),
        ),
      ]),
    ],
    [(w + e) / 2, 0, (n + s) / 2],
    long ? 0 : Math.PI / 2,
  );
}

/** The box round an outline. */
const around = (ring: readonly Vec2[]): Rect => [
  Math.min(...ring.map((p) => p.x)),
  Math.min(...ring.map((p) => p.z)),
  Math.max(...ring.map((p) => p.x)),
  Math.max(...ring.map((p) => p.z)),
];

const P = CITTA_STUDI_PLACES;

/** Each building of the campus: its solids, and where the ground under it is taken. */
export const CAMPUS: readonly {
  readonly at: readonly [number, number];
  readonly solids: Solid[];
}[] = [
  { at: [-310, -128], solids: rettorato() },
  {
    at: [-318, -205],
    solids: twin({
      wings: [
        [-345.6, -236.6, -305, -213.5],
        [-345.4, -193, -304, -170.8],
      ],
      link: [-344.3, -213.5, -331, -193],
      back: [-309, -230, -304, -178],
      long: [-304, -245.3, -286.9, -165.4],
      foot: -6,
    }),
  },
  {
    at: [-318, -52],
    solids: twin({
      wings: [
        [-344.8, -85.6, -306, -62],
        [-344.8, -42.5, -306, -20.6],
      ],
      link: [-343.2, -62, -329.5, -42.5],
      back: [-306, -84, -301.8, -22],
      long: [-301.8, -92.4, -284.9, -12.2],
      foot: FOOT,
    }),
  },
  { at: [-243, -205], solids: building4() },
  { at: [-202, -218], solids: fantoli([-211.2, -246, -192.5, -189.2]) },
  { at: [-240, -55], solids: building5() },
  { at: [-205, -128], solids: building6() },
  { at: [-157, -130], solids: oldBlock(P.ed7) },
  { at: [-162, -208], solids: oldBlock(P.ed8) },
  { at: [-165, -50], solids: oldBlock(P.ed9) },
  {
    // The low pavilions between Buildings 3 and 5, one under a green roof.
    at: [-273, -40],
    solids: [
      ...flat('glass', [-278.4, -68, -266.6, -33.6], 4.2),
      ...flat('glass', [-280, -33.6, -267.2, -14.6], 4.2),
      block('hedge', [-277.6, -66, -272, -36], 4.45, 4.6),
    ],
  },
  ...[
    P.canopyMaggi,
    P.canopyTonolini,
    P.canopyPalli,
    P.canopyEd6,
    P.canopyEd9,
    P.canopyEd4,
    P.canopyFantoli,
    P.shelterNorth,
    P.shelterSouth,
  ].map((ring) => {
    const rect = around(ring);
    return {
      at: [(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2] as const,
      solids: canopy(rect),
    };
  }),
];
