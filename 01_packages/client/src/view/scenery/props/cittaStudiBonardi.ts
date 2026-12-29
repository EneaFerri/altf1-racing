import { runoffAt, vec2, type Track, type TrackSample, type Vec2 } from '@altf1/shared';
import { CITTA_STUDI_LAND } from '../../themes/cittaStudiLand';
import { CITTA_STUDI_DIP, CITTA_STUDI_PLACES } from '../../themes/cittaStudiLayout';
import { landGroundHeight, overSunken, withSunken } from '../ground';
import { clearance } from '../placement';
import { band, block, corners, grown, modern, outline, solar, type Rect } from './cittaStudiCampus';
import { facing } from './kit';
import { alongWalls, windowRows } from './masonry';
import { box, moved, prism, sheet, sign, steps, tube, type P3, type Solid } from './solids';

/**
 * Città Studi's way under Via Bonardi: the ramp beside Building 2, the tunnel to the Trifoglio, its
 * court with the buildings round it (11 to 16), the street over it with its trams. In world
 * coordinates; y from the street's level or, down there, from the court's. Pure.
 * See 01_docs/cittaStudi.md.
 */

const land = landGroundHeight(CITTA_STUDI_LAND, []);
/** Città Studi's ground: the streets', and the court's and the ramps' at the sunken road's level. */
export const cittaStudiGround = withSunken(land, CITTA_STUDI_DIP);
/** The streets' ground, over the tunnel and the court too. */
export const cittaStudiStreets = (track: Track): ((p: Vec2) => number) =>
  land(overSunken(track, CITTA_STUDI_DIP));

const P = CITTA_STUDI_PLACES;

/** The tunnel under Via Bonardi: between these z (m), its ceiling over the road. */
const TUNNEL = { south: -246.4, north: -279.6, ceiling: 4.35 } as const;
/** The deck over it reaches this far either side, over the ground's slopes (its x, m). */
const DECK = { west: -300, east: -264 } as const;
/** The court's north wall and its east and west ends (m). */
const COURT = { north: -369.5, west: -327, east: -211.7, south: TUNNEL.north } as const;

/** The two levels (m): the street over the tunnel, the road in the court. */
export function levels(track: Track): { readonly street: number; readonly court: number } {
  const down = track.samples.filter(({ distance }) => {
    const at = distance / track.length;
    return at >= CITTA_STUDI_DIP.from && at <= CITTA_STUDI_DIP.to;
  });
  return {
    street: cittaStudiStreets(track)(vec2(-283, -263)),
    court: Math.min(...down.map((s) => s.height)),
  };
}

/** The lap's samples in the tunnel with their indices, and one more right at each of its mouths. */
function inTunnel(track: Track): { readonly s: TrackSample; readonly i: number }[] {
  const down = track.samples
    .map((s, i) => ({ s, i }))
    .filter(({ s: { distance, position } }) => {
      const at = distance / track.length;
      return (
        at > CITTA_STUDI_DIP.from && at < CITTA_STUDI_DIP.to && Math.abs(position.x + 283) < 12
      );
    });
  /** The lap where it crosses `z`, between two samples. */
  const mouth = (z: number): { s: TrackSample; i: number } => {
    const k = down.findIndex((b, n) => n > 0 && b.s.position.z <= z);
    const [a, b] = [down[k - 1]!, down[k]!];
    const f = (a.s.position.z - z) / (a.s.position.z - b.s.position.z);
    const x = a.s.position.x + (b.s.position.x - a.s.position.x) * f;
    return { s: { ...a.s, position: vec2(x, z) }, i: a.i };
  };
  const { south, north } = TUNNEL;
  return [
    mouth(south),
    ...down.filter(({ s: { position } }) => position.z < south && position.z > north),
    mouth(north),
  ];
}

/**
 * The tunnel, y from the court: white walls and ceiling, square pillars along them (one row down its
 * middle in reality), neon lamps, a floor of stone slabs beside the road; its two mouths, the
 * street's edge and its railing over them.
 */
