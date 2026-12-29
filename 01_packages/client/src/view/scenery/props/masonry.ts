import { box, moved, prism, sheet, steps, tube, type P3, type Solid } from './solids';

/**
 * Parts of old Italian buildings (Piacenza's, the Politecnico's), in a prop's frame: arches, battlements, gabled naves,
 * hipped roofs, towers. Pure.
 */

/** An arch's height over its springing at `x` from its middle, `width` wide: round or pointed. */
function archHeight(x: number, width: number, pointed: boolean): number {
  const half = width / 2;
  const a = Math.min(half, Math.abs(x));
  // Pointed: two arcs as wide as the opening, each struck from the other's foot.
  return Math.sqrt(Math.max(0, pointed ? width ** 2 - (a + half) ** 2 : half ** 2 - a ** 2));
}

/** The curve of an arch from its left foot to its right one, [x, y over the springing]. */
const archCurve = (width: number, pointed: boolean): [number, number][] =>
  steps(12, -width / 2, width / 2).map((x) => [x, archHeight(x, width, pointed)]);

/** A flat arched panel on a wall (a window, a doorway) facing +z, its foot at (x, y). */
export function archPanel(
  finish: string,
  [x, y, z]: P3,
  width: number,
  spring: number,
  pointed = false,
): Solid {
  const curve = archCurve(width, pointed);
  return sheet(finish, [
    curve.map(([u]): P3 => [x + u, y, z]),
    curve.map(([u, h]): P3 => [x + u, y + spring + h, z]),
  ]);
}

/**
 * An open arcade along x facing +z, its front at z = 0: `count` bays from the ground to `top`, piers
 * `pier` wide and `depth` deep, each arch springing at `spring`.
 */
export function arcade(
  finish: string,
  length: number,
  count: number,
  o: {
    readonly spring: number;
    readonly top: number;
    readonly pier: number;
    readonly depth: number;
    readonly pointed?: boolean;
  },
): Solid[] {
  const { spring, top, pier, depth, pointed = false } = o;
  const bay = (length - pier) / count;
  const out: Solid[] = steps(count, -(length - pier) / 2, (length - pier) / 2).map((x) =>
    box(finish, [x, top / 2, -depth / 2], [pier, top, depth]),
  );
  const curve = archCurve(bay - pier, pointed);
  for (let k = 0; k < count; k++) {
    const x = -(length - pier) / 2 + bay * (k + 0.5);
    const line = (z: number): P3[] =>
      curve.map(([u, h]) => [x + u, Math.min(top - 0.05, spring + h), z]);
    const over = (z: number): P3[] => curve.map(([u]) => [x + u, top, z]);
    out.push(
      sheet(finish, [line(0), over(0)]),
      sheet(finish, [line(-depth), over(-depth)]),
      sheet(finish, [line(0), line(-depth)]),
    );
  }
  return out;
}

/** An upright rectangle facing +z, `z` m off the wall, its foot at `y`. */
const pane = (finish: string, y: number, wide: number, tall: number, z: number): Solid =>
  sheet(
    finish,
    [y, y + tall].map((h) => [
      [-wide / 2, h, z],
      [wide / 2, h, z],
    ]),
  );

/**
 * What `make` draws on every side of an outline (`ring`), once about every `bay` m, in the wall's own
 * frame: facing out (+z), its foot at y = 0.
 */
export function alongWalls(
  ring: readonly (readonly [number, number])[],
  bay: number,
  make: () => readonly Solid[],
): Solid[] {
  const area = ring.reduce((sum, [x, z], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length]!;
    return sum + (x * bz - bx * z) / 2;
  }, 0);
  return ring.flatMap(([x, z], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length]!;
    const length = Math.hypot(bx - x, bz - z);
    const count = Math.floor((length - bay * 0.4) / bay);
    if (count < 1) return [];
    // Outwards, whichever way the outline runs.
    const k = Math.sign(area) / length;
    const yaw = Math.atan2((bz - z) * k, (x - bx) * k);
    return Array.from({ length: count }, (_, j) => (j + 0.5) / count).flatMap((f) =>
      moved(make(), [x + (bx - x) * f, 0, z + (bz - z) * f], yaw),
    );
  });
}

/**
 * Rows of small framed windows on every side of an outline (`ring`), as old palaces have them:
 * one row at each of `sills` (m), a window about every `bay` m, `wide` × `tall`.
 */
export const windowRows = (
  o: { readonly frame: string; readonly glass: string },
  ring: readonly (readonly [number, number])[],
  sills: readonly number[],
  bay: number,
  [wide, tall]: readonly [number, number],
): Solid[] =>
  alongWalls(ring, bay, () =>
    sills.flatMap((sill): Solid[] => [
      pane(o.frame, sill - 0.25, wide + 0.5, tall + 0.5, 0.06),
      pane(o.glass, sill, wide, tall, 0.1),
    ]),
  );

