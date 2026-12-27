import { runoffAt, type Track, type TrackSample } from '@altf1/shared';
import type { TunnelSpan } from '../tunnel';
import { across, beside, facing, sampleAt, type Place, type PropSet } from './kit';
import { box, prism, sheet, sign, steps, tube, type P3, type Solid } from './solids';

// Monaco's tunnel, after photographs (01_docs/themes.md#monaco): in under the Fairmont's blank
// corner; tiles across from the sea, two rows of lamps, warm and white in turn, along the edges of a
// low ceiling; a walkway and columns open to the sea; out under a beam against the rock.

/** The ceiling over the road, and the roof the buildings stand on (m). */
const CEILING = 5;
const ROOF = 8;
/** From the barrier to the inner walls, the walkway beyond them on the sea's side (m). */
const WALL_GAP = 0.3;
const WALKWAY = 2.8;
/** The road's samples from one column to the next (2 m each); the lamps' spacing (m). */
const BAY = 3;
const LAMP_EVERY = 3;

const WORLD: Place = { at: { x: 0, z: 0 }, yaw: 0, level: 0 };

/** The lap's samples of the tunnel, a bay apart, both its mouths among them. */
function baysOf(track: Track, { from, to }: TunnelSpan): TrackSample[] {
  const inside = track.samples.filter(
    (s) => s.distance >= from * track.length && s.distance <= to * track.length,
  );
  return inside.filter((_, i) => i % BAY === 0 || i === inside.length - 1);
}

/** The tunnel `span` of `track`: `sea` the side its gallery is open to. */
function structure(track: Track, span: TunnelSpan): Solid[] {
  const { side: seaSide, from: open, to: closed } = span.gallery!;
  const sea = seaSide === 'right' ? 1 : -1;
  const bays = baysOf(track, span);
  /** The inner wall on the sea's side (1) or the land's (-1), as an offset from the road's middle. */
  const wall = (s: TrackSample, k: 1 | -1): number => {
    const side = (k === 1) === (seaSide === 'right') ? 'right' : 'left';
    return k * sea * (s.halfWidth + runoffAt(track, side, track.samples.indexOf(s)) + WALL_GAP);
  };
  const outer = (s: TrackSample): number => wall(s, 1) + sea * WALKWAY;
  const point = (s: TrackSample, out: number, up: number): P3 => [
    s.position.x + s.normal.x * out,
    s.height + up,
    s.position.z + s.normal.z * out,
  ];
  const strip = (
    finish: string,
    along: readonly TrackSample[],
    ...edges: readonly ((s: TrackSample) => readonly [out: number, up: number])[]
  ): Solid =>
    sheet(
      finish,
      edges.map((edge) => along.map((s) => point(s, ...edge(s)))),
    );
  const inGallery = (s: TrackSample): boolean =>
    s.distance >= open * track.length && s.distance <= closed * track.length;
  const gallery = bays.filter(inGallery);
  const first = bays.indexOf(gallery[0]!);
  const last = bays.indexOf(gallery[gallery.length - 1]!);
  const ends = [bays.slice(0, first + 1), bays.slice(last)];

  const lamps = steps(
    Math.floor(((span.to - span.from) * track.length) / LAMP_EVERY) - 1,
    span.from * track.length + 1,
    span.to * track.length - 1,
  ).flatMap((d, i) => {
    const s = sampleAt(track, d / track.length);
    const ahead = d - s.distance;
    const yaw = facing(s.tangent.x, s.tangent.z);
    return ([1, -1] as const).map((k) => {
      const [x, y, z] = point(s, wall(s, k) - Math.sign(wall(s, k)) * 0.75, CEILING - 0.2);
      return box(
        i % 2 ? 'lampWhite' : 'lampWarm',
        [x + s.tangent.x * ahead, y, z + s.tangent.z * ahead],
        [0.38, 0.12, 1.15],
        { yaw },
      );
    });
  });

  return [
    // The ceiling, the beams of its edges over the lamps, and the roof.
    strip(
      'tunnelCeiling',
      bays,
      (s) => [wall(s, -1), CEILING],
      (s) => [wall(s, 1), CEILING],
      (s) => [outer(s), CEILING - 0.35],
    ),
    strip(
      'tunnelStone',
      bays,
      (s) => [outer(s), CEILING - 0.35],
      (s) => [outer(s) + sea * 0.5, CEILING - 0.35],
      (s) => [outer(s) + sea * 0.5, ROOF],
      (s) => [wall(s, -1) - sea * 1.2, ROOF],
      (s) => [wall(s, -1) - sea * 1.2, 0],
    ),
    // Tiled across from the sea, over a dark skirting.
    strip(
      'tunnelTiles',
      bays,
      (s) => [wall(s, -1), 0.4],
      (s) => [wall(s, -1), CEILING],
    ),
    strip(
      'tunnelSkirt',
      bays,
      (s) => [wall(s, -1) + sea * 0.04, 0],
      (s) => [wall(s, -1) + sea * 0.04, 0.42],
    ),
    // Solid by the mouths.
    ...ends.flatMap((along) => [
      strip(
        'tunnelStone',
        along,
        (s) => [wall(s, 1), 0],
        (s) => [wall(s, 1), CEILING],
      ),
      strip(
        'tunnelStone',
        along,
        (s) => [outer(s) + sea * 0.5, 0],
        (s) => [outer(s) + sea * 0.5, CEILING],
      ),
    ]),
    // The gallery: a low wall by the road, the walkway behind it, a parapet and columns on the sea.
    strip(
      'tunnelStone',
      gallery,
      (s) => [wall(s, 1), 0],
      (s) => [wall(s, 1), 1.05],
      (s) => [wall(s, 1) + sea * 0.3, 1.05],
      (s) => [wall(s, 1) + sea * 0.3, 0.2],
      (s) => [outer(s), 0.2],
      (s) => [outer(s), 1],
      (s) => [outer(s) + sea * 0.3, 1],
      (s) => [outer(s) + sea * 0.3, -6],
    ),
    ...gallery.map((s) =>
      box('tunnelStone', point(s, outer(s) + sea * 0.15, CEILING / 2), [0.7, CEILING, 0.7], {
        yaw: facing(s.tangent.x, s.tangent.z),
      }),
    ),
    ...lamps,
  ];
}

