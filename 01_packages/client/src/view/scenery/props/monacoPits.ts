import { laneBesideTrack, type Track, type TrackSample, type Vec2 } from '@altf1/shared';
import { facing, type Place, type PropSet } from './kit';
import { box, moved, prism, sheet, sign, steps, tube, type P3, type Solid } from './solids';

// Monaco's pits, after the FIA's plan of 2024 and photographs (01_docs/pitlane.md#monaco): between
// the start straight and the lane, their backs to the straight, open towards the harbour. Red
// tarmac, a grey apron before the doors, two rows of yellow dashes, a walkway along the guard rail.

/** The garages' row: a unit every box (m along the lane), its depth and its walls' height. */
const UNIT = { pitch: 20, depth: 9.6, ground: 3.3, top: 7.4 } as const;
/** From the lane's edge to the garages' fronts (m). */
const FRONT = 0.7;
/** The row's ends past the first and the last box (m): race control before, a tower after. */
export const GARAGES = { before: 60, after: 54 } as const;

/** The two rows of dashes marking the fast lane: across from the lane's middle, and along it (m). */
const FAST_LANE = { at: [-0.6, 2.2], dash: 2, gap: 1.6, width: 0.17 } as const;
/** The walkway behind the harbour's guard rail, across from the lane's middle (m). */
const WALKWAY = { from: 0.5, to: 3, foot: -4.5 } as const;
/** Painted flat things lie this far over the tarmac (m). */
const PAINT = 0.034;

/** The boards over the garages: text, its colour, the board's. The teams' in the order of their boxes. */
const BOARDS: readonly (readonly [text: string, ink: string, board: string])[] = [
  ['MERCEDES', '#00d2be', '#101214'],
  ['FERRARI', '#fff200', '#c40000'],
  ['RED BULL', '#ffffff', '#1b2a6b'],
  ['McLAREN', '#151515', '#ff8000'],
  ['POLIMI', '#ffffff', '#1d4f9c'],
  ['ALTF1 RACING', '#ffffff', '#1a1c20'],
  ['MONTE-CARLO', '#c8102e', '#f4f4f2'],
  ['GRAND PRIX', '#ffffff', '#0e5a3c'],
];

/** The lane's sample `distance` m along it. */
const sampleAt = (lane: Track, distance: number): TrackSample =>
  lane.samples.find((s) => s.distance >= distance) ?? lane.samples[lane.samples.length - 1]!;

/** A point `out` m to the lane's right of `s`, `up` m over it and `ahead` m on, in the world. */
const over = (s: TrackSample, out: number, up: number, ahead = 0): P3 => [
  s.position.x + s.normal.x * out + s.tangent.x * ahead,
  s.height + up,
  s.position.z + s.normal.z * out + s.tangent.z * ahead,
];

/** The garages' front `distance` m along the lane: x runs with the cars, z towards the harbour. */
function frontAt(lane: Track, distance: number): Place {
  const s = sampleAt(lane, distance);
  const out = -(s.halfWidth + FRONT);
  const [x, , z] = over(s, out, 0, distance - s.distance);
  const at: Vec2 = { x, z };
  return { at, yaw: facing(s.normal.x, s.normal.z), level: s.height };
}

/** The world's own frame. */
const WORLD: Place = { at: { x: 0, z: 0 }, yaw: 0, level: 0 };