/** Ghibelline (swallowtail) battlements along x, their foot at `y`, their front at `z`. */
export function swallowtails(finish: string, length: number, y: number, z: number): Solid[] {
  const [wide, thick, tall] = [1.15, 0.5, 1.9];
  const count = Math.max(1, Math.round(length / 2.1));
  return steps(count, -(length - wide) / 2, (length - wide) / 2).flatMap((x): Solid[] => {
    const across = [-1, -0.45, 0, 0.45, 1].map((k) => (k * wide) / 2);
    // The notch between its two horns.
    const crown = [1, 0.92, 0.55, 0.92, 1].map((k) => y + tall * k);
    const face = (d: number): P3[][] => [
      across.map((u) => [x + u, y, d]),
      across.map((u, i) => [x + u, crown[i]!, d]),
    ];
    return [
      sheet(finish, face(z)),
      sheet(finish, face(z - thick)),
      sheet(finish, [face(z)[1]!, face(z - thick)[1]!]),
      ...[-1, 1].map((k) =>
        sheet(finish, [
          [
            [x + (k * wide) / 2, y, z],
            [x + (k * wide) / 2, y, z - thick],
          ],
          [
            [x + (k * wide) / 2, y + tall, z],
            [x + (k * wide) / 2, y + tall, z - thick],
          ],
        ]),
      ),
    ];
  });
}

/** A nave, its gable facing +z at z = 0, running back `depth`: walls to `eave`, a tiled roof to `ridge`. */
export function nave(
  wall: string,
  roof: string,
  o: {
    readonly width: number;
    readonly depth: number;
    readonly eave: number;
    readonly ridge: number;
  },
): Solid[] {
  const { width, depth, eave, ridge } = o;
  const half = width / 2;
  const gable = (z: number): Solid =>
    // Its top edge a hair wide: no triangle without a side, whose normal would be nothing.
    sheet(wall, [
      [
        [-half, eave, z],
        [half, eave, z],
      ],
      [
        [-0.01, ridge, z],
        [0.01, ridge, z],
      ],
    ]);
  const fall = (0.5 * (ridge - eave)) / half;
  return [
    box(wall, [0, eave / 2, -depth / 2], [width, eave, depth]),
    gable(0),
    gable(-depth),
    ...[-1, 1].map((k) =>
      sheet(roof, [
        [
          [0, ridge + 0.15, 0.4],
          [0, ridge + 0.15, -depth - 0.4],
        ],
        [
          [k * (half + 0.5), eave + 0.15 - fall, 0.4],
          [k * (half + 0.5), eave + 0.15 - fall, -depth - 0.4],
        ],
      ]),
    ),
  ];
}

/** A hipped roof over a `length` × `depth` block round (0, 0): from its eaves at `y`, `rise` m up. */
export function hipped(
  finish: string,
  length: number,
  depth: number,
  y: number,
  rise: number,
): Solid[] {
  const [a, b] = [length / 2 + 0.6, depth / 2 + 0.6];
  // Never quite a point on a square: a side without length has no normal.
  const r = Math.max(0.01, a - b);
  const slope = (rows: P3[][]): Solid => sheet(finish, rows);
  return [
    ...[-1, 1].map((k) =>
      slope([
        [
          [-r, y + rise, 0],
          [r, y + rise, 0],
        ],
        [
          [-a, y, k * b],
          [a, y, k * b],
        ],
      ]),
    ),
    ...[-1, 1].map((k) =>
      slope([
        [
          [k * r, y + rise, 0],
          [k * r, y + rise, 0.01],
        ],
        [
          [k * a, y, -b],
          [k * a, y, b],
        ],
      ]),
    ),
  ];
}

/** A drum of `sides` round (0, 0) from `bottom` to `top`, a tiled roof of the same sides on it. */
export function drum(
  wall: string,
  roof: string,
  o: {
    readonly radius: number;
    readonly bottom: number;
    readonly top: number;
    readonly peak: number;
    readonly sides?: number;
  },
): Solid[] {
  const { radius, bottom, top, peak, sides = 8 } = o;
  return [
    tube(wall, [0, bottom, 0], [0, top, 0], radius, radius, sides),
    tube(roof, [0, top, 0], [0, peak, 0], radius + 0.5, 0.25, sides),
  ];
}

/** A square bell tower round (0, 0): brick, a belfry of arched openings, a pointed roof. */
export function campanile(
  o: {
    readonly wall: string;
    readonly stone: string;
    readonly dark: string;
    readonly roof: string;
  },
  width: number,
  height: number,
  spire: number,
): Solid[] {
  const half = width / 2;
  const belfry = height - width * 1.5;
  const square: [number, number][] = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ];
  const openings = [0, 1, 2, 3].flatMap((k) =>
    moved(
      [-0.24, 0.24].map((u) =>
        archPanel(o.dark, [u * width, belfry + 0.6, half + 0.06], width * 0.3, width * 0.65),
      ),
      [0, 0, 0],
      (k * Math.PI) / 2,
    ),
  );
  return [
    prism(o.wall, square, 0, height),
    ...[0.35, 0.6].map((f) => box(o.stone, [0, belfry * f, 0], [width + 0.3, 0.35, width + 0.3])),
    ...[belfry, height].map((y) => box(o.stone, [0, y, 0], [width + 0.7, 0.6, width + 0.7])),
    ...openings,
    tube(o.roof, [0, height + 0.3, 0], [0, height + spire, 0], width * 0.62, 0.15, 8),
  ];
}