export function tunnel(track: Track, up: number): Solid[] {
  const { ceiling, south, north } = TUNNEL;
  const inside = inTunnel(track);
  const line = inside.map(({ s }) => s);
  const wall = (s: TrackSample, k: 1 | -1): number => {
    const { i } = inside.find((q) => q.s === s)!;
    return k * (s.halfWidth + runoffAt(track, k === 1 ? 'right' : 'left', i));
  };
  const at = (s: TrackSample, out: number, y: number): P3 => [
    s.position.x + s.normal.x * out,
    y,
    s.position.z + s.normal.z * out,
  ];
  const strip = (
    finish: string,
    ...edges: readonly ((s: TrackSample) => readonly [out: number, y: number])[]
  ): Solid =>
    sheet(
      finish,
      edges.map((edge) => line.map((s) => at(s, ...edge(s)))),
    );
  const [first, last] = [line[0]!, line[line.length - 1]!];
  /** The mouth at `s` and `z`: a beam over it, the walls either side of it, the railing on top. */
  const mouth = (s: TrackSample, z: number, [west, east]: readonly [number, number]): Solid[] => {
    const xs = [at(s, wall(s, -1) - 0.1, 0)[0], at(s, wall(s, 1) + 0.1, 0)[0]].sort(
      (a, b) => a - b,
    );
    const [l, r] = [xs[0]!, xs[1]!];
    return [
      box('concrete', [(west + east) / 2, (ceiling + up) / 2, z], [east - west, up - ceiling, 0.7]),
      box('concrete', [(west + l) / 2, up / 2, z], [l - west, up, 0.7]),
      box('concrete', [(r + east) / 2, up / 2, z], [east - r, up, 0.7]),
      box('stonePale', [(west + east) / 2, up + 0.08, z], [east - west + 0.3, 0.16, 1]),
      ...railing([west, z], [east, z], up + 0.16),
    ];
  };
  return [
    strip(
      'tunnelWhite',
      (s) => [wall(s, -1) - 0.95, 0],
      (s) => [wall(s, -1) - 0.95, ceiling],
      (s) => [wall(s, 1) + 0.95, ceiling],
      (s) => [wall(s, 1) + 0.95, 0],
    ),
    ...([1, -1] as const).flatMap((k) => [
      strip(
        'courtStone',
        (s) => [wall(s, k) + k * 0.05, 0.12],
        (s) => [wall(s, k) + k * 0.95, 0.12],
      ),
      ...line
        .filter((_, i) => i % 2 === 0)
        .map((s) =>
          box('tunnelPillar', at(s, wall(s, k) + k * 0.6, ceiling / 2), [0.55, ceiling, 0.55], {
            yaw: facing(s.tangent.x, s.tangent.z),
          }),
        ),
      ...line.slice(1, -1).map((s) =>
        box('neon', at(s, k * 1.9, ceiling - 0.06), [0.16, 0.08, 1.25], {
          yaw: facing(s.tangent.x, s.tangent.z),
        }),
      ),
    ]),
    ...mouth(first, south, [-289.5, -270]),
    ...mouth(last, north, [-292.6, -279]),
    // What it joins, over its two mouths.
    sign(
      'TRIFOGLIO',
      [first.position.x, (ceiling + up) / 2 - 0.04, south + 0.55],
      [4.4, 0.46],
      ['#ffffff', '#102c53'],
    ),
    sign(
      'EDIFICIO 2',
      [last.position.x, (ceiling + up) / 2 - 0.04, north - 0.55],
      [4.4, 0.46],
      ['#ffffff', '#102c53'],
      { yaw: Math.PI },
    ),
  ];
}