/**
 * The way in (x across the road, z back towards the cars): the Fairmont's blank corner over a low
 * mouth, its terraces on the sea's side, a round stair and a white sail of a wall on the land's.
 */
function entrance(half: number): Solid[] {
  const top = 18.8;
  const right = half + 1.2;
  /** The white wall beside the road, rising to the hotel like a sail. */
  const sail = steps(10).map((f): readonly [z: number, height: number] => [
    20 * (1 - f) + 0.4,
    1.1 + 11 * Math.sin((f * Math.PI) / 2),
  ]);
  return [
    prism(
      'fairmont',
      [
        [-half - 3.4, -4],
        [right + 3, -4],
        [right + 3, 0.2],
        [-half + 1, 0.6],
        [-half - 3.4, -1.4],
      ],
      CEILING,
      top,
      'white',
    ),
    // Its foot either side of the mouth.
    box('fairmont', [-half - 1.7, CEILING / 2, -2], [2.6, CEILING, 3.6]),
    box('fairmont', [right + 1.6, CEILING / 2, -2], [2.8, CEILING, 3.6]),
    box('darkSteel', [0, CEILING + 0.12, 0.62], [2 * half, 0.24, 0.12]),
    sign('MONTE-CARLO', [1.2, 14.6, 0.62], [7.4, 3.4], ['#ffffff', '#1f6f9e']),
    // Terraces towards the sea, glass before them.
    ...[8.2, 11.6, 15].flatMap((y) => [
      box('white', [-half - 5.4, y, -4.5], [4.4, 0.3, 7]),
      box('terraceGlass', [-half - 5.4, y + 0.7, -1.05], [4.3, 1, 0.06]),
      box('windowGlass', [-half - 5.2, y + 1.7, -5.4], [4, 3, 0.2]),
    ]),
    // The round stair: its drum, a white band winding up round it.
    tube('white', [right + 4.4, 0, 1.6], [right + 4.4, 5.6, 1.6], 2.3, 2.3, 24),
    sheet(
      'white',
      [0, 1.1].map((up) =>
        steps(20).map((f): P3 => {
          const a = -0.6 + f * 4.6;
          return [right + 4.4 + Math.cos(a) * 2.7, 5.6 + f * 3.6 + up, 1.6 + Math.sin(a) * 2.7];
        }),
      ),
    ),
    sheet('white', [
      sail.map(([z]): P3 => [right + 0.9, 0, z]),
      sail.map(([z, h]): P3 => [right + 0.9 + h * 0.1, h * 0.6, z]),
      sail.map(([z, h]): P3 => [right + 0.9 + h * 0.3, h, z]),
    ]),
  ];
}