/** One team's garage, its front at z = 0: doors open under the team's board, glass boxes over them. */
function garage([text, ink, board]: (typeof BOARDS)[number], mirrored: boolean): Solid[] {
  const { depth: d, ground: g, top } = UNIT;
  const w = UNIT.pitch / 2 + 0.02;
  const k = mirrored ? -1 : 1;
  /** Between the half leaning out over the lane, all glass, and the balcony's. */
  const [glass, balcony] = [-k * (w / 2), k * (w / 2)];
  const deck = g + 0.95;
  return [
    // The ground floor: its floor, sides and back, pillars between three doors, lamps.
    box('garageFloor', [0, 0.03, -d / 2], [2 * w, 0.06, d]),
    ...[-w, w].map((x) => box('cabin', [x, top / 2, -d / 2], [0.24, top, d])),
    box('cabin', [0, top / 2, -d + 0.12], [2 * w, top, 0.24]),
    ...[-w / 3, w / 3].map((x) => box('steelGrey', [x, g / 2, -0.2], [0.3, g, 0.3])),
    ...[-w * 0.66, 0, w * 0.66].map((x) =>
      box('stripLamp', [x, g - 0.08, -d * 0.45], [0.35, 0.06, d * 0.7]),
    ),
    // Tool cabinets along the back.
    ...steps(4, -w * 0.7, w * 0.7).map((x, i) =>
      box(i % 2 ? 'darkSteel' : 'steelGrey', [x, 0.75, -d + 1], [2, 1.5, 0.7]),
    ),
    box('board', [0, g + 0.42, 0.02], [2 * w, 0.95, 0.16]),
    sign(text, [0, g + 0.42, 0.12], [w * 1.95, 0.9], [ink, board]),
    box('cabin', [0, deck, -d / 2 + 0.1], [2 * w, 0.18, d + 0.2]),
    // The glass box, leaning out over the lane, in its dark frame.
    sheet('pitGlass', [
      [
        [glass - w / 2, deck + 0.1, 0.25],
        [glass + w / 2, deck + 0.1, 0.25],
      ],
      [
        [glass - w / 2, top, 1.2],
        [glass + w / 2, top, 1.2],
      ],
    ]),
    ...steps(4, glass - w / 2 + 0.06, glass + w / 2 - 0.06).map((x) =>
      tube('darkSteel', [x, deck + 0.05, 0.29], [x, top, 1.24], 0.07, 0.07, 4),
    ),
    ...[-1, 1].map((e) =>
      sheet('cabin', [
        [
          [glass + (e * w) / 2, deck, -1.6],
          [glass + (e * w) / 2, deck, 0.25],
        ],
        [
          [glass + (e * w) / 2, top, -1.6],
          [glass + (e * w) / 2, top, 1.2],
        ],
      ]),
    ),
    // The balcony: a glazed front set back, a chequered edge, a rail with the Grand Prix's name.
    box('pitGlass', [balcony, (deck + top) / 2, -1.6], [w - 0.1, top - deck, 0.12]),
    box('white', [balcony, deck - 0.02, 0.6], [w, 0.3, 1.1]),
    ...steps(15, -w / 2 + 0.3, w / 2 - 0.3).map((x, i) =>
      box('chequer', [balcony + x, deck + (i % 2 ? 0.055 : -0.095), 1.16], [w / 16, 0.15, 0.02]),
    ),
    box('rail', [balcony, deck + 0.68, 1.1], [w, 1.05, 0.06]),
    sign(
      mirrored ? 'MONACO' : 'GRAND PRIX DE MONACO',
      [balcony, deck + 0.68, 1.15],
      [w * 0.96, 0.8],
      ['#ffffff', '#14254f'],
    ),
    // The red awning over it, the red edge of the white roof.
    sheet('awning', [
      [
        [balcony - w / 2, top + 0.12, -1.7],
        [balcony + w / 2, top + 0.12, -1.7],
      ],
      [
        [balcony - w / 2, top - 0.25, 1.5],
        [balcony + w / 2, top - 0.25, 1.5],
      ],
    ]),
    box('roof', [0, top + 0.12, -d / 2 - 0.5], [2 * w + 0.2, 0.22, d - 0.7]),
    box('awning', [glass, top + 0.08, 0.3], [w + 0.1, 0.16, 2]),
    box('steelGrey', [w * 0.3, top + 0.6, -d * 0.7], [2.4, 0.8, 1.6]),
  ];
}

/** Race control: two storeys, a dark band with its windows, shutters below, stairs outside. */
function raceControl(): Solid[] {
  const [w, d, top] = [14.6, UNIT.depth, 7];
  return [
    box('cabin', [0, top / 2, -d / 2], [2 * w, top, d]),
    box('bandGrey', [0, 5.1, 0.02], [2 * w - 0.2, 1.6, 0.1]),
    ...steps(5, -w * 0.8, w * 0.8).map((x) => box('pitGlass', [x, 5.1, 0.09], [2.6, 1.15, 0.06])),
    ...steps(3, -w * 0.72, w * 0.72).map((x) => box('steelGrey', [x, 1.5, 0.05], [5.4, 3, 0.08])),
    box('board', [0, 3.55, 0.04], [2 * w - 0.2, 0.75, 0.1]),
    sign('RACE CONTROL', [0, 3.55, 0.11], [w, 0.7], ['#f2c14e', '#14254f']),
    box('roof', [0, top + 0.1, -d / 2], [2 * w + 0.3, 0.2, d + 0.3]),
    box('awning', [0, top + 0.05, 0.12], [2 * w + 0.3, 0.2, 0.12]),
    ...stairs([w - 4.6, 0, 0.36], 3.6),
  ];
}

/** Outside stairs of galvanised steel up to `height`, against a front. */
function stairs([x, y, z]: P3, height: number): Solid[] {
  const treads = Math.round(height / 0.24);
  return [
    ...steps(treads, 0, 1).map((f) =>
      box('steel', [x + f * 4.2, y + f * height, z], [0.3, 0.04, 0.6]),
    ),
    tube('steel', [x, y + 1, z + 0.32], [x + 4.2, y + height + 1, z + 0.32], 0.025, 0.025, 6),
    tube('steel', [x, y, z + 0.32], [x + 4.2, y + height, z + 0.32], 0.05, 0.05, 4),
  ];
}