/** A steel railing from `a` to `b` ([x, z]), its foot at `y`: a glass pane behind thin uprights. */
function railing(a: readonly [number, number], b: readonly [number, number], y: number): Solid[] {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return moved(
    [
      box('railGlass', [0, 0.55, 0], [length, 0.95, 0.03]),
      box('steelGrey', [0, 1.1, 0], [length, 0.06, 0.08]),
      ...steps(Math.max(1, Math.round(length / 1.6)), -length / 2, length / 2).map((x) =>
        box('steelGrey', [x, 0.55, 0], [0.06, 1.1, 0.1]),
      ),
    ],
    [(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2],
    Math.atan2(-(b[1] - a[1]), b[0] - a[0]),
  );
}

/** Via Bonardi across, from the campus's side: the bands of its real section (z, m), their finish. */
const SECTION = [
  [-246.2, -251.2, 'pavement'],
  [-251.2, -256.4, 'streetAsphalt'],
  [-256.4, -267.9, 'tramBed'],
  [-267.9, -272, 'streetAsphalt'],
  [-272, TUNNEL.north, 'stonePale'],
] as const;
/** Its tram tracks (OSM; z, m), their gauge, and where the street ends at Via Ponzio (x, m). */
const TRACKS = [-261, -264.9] as const;
const GAUGE = 1.445;
const PONZIO = -139;

/**
 * Via Bonardi's own street over the tunnel, laid on the ground from the circuit's barrier to Via
 * Ponzio, y absolute: pavements, the two carriageways, the trams' own strip between its trees, rails.
 */
export function street(track: Track): Solid[] {
  const ground = cittaStudiStreets(track);
  /** West as far as the circuit's own stretch of the street lets it. */
  const westOf = (z: number): number => {
    let x: number = DECK.west;
    while (x > -385 && clearance(track, vec2(x - 1, z)) > 0.5) x -= 1;
    return x;
  };
  const lay = (finish: string, z0: number, z1: number, up: number): Solid => {
    const west = Math.max(westOf(z0), westOf(z1));
    const along = steps(Math.ceil((PONZIO - west) / 4), west, PONZIO);
    return sheet(
      finish,
      [z0, z1].map((z) => along.map((x): P3 => [x, ground(vec2(x, z)) + up, z])),
    );
  };
  return [
    ...SECTION.map(([z0, z1, finish]) => lay(finish, z0, z1, 0.05)),
    // Kerbstones between them.
    ...SECTION.slice(1).map(([z]) => lay('stonePale', z - 0.12, z + 0.12, 0.09)),
    ...TRACKS.flatMap((z) =>
      [-1, 1].map((k) => lay('rail', z + (k * GAUGE) / 2 - 0.05, z + (k * GAUGE) / 2 + 0.05, 0.09)),
    ),
  ];
}

/** The court's floor of big pale slabs, y absolute: on the ground, up to the circuit's barrier. */
export function courtFloor(track: Track): Solid[] {
  const ground = cittaStudiGround(track);
  const { north, west, east, south } = COURT;
  const rows = steps(Math.round((south - north) / 3), south, north).map((z) => {
    let x: number = east;
    while (x > west && clearance(track, vec2(x - 0.5, z)) > 0.15) x -= 0.5;
    return steps(30, east, x).map((u): P3 => [u, ground(vec2(u, z)) + 0.05, z]);
  });
  return [sheet('courtStone', rows)];
}

/** The walls that hold the streets up round the court, y from the court, a railing on them. */
export function courtWalls(up: number): Solid[] {
  const { north, west, south } = COURT;
  const wall = (rect: Rect): Solid[] => [
    block('concrete', rect, -0.5, up),
    block('stonePale', rect, up, up + 0.15, 0.12),
  ];
  return [
    ...wall([west, north - 0.4, -222.4, north]),
    ...railing([west, north - 0.2], [-222.4, north - 0.2], up + 0.15),
    ...wall([-279, south, -221.8, south + 0.4]),
    ...railing([-279, south + 0.2], [-221.8, south + 0.2], up + 0.15),
    // Benches of pale stone among the trees.
    ...(
      [
        [-262, -326],
        [-254, -314],
        [-244, -326],
        [-238, -311],
        [-309, -329],
        [-305, -333],
      ] as const
    ).flatMap(([x, z]) => [
      box('stonePale', [x, 0.45, z], [2.6, 0.18, 0.7]),
      box('stonePale', [x, 0.2, z], [1.6, 0.4, 0.45]),
    ]),
  ];
}

/**
 * The Acquario by the ramp (2021), y from the court: a glazed front from the ramp to its terrace on
 * the campus's level, a railing round it; the footbridge from Building 2 and the covered way of
 * Building 4 across the ramp.
 */
export function acquario(up: number): Solid[] {
  const ring: Outlined = [
    [-275.85, -235.6],
    [-275.85, -190],
    [-275.2, -177],
    [-274, -171.5],
    [-272.6, -168.9],
    [-267.8, -168.9],
    [-267.8, -235.6],
  ];
  const terrace = up + 0.9;
  const deck = (rect: Rect, foot: number, top: number): Solid[] => [
    block('steelGrey', rect, foot, top - 0.1),
    block('stonePale', rect, top - 0.1, top),
  ];
  const [west, east, roof] = [-286.8, -266.5, up + 3.6];
  return [
    prism('labGlass', ring, -0.6, terrace - 0.75, 'roofPale'),
    band('concretePale', ring, terrace - 0.75, terrace, 0.08),
    prism('stonePale', ring, terrace, terrace + 0.03),
    ...alongWalls(ring, 1.5, () => [
      box('steelGrey', [0, terrace / 2 - 0.6, 0.08], [0.08, terrace - 0.6, 0.18]),
    ]),
    ...ring.slice(0, 4).flatMap((a, i) => railing(a, ring[i + 1]!, terrace + 0.02)),
    // The footbridge, its railings.
    ...deck([west, -236.2, -276, -233.9], terrace - 0.42, terrace + 0.02),
    ...[-236.2, -233.9].flatMap((z) => railing([west, z], [-276, z], terrace + 0.02)),
    // The covered way: a thin roof over the ramp on dark columns.
    block('steelBlack', [west, -189.8, east, -185.6], roof - 0.3, roof),
    block('glassRoof', [west, -190.1, east, -185.3], roof, roof + 0.06),
    ...[-189.5, -185.9].map((z) =>
      tube('steelBlack', [-268.6, terrace, z], [-268.6, roof, z], 0.1, 0.1, 10),
    ),
  ];
}

/** Steel fins standing out from the walls of `rect`, one every `gap` m. */
const fins = (finish: string, rect: Rect, y0: number, y1: number, gap: number): Solid[] =>
  alongWalls(corners(rect), gap, () => [
    box(finish, [0, (y0 + y1) / 2, 0.32], [0.09, y1 - y0, 0.3]),
  ]);

/**
 * Building 16A, "Labora" (2021): one glazed floor in the court behind grey steel fins that rise past
 * its pale terrace, level with the street; the canopies of solar glass at its ends, one over the road.
 */
export function labora(up: number): Solid[] {
  const rect: Rect = [-279.2, -297.6, -235.8, -282.6];
  const [w, n, e, s] = rect;
  /** A canopy on its round columns; `posts`: their x. */
  const canopy = ([cw, cn, ce, cs]: Rect, posts: readonly number[]): Solid[] => [
    block('solarGlass', [cw, cn, ce, cs], up - 0.12, up - 0.04),
    ...steps(4, cn, cs).map((z) =>
      block('steelGrey', [cw, z - 0.1, ce, z + 0.1], up - 0.38, up - 0.12),
    ),
    ...steps(3, cw, ce).map((x) =>
      block('steelGrey', [x - 0.06, cn, x + 0.06, cs], up - 0.3, up - 0.12),
    ),
    ...posts.flatMap((x) =>
      [cn + 0.7, (cn + cs) / 2, cs - 0.7].map((z) =>
        tube('steelGrey', [x, 0, z], [x, up - 0.4, z], 0.14, 0.14, 12),
      ),
    ),
  ];
  return [
    block('labGlass', rect, 0, up - 0.65),
    block('labFloor', [w + 0.6, n + 0.6, e - 0.6, s - 0.6], 0.02, 0.06),
    block('concretePale', rect, up - 0.65, up - 0.05, 0.25),
    block('stonePale', rect, up - 0.05, up + 0.02, 0.2),
    ...fins('steelGrey', rect, 0.1, up + 1.15, 1.1),
    ...corners(rect).flatMap((a, i, ring) => railing(a, ring[(i + 1) % 4]!, up + 0.02)),
    // Its doors, the board beside them.
    block('steelBlack', [-262, n - 0.4, -259.4, n], 0, 2.7),
    box('board', [-258.6, 1.35, n - 0.5], [0.7, 2.7, 0.25]),
    box('concretePale', [-257.8, 1.35, n - 0.5], [0.7, 2.7, 0.25]),
    sign('16A', [-258.6, 2.2, n - 0.65], [0.6, 0.5], ['#ffffff', '#8d99a3'], { yaw: Math.PI }),
    sign('LABORA', [-268, up - 0.35, n - 0.27], [4.4, 0.42], ['#3c4146', '#cfccc4'], {
      yaw: Math.PI,
    }),
    // Birches in their beds on the terrace.
    ...[-272, -243].flatMap((x) => [
      block('concretePale', [x - 3, -296.6, x + 3, -294.2], up, up + 0.55),
      block('hedge', [x - 2.8, -296.4, x + 2.8, -294.4], up + 0.55, up + 0.8),
    ]),
    // The one over the road hangs on Building 12's wall on its far side.
    ...canopy([-290.4, -297.6, -279.4, -281.8], [-279.65]),
    ...canopy([-235.6, -298.2, -227.2, -282.8], [-227.8]),
  ];
}

/** Building 12: a tower of dark red-brown clinker, its windows in white frames, from the court up. */
export function building12(): Solid[] {
  const ring = outline(P.ed12);
  const floors = steps(8, 1.4, 28.6);
  return [
    prism('clinkerRed', ring, -0.5, 32, 'roofGrey'),
    band('white', ring, 32, 32.6, 0.12),
    prism('roofGrey', grown(ring, -0.4), 32.6, 32.62),
    ...floors.map((y) => band('white', ring, y - 0.75, y - 0.55, 0.07)),
    ...alongWalls(ring, 2.5, () =>
      floors.flatMap((y): Solid[] => [
        box('white', [0, y + 0.8, 0.05], [1.75, 1.9, 0.12]),
        box('pane', [-0.02, y + 0.8, 0.09], [1.5, 1.6, 0.1]),
        box('white', [0, y + 0.8, 0.13], [0.08, 1.6, 0.06]),
      ]),
    ),
    block('clinkerRed', [-308, -292, -299, -284], 32, 35),
  ];
}

/**
 * Building 11 (Viganò, 1985): bands of pale panels and ribbon windows round big white roof terraces,
 * its black steel stairs, orange details; its walls down to the ramp.
 */
export function building11(): Solid[] {
  const ring = outline(P.ed11);
  const floors = [-3, 1.1, 5.2];
  const top = 9;
  return [
    prism('panelGrey', ring, -5.8, top, 'roofPale'),
    ...floors.flatMap((y) => [
      band('ribbon', ring, y, y + 1.9, 0.04),
      band('orange', ring, y - 0.16, y - 0.04, 0.09),
    ]),
    band('roofPale', ring, top - 0.2, top + 0.7, 0.12),
    ...solar([-341, -345, -326, -301], top + 0.6),
    // The terrace's steel masts, a star of ties on each.
    ...steps(3, -371, -347).flatMap((x) =>
      steps(4, -357, -314).flatMap((z) => [
        tube('steelGrey', [x, top, z], [x, top + 4, z], 0.12, 0.08, 6),
        ...[0, 1, 2].map((k) => {
          const a = (k * Math.PI) / 3;
          const [dx, dz] = [Math.cos(a) * 1.9, Math.sin(a) * 1.9];
          const y = top + 3.5;
          return tube('steelGrey', [x - dx, y, z - dz], [x + dx, y, z + dz], 0.05, 0.05, 4);
        }),
      ]),
    ),
    // Stairs down its side by the ramp.
    ...[-1, 0, 1].flatMap((k) => [
      box('steelBlack', [-322.6, 1.2 + k * 3.8, -337.8], [2.2, 0.16, 7.4]),
      box('steelBlack', [-321.6, 1.8 + k * 3.8, -337.8], [0.06, 1.1, 7.4]),
    ]),
  ];
}

/** A long hexagonal window in its white frame, facing +z, its middle at `y`. */
const hexagon = (y: number, wide: number, tall: number): Solid[] =>
  (
    [
      ['white', 0, 0.05],
      ['pane', 0.17, 0.09],
    ] as const
  ).map(([finish, inset, z]) => {
    const [w, h] = [wide / 2 - inset, tall / 2 - inset];
    const cut = h * 0.62;
    return sheet(
      finish,
      ([-1, 0, 1] as const).map((k): P3[] => [
        [-w + Math.abs(k) * cut, y + k * h, z],
        [w - Math.abs(k) * cut, y + k * h, z],
      ]),
    );
  });

/**
 * Building 13, the Trifoglio (Ponti, 1961–64): a white atrium in the middle, three lobes of dark
 * clinker rising outwards on a base of pale plaster, long hexagonal windows, big pale eaves.
 */
export function trifoglio(): Solid[] {
  const atrium: Outlined = [
    [-291.1, -329.9],
    [-272.7, -325.9],
    [-272.6, -324.3],
    [-252.5, -321],
    [-245.3, -335.4],
    [-254, -335.4],
    [-255, -352.4],
    [-272.8, -349],
    [-272.9, -343],
    [-291.2, -342.5],
  ];
  /** A lobe on `points` (the near end first and last), its eaves from `low` to `high` along (dx, dz). */
  const lobe = (points: Outlined, [dx, dz]: readonly [number, number]): Solid[] => {
    const along = points.map(([x, z]) => x * dx + z * dz);
    const [a, b] = [Math.min(...along), Math.max(...along)];
    const eaves = (x: number, z: number): number => 9 + (5.6 * (x * dx + z * dz - a)) / (b - a);
    const out = grownBy(points, 0.9);
    const edge = (r: Outlined, up: number): P3[] =>
      [...r, r[0]!].map(([x, z]) => [x, eaves(x, z) + up, z]);
    const flat = (r: Outlined, y: number): P3[] => [...r, r[0]!].map(([x, z]) => [x, y, z]);
    return [
      sheet('clinkerDark', [flat(points, 4), edge(points, 0)]),
      sheet('plasterPale', [flat(points, 4), flat(points, -0.4)]),
      sheet('eavesPale', [edge(points, 0), edge(out, 0.1), edge(out, 0.55)]),
      fan('roofPale', out, (x, z) => eaves(x, z) + 0.55),
      ...points.flatMap(([x, z], i) => {
        const [bx, bz] = points[(i + 1) % points.length]!;
        const length = Math.hypot(bx - x, bz - z);
        // Not on the side towards the atrium.
        const middle = ((x + bx) / 2) * dx + ((z + bz) / 2) * dz;
        if (length < 5 || middle < a + (b - a) * 0.12) return [];
        const mean = eaves((x + bx) / 2, (z + bz) / 2);
        const [nx, nz] = outwards(points, [x, z], [bx, bz]);
        return moved(
          [
            ...(length > 9 ? [-0.27, 0.27] : [0]).flatMap((u) => [
              ...moved(hexagon(5.9, Math.min(4.4, length * 0.42), 1.35), [u * length, 0, 0]),
              ...(mean > 11
                ? moved(hexagon(9.3, Math.min(3.6, length * 0.34), 1.2), [u * length, 0, 0])
                : []),
            ]),
          ],
          [(x + bx) / 2, 0, (z + bz) / 2],
          Math.atan2(nx, nz),
        );
      }),
    ];
  };
  return [
    prism('atrium', atrium, -0.4, 7.4, 'roofPale'),
    band('white', atrium, 3.5, 3.9, 0.08),
    band('eavesPale', atrium, 7.4, 7.9, 0.5),
    // Towards the ramp and Building 12.
    ...lobe(
      [
        [-272.6, -326],
        [-272.6, -308.9],
        [-284.7, -307],
        [-287.8, -308.8],
        [-295.6, -313.4],
        [-295.3, -316.4],
        [-291.4, -329],
      ],
      [-0.2, 0.98],
    ),
    // Towards the swimming pool.
    ...lobe(
      [
        [-291.4, -343],
        [-296.2, -356],
        [-296.5, -359.3],
        [-285.6, -365.4],
        [-273, -363.7],
        [-272.9, -343],
      ],
      [-0.2, -0.98],
    ),
    // Towards the Nave.
    ...lobe(
      [
        [-254, -335.5],
        [-232, -335.6],
        [-230.2, -348.3],
        [-236.7, -359.8],
        [-255, -352.6],
      ],
      [0.96, -0.28],
    ),
    // White stairs outside, up to the atrium.
    ...steps(6).map((f, i) =>
      box('white', [-262 - 0.4 * i, 0.2 + f * 2.6, -319.6], [0.42, 0.16, 2.4]),
    ),
    box('white', [-265.4, 1.6, -319.6], [2.2, 3.2, 2.4]),
  ];
}

type Outlined = readonly (readonly [number, number])[];

/** The way out of an outline at its side from `a` to `b` (unit). */
function outwards(
  ring: Outlined,
  a: readonly [number, number],
  b: readonly [number, number],
): readonly [number, number] {
  const middle = ring.reduce(([x, z], p) => [x + p[0] / ring.length, z + p[1] / ring.length], [
    0, 0,
  ] as [number, number]);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const n = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length] as const;
  const k = Math.sign((a[0] - middle[0]) * n[0] + (a[1] - middle[1]) * n[1]) || 1;
  return [n[0] * k, n[1] * k];
}