/** The way out, seen looking back (z ahead along the lap): a beam with its board, the rock beside. */
function exit(half: number): Solid[] {
  return [
    box('fairmont', [0, CEILING + 1.4, -0.4], [2 * half + 6.4, 2.8, 1.6]),
    sign(
      'GRAND PRIX DE MONACO',
      [0, CEILING + 1.4, 0.44],
      [2 * half - 0.6, 2.1],
      ['#ffd21f', '#23262e'],
    ),
  ];
}

/** Monaco's tunnel on `set`. */
export function addTunnel(set: PropSet, track: Track, span: TunnelSpan): void {
  set.put(WORLD, structure(track, span));
  // The hotel's corner reaches a little further out than the road's roof.
  const way = across(track, span.from - 3.4 / track.length);
  set.put(way, entrance(way.half), [2 * way.half + 26, -8, 22]);
  // Blue hoardings along the sea before it.
  const hoardings = steps(9, span.from - 0.026, span.from - 0.003);
  for (const at of hoardings) {
    set.put(beside(track, at, 'left', 1), [
      box('hoarding', [0, 1.5, 0], [8.9, 3, 0.08]),
      box('steelGrey', [4.45, 1.55, -0.1], [0.12, 3.1, 0.12]),
    ]);
  }
  const out = across(track, span.to);
  set.put({ ...out, yaw: out.yaw + Math.PI }, exit(out.half));
  // The rock and the old stone wall on the land's side past it.
  for (const [i, at] of steps(5, span.to + 0.001, span.to + 0.0085).entries()) {
    const height = 8.5 - i * 0.9;
    set.put(beside(track, at, 'right', 0.9), [
      box('stone', [0, height / 2 - 0.5, -0.6], [5.6, height + 1, 1.2]),
      box('white', [0, height + 0.08, -0.6], [5.7, 0.16, 1.4]),
    ]);
  }

  // On the tiles: boards, and the doors of the hotel's garages.
  const onWall = 0.24;
  for (const [at, text, ink, board] of [
    [0.4585, 'MONTE-CARLO', '#ffffff', '#b3121d'],
    [0.4705, 'GRAND PRIX', '#ffd21f', '#23262e'],
    [0.4935, 'ALTF1 RACING', '#ffffff', '#16181c'],
    [0.5215, 'MONACO', '#ffffff', '#b3121d'],
  ] as const) {
    set.put(beside(track, at, 'right', onWall), [
      sign(text, [0, 2.7, 0], [13, 2], [ink, board]),
      box('steelGrey', [0, 2.7, -0.03], [13.2, 2.2, 0.04]),
    ]);
  }
  for (const at of [0.4645, 0.4815, 0.509]) {
    set.put(beside(track, at, 'right', onWall), [
      box('tunnelStone', [0, 2.1, -0.04], [8.4, 4.2, 0.1]),
      box('doorway', [0, 1.75, 0.02], [6.6, 3.5, 0.06]),
      sign('P', [3.9, 3.1, 0.05], [0.8, 0.8], ['#ffffff', '#1d5fae']),
      ...[-3.6, 3.6].map((x) => box('orange', [x, 0.6, 0.06], [0.3, 1.2, 0.12])),
    ]);
  }
}