/** The round tower past the garages: its balconies white, their rails red and white. */
function tower(): Solid[] {
  const ring = (r: number): [number, number][] =>
    steps(27, 0, (27 / 28) * 2 * Math.PI).map((a) => [Math.cos(a) * r, Math.sin(a) * r]);
  const levels = [3.6, 6.8, 10];
  return [
    prism('cabin', ring(2.7), 0, 13.2, 'roof'),
    ...levels.flatMap((y, i) => [
      prism('pitGlass', ring(2.78), y + 0.9, y + 2.6),
      prism('white', ring(4), y - 0.3, y, 'white'),
      ...ring(3.95).map(([x, z], k): Solid => {
        const a = (k / 28) * 2 * Math.PI;
        return box(k % 2 ? 'awning' : 'white', [x, y + 0.5, z], [0.05, 0.95, 0.9], { yaw: -a });
      }),
      ...(i === levels.length - 1 ? [prism('awning', ring(4.1), 13.2, 13.5, 'roof')] : []),
    ]),
  ];
}

/** A lamp post of the quay: two arms over the lane. */
const lampPost: readonly Solid[] = [
  tube('steelGrey', [0, 0, 0], [0, 9.5, 0], 0.09, 0.06, 8),
  ...[-1, 1].flatMap((k) => [
    tube('steelGrey', [0, 9.3, 0], [0, 9.8, k * 1.7], 0.035, 0.035, 6),
    box('steelGrey', [0, 9.82, k * 1.9], [0.24, 0.08, 0.7]),
  ]),
];

/** A gantry over the lane, facing the cars coming in: a board on two posts. */
function gantry(half: number, text: string, [ink, board]: readonly [string, string]): Solid[] {
  return [
    ...[-1, 1].flatMap((k) => [
      tube('darkSteel', [k * (half + 0.4), 0, -0.4], [k * (half + 0.4), 7.4, -0.4], 0.12, 0.12, 6),
      tube('darkSteel', [k * (half + 0.4), 0, 0.4], [k * (half + 0.4), 7.4, 0.4], 0.12, 0.12, 6),
    ]),
    box('darkSteel', [0, 6.5, 0], [2 * half + 1.1, 1.9, 0.9]),
    sign(text, [0, 6.5, 0.47], [2 * half + 0.9, 1.8], [ink, board]),
    sign(text, [0, 6.5, -0.47], [2 * half + 0.9, 1.8], [ink, board], { yaw: Math.PI }),
  ];
}

/** The gantry's place: the lane's middle, facing back along it. */
function acrossLane(lane: Track, distance: number): Place & { readonly half: number } {
  const s = sampleAt(lane, distance);
  return {
    at: s.position,
    yaw: facing(-s.tangent.x, -s.tangent.z),
    level: s.height,
    half: s.halfWidth,
  };
}