const grownBy = (ring: Outlined, by: number): [number, number][] => {
  const [cx, cz] = [
    ring.reduce((sum, p) => sum + p[0], 0) / ring.length,
    ring.reduce((sum, p) => sum + p[1], 0) / ring.length,
  ];
  return ring.map(([x, z]) => {
    const r = Math.hypot(x - cx, z - cz) || 1;
    return [x + ((x - cx) / r) * by, z + ((z - cz) / r) * by];
  });
};

/** A surface over a convex outline, `at` high at each of its points: strips from side to side. */
function fan(finish: string, ring: Outlined, at: (x: number, z: number) => number): Solid {
  const n = ring.length;
  const point = ([x, z]: readonly [number, number]): P3 => [x, at(x, z), z];
  const rows = Array.from({ length: Math.ceil(n / 2) }, (_, i): P3[] => {
    const [a, b] = [point(ring[i]!), point(ring[n - 1 - i]!)];
    // The last of an odd number stands alone: a side without length has no normal.
    return i === n - 1 - i ? [a, [b[0] + 0.02, b[1], b[2] + 0.02]] : [a, b];
  });
  return sheet(finish, rows);
}

/** Building 16B (2021): a glazed ground floor, four white floors set back behind tall white fins. */
export function building16B(): Solid[] {
  const rect: Rect = [-315.3, -365, -300, -337];
  const inner: Rect = [rect[0] + 1.6, rect[1] + 1.6, rect[2] - 1.6, rect[3] - 1.6];
  return [
    block('labGlass', inner, 0, 3.6),
    block('ribbon', inner, 3.6, 15),
    ...steps(3, 3.6, 14.6).flatMap((y) => [
      block('white', rect, y, y + 0.5),
      block('steelGrey', rect, y - 0.15, y, 0.05),
    ]),
    ...fins('white', rect, 3.4, 16.4, 1),
    block('panelWhite', [rect[0], rect[1], rect[0] + 0.3, rect[3]], 3.6, 15),
    ...solar([rect[0] + 2, -355, rect[2] - 2, -339], 15),
    block('panelWhite', [rect[0] + 3, rect[1] + 1.5, rect[2] - 3, -357], 15.1, 18),
  ];
}