/** The lane's paint and the ground along it, laid on its own heights. */
function laneSurfaces(track: Track, lane: Track, from: number, to: number): Solid[] {
  const { from: start, to: end } = lane.branch!;
  /** A flat strip between two distances from the lane's middle, over the samples `along` picks. */
  const strip = (
    finish: string,
    along: readonly TrackSample[],
    a: (s: TrackSample) => number,
    b: (s: TrackSample) => number,
    up = PAINT,
  ): Solid[] =>
    along.length > 1
      ? [sheet(finish, [along.map((s) => over(s, a(s), up)), along.map((s) => over(s, b(s), up))])]
      : [];
  const between = (a: number, b: number): TrackSample[] =>
    lane.samples.filter((s) => s.distance >= a && s.distance <= b);
  const row = between(from, to);

  // Its solid lines, only where its own edges are off the track.
  const lines = [-1, 1].flatMap((k) => {
    const runs: TrackSample[][] = [[]];
    for (const s of between(start, end)) {
      const [a, b] = laneBesideTrack(track, lane, s);
      const off = b - a > 1 && (k > 0 ? b : -a) >= s.halfWidth;
      if (off) runs[runs.length - 1]!.push(s);
      else if (runs[runs.length - 1]!.length > 0) runs.push([]);
    }
    return runs.flatMap((run) =>
      strip(
        'yellow',
        run,
        (s) => k * (s.halfWidth - 0.4),
        (s) => k * (s.halfWidth - 0.2),
      ),
    );
  });

  const dashes = steps(
    Math.floor((to - from) / (FAST_LANE.dash + FAST_LANE.gap)) - 1,
    from + 4,
    to - 4,
  ).flatMap((d) => {
    const s = sampleAt(lane, d);
    const yaw = facing(s.tangent.x, s.tangent.z);
    return FAST_LANE.at.map((out) =>
      box(
        'yellow',
        over(s, out, PAINT - 0.004, d - s.distance),
        [FAST_LANE.width, 0.01, FAST_LANE.dash],
        { yaw },
      ),
    );
  });

  // Behind the harbour's guard rail: a red walkway on the quay's edge, its low wall.
  const quay = between(from - 10, to + 20);
  const [near, far] = [
    (s: TrackSample) => s.halfWidth + WALKWAY.from,
    (s: TrackSample) => s.halfWidth + WALKWAY.to,
  ];
  return [
    ...strip(
      'apron',
      row,
      (s) => -(s.halfWidth + FRONT),
      (s) => -(s.halfWidth - 1.3),
      PAINT - 0.01,
    ),
    ...lines,
    ...dashes,
    ...strip('walkway', quay, near, far, 0.12),
    sheet('terrace', [
      quay.map((s) => over(s, far(s), WALKWAY.foot)),
      quay.map((s) => over(s, far(s), 1)),
      quay.map((s) => over(s, far(s) + 0.25, 1)),
      quay.map((s) => over(s, far(s) + 0.25, WALKWAY.foot)),
    ]),
    sheet('terrace', [
      quay.map((s) => over(s, near(s), -0.6)),
      quay.map((s) => over(s, near(s), 0.12)),
    ]),
  ];
}

/** The chequered line over the lane past the end of its limit. */
function chequeredLine(half: number): Solid[] {
  const squares = Math.floor((2 * half - 1) / 0.5);
  const reach = (squares - 1) / 4;
  return steps(squares - 1, -reach, reach).flatMap((x, i) =>
    [0, 1].map((k) =>
      box((i + k) % 2 ? 'chequer' : 'white', [x, PAINT - 0.004, k * 0.5], [0.5, 0.01, 0.5]),
    ),
  );
}

/** Monaco's pits on `set`, along the lane of `track` (built with it). */
export function addPits(set: PropSet, track: Track): void {
  const lane = track.routes.find((road) => road.pit)!;
  const boxes = [...lane.pitRules!.boxes].sort((a, b) => a - b);
  const [first, last] = [boxes[0]!, boxes[boxes.length - 1]!];
  const [from, to] = [first - GARAGES.before, last + GARAGES.after];
  const deep = -UNIT.depth - 0.6;

  set.put(WORLD, laneSurfaces(track, lane, from, to));
  set.put(frontAt(lane, first - 45), raceControl(), [30, deep, 1]);
  set.put(frontAt(lane, first - 20), garage(['SCRUTINEERING', '#ffffff', '#14254f'], false), [
    UNIT.pitch,
    deep,
    1.5,
  ]);
  // Evenly along the row: the boxes themselves are where the lane's samples are.
  steps(boxes.length - 1, first, last).forEach((d, i) =>
    set.put(frontAt(lane, d), garage(BOARDS[i % BOARDS.length]!, i % 2 === 1), [
      UNIT.pitch,
      deep,
      1.5,
    ]),
  );
  // Past the stairs between the last two: the television's.
  set.put(frontAt(lane, last + 13.5), stairs([-2.4, 0, -2], 3.9), [7, deep, 1]);
  set.put(frontAt(lane, last + 27), garage(['TV COMPOUND', '#ffffff', '#1a1c20'], false), [
    UNIT.pitch,
    deep,
    1.5,
  ]);
  const end = frontAt(lane, last + 45);
  set.put(end, moved(tower(), [0, 0, -4.6]), [9, -9, 0]);

  const entry = acrossLane(lane, first - 64);
  set.put(entry, gantry(entry.half, 'GRAND PRIX DE MONACO', ['#ffffff', '#101214']));
  const middle = acrossLane(lane, last + 13.5);
  set.put(middle, gantry(middle.half, 'MONTE-CARLO', ['#ffffff', '#0e5a3c']));
  const exit = acrossLane(lane, lane.pitRules!.limitTo + 2);
  set.put(exit, chequeredLine(exit.half));
  for (const d of steps(6, from + 6, to)) {
    const s = sampleAt(lane, d);
    const out = s.halfWidth + WALKWAY.to - 0.35;
    set.put(
      {
        at: { x: s.position.x + s.normal.x * out, z: s.position.z + s.normal.z * out },
        yaw: facing(s.normal.x, s.normal.z),
        level: s.height + 0.12,
      },
      lampPost,
    );
  }
}