/** Building 14, the Nave (Ponti, 1965): nine floors of pale grey clinker with small square windows. */
export function nave(): Solid[] {
  const ring = outline(P.nave);
  const floors = steps(8, 6.5, 33);
  return [
    prism('clinkerPale', ring, -0.5, 37, 'roofGrey'),
    band('concretePale', ring, 4.6, 5.2, 0.12),
    ...windowRows({ frame: 'frame', glass: 'pane' }, ring, floors, 3, [1.5, 1.35]),
    band('concretePale', ring, 37, 37.7, 0.15),
    block('panelGrey', [-200, -341, -158, -330], 37, 40.4),
    prism('clinkerPale', outline(P.nave14A), -0.5, 9.4, 'roofGrey'),
    prism('clinkerPale', outline(P.nave14B), -0.5, 9.4, 'roofGrey'),
  ];
}

/** Buildings 15 and 16C on Via Bonardi, y from the street: low, the second a terrace up its steps. */
export const onTheStreet = (): Solid[] => [
  ...modern('clinkerPale', [-172, -314, -148.8, -301.4], 11, { sills: [1.2, 4.7, 8.2] }),
  ...modern('clinkerPale', [-172, -290, -139, -278.2], 8, { sills: [1.2, 4.7] }),
  block('ribbon', [-162, -301.4, -148.8, -290], -1, 7),
  block('concretePale', [-198, -316, -178.4, -280], -1, 1),
  ...[0, 1, 2, 3].map((k) =>
    block('stonePale', [-198.2 - k * 0.45, -316, -178.4, -280], -1, 0.95 - k * 0.24),
  ),
  ...[-308, -300, -292].map((z) => block('concretePale', [-195, z - 1, -192.6, z + 1], 1, 1.6)),
];
