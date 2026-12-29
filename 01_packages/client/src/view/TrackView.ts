import * as THREE from 'three';
import {
  boxSpot,
  dot,
  GRID_SLOTS,
  gridSlot,
  headingOf,
  type KerbKind,
  laneBesideTrack,
  laneSurfaceHeight,
  locateOnTrack,
  PIT_PARAMS,
  type Pose,
  roadOf,
  runoffBandSpan,
  sub,
  surfaceHeight,
  toWorld,
  type RunoffKind,
  type Track,
  TRACK_RULES,
  type TrackSample,
  type TrackSide,
  vec2,
  type Vec2,
  widestRunoffAt,
} from '@altf1/shared';
import { createSectorBoardTexture } from './pixelTexture';
import { cutRibbon, ribbon, type Band, type Cuts } from './ribbon';
import { surfaceMaterial, type Surface } from './textures/surface';
import {
  armcoSurface,
  asphaltSurface,
  chainFenceSurface,
  checkerSurface,
  concreteSurface,
  gravelSurface,
  kerbSurface,
  tyreWallSurface,
  whiteArmcoSurface,
} from './textures/track';
import type { TrackTheme, WallStyle } from './themes/theme';

// Heights above the grass, stacked to avoid z-fighting between overlapping layers.
/** The run-off's surfaces, the ground lying under them. */
const Y_RUNOFF = 0.005;
const Y_ASPHALT = 0.02;
const Y_EDGE_LINE = 0.025;
const Y_KERB = 0.03;
/** A wet track's puddles: above the edge lines (never on a kerb), under the painted lines across. */
export const Y_PUDDLE = 0.028;
const Y_START_LINE = 0.035;
const Y_SECTOR_LINE = 0.035;
const Y_GRID_BOX = 0.035;
const Y_HIGH_KERB = 0.12;
const WALL_HEIGHT = 1;
/** A tyre wall's repeat along it (four stacks). */
const TYRE_REPEAT = 3;
/** Concrete wall with a chain-link fence on top (grandstand stretches). */
const CONCRETE_HEIGHT = 1.1;
const CHAIN_HEIGHT = 2.2;
const CONCRETE_REPEAT = 3;
const CHAIN_REPEAT = 2;
/** Guard rail (armco): a steel beam on posts, see-through below and above it. */
const ARMCO_HEIGHT = 1.2;
const ARMCO_REPEAT = 2.5;
/** Street circuit (Monaco): a tall catch fence on top of the guard rail. */
const CATCH_FENCE_HEIGHT = 3.3;

/** Metres covered by one texture repeat along the track (as the macOS app's). */
const ASPHALT_TILE = 8; // also across: the asphalt is textured in world metres, so it keeps its grain
const GRAVEL_REPEAT = 5;
/** Painted white line just inside each asphalt edge (m). */
const EDGE_LINE_WIDTH = 0.4;
/** A real run-off's last band runs this far under the wall (m). */
const UNDER_WALL = 0.3;
/** How far inside its own band of the image a swooping mural's colour is taken (m of the image). */
const SWEPT_INSET = 0.5;

/** Sector gantry: posts just behind the walls, a board across the whole track. */
const GANTRY_HEIGHT = 6;
const BOARD_HEIGHT = 1.6;
/** Length of one board tile (m): the 16×8 texture keeps square pixels. */
const BOARD_TILE = BOARD_HEIGHT * 2;
const POST_SIZE = 0.4;
/** The start line's chequer along the track (m): two rows of squares. */
const START_LINE_DEPTH = 2;
/** Painted line across the asphalt at sector starts (m, along the track). */
const SECTOR_LINE_DEPTH = 0.6;

/**
 * Grid box, in the car's frame from its slot (m): the front line just ahead of the nose (the body
 * reaches ~2.8 m forward), as wide as the car with a margin, ticks running back along its sides.
 */
const GRID_BOX_FRONT = 3.3;
const GRID_BOX_WIDTH = 3.2;
const GRID_BOX_TICK = 2;
/** Width of the painted lines (m). */
const GRID_LINE = 0.3;

const SIDES: readonly TrackSide[] = ['left', 'right'];
const sign = (side: TrackSide): number => (side === 'right' ? 1 : -1);

const textured = (surface: Surface, color = '#ffffff'): THREE.MeshLambertMaterial =>
  surfaceMaterial(surface, { color, side: THREE.DoubleSide });

/** A barrier with see-through gaps (a guard rail's, a fence's). */
const cutout = (surface: Surface): THREE.MeshLambertMaterial =>
  surfaceMaterial(surface, { side: THREE.DoubleSide, alphaTest: 0.5 });

/** The circuit's meshes, and the materials the weather darkens when wet (`SceneView.setWeather`). */
export interface TrackViewObjects {
  readonly object: THREE.Group;
  /** Asphalt, kerbs and painted lines. */
  readonly road: readonly THREE.MeshLambertMaterial[];
  /** Gravel and the run-off's grass. */
  readonly ground: readonly THREE.MeshLambertMaterial[];
}

/**
 * Builds the circuit's meshes from the same compiled `Track` the simulation uses,
 * so what you see is exactly what the physics feels. Width varies per sample.
 * Colours, textures and wall styles come from the track's `theme`. With branches, each road is
 * drawn too, and kerbs, lines and gravel only where the physics puts them on that road (not across
 * the mouth of another road at a fork).
 */
export function createTrackView(track: Track, theme: TrackTheme): TrackViewObjects {
  const group = new THREE.Group();
  const materials = {
    asphalt: textured(asphaltSurface(), theme.asphalt),
    line: new THREE.MeshLambertMaterial({ color: '#e8e8e8', side: THREE.DoubleSide }),
    lowKerb: textured(kerbSurface(theme.kerb.colors)),
    highKerb: textured(kerbSurface(['#f5c400', '#151515'])),
    kerbs: (theme.kerb.stretches ?? []).map(({ colors }) => textured(kerbSurface(colors))),
    gravel: textured(gravelSurface()),
    verge: textured(theme.ground.surface(), theme.ground.tint),
    ...(theme.runoff && { paint: textured(theme.runoff.surface(), theme.runoff.tint) }),
    murals: (theme.murals ?? []).map((mural) => textured(mural.surface())),
    ...(theme.pitLane && { lane: textured(asphaltSurface(theme.pitLane.floor)) }),
  };
  group.add(...createRoad(track, track, -1, () => true, theme, materials));
  // A pit lane with a look of its own is drawn in every mode, not only in the Grand Prix.
  const drivable = track.routes.some((road) => road.pit);
  const whole = drivable || !theme.pitLane ? track : theme.pitLane.track();
  whole.routes.forEach((road, route) => {
    const { from, to } = road.branch!;
    const onBranch = (i: number): boolean => {
      const d = road.samples[i]!.distance;
      return d >= from && d <= to;
    };
    // The pit lane is drawn only beside the track: on its asphalt it is the track.
    const n = road.samples.length;
    const beside = road.pit
      ? road.samples.map((s, i) =>
          onBranch(i) || onBranch((i - 1 + n) % n) ? laneBesideTrack(whole, road, s) : NOTHING,
        )
      : undefined;
    const shown = (i: number): boolean => {
      const [a, b] = beside?.[i] ?? NOTHING;
      return b > a;
    };
    const include = (i: number): boolean =>
      onBranch(i) && (!beside || shown(i) || shown((i + 1) % n));
    group.add(...createRoad(whole, road, route, include, theme, materials, beside));
  });
  group.add(
    ...createWalls(track, theme.wallStyle(track)),
    createStartLine(track),
    ...createSectorGantries(track),
  );
  if (theme.gridBoxes) group.add(createGridBoxes(track));
  const pitLane = whole.routes.find((road) => road.pit);
  if (pitLane) group.add(createPitMarkings(whole, pitLane));
  const { asphalt, line, lowKerb, highKerb, kerbs, gravel, verge, paint, murals, lane } = materials;
  return {
    object: group,
    road: [asphalt, line, lowKerb, highKerb, ...kerbs, ...(lane ? [lane] : [])],
    ground: [gravel, verge, ...(paint ? [paint] : []), ...murals],
  };
}

/** A pit box's painted frame: this long and wide (m), lines this thick. */
const PIT_BOX = { length: 6.5, width: 3.2, line: 0.25 } as const;

/** Flat quads (each four corners, in order) painted on the road in `color`, at `y` above it. */
function paintedQuads(
  track: Track,
  quads: readonly Vec2[][],
  color: string,
  y: number,
): THREE.Mesh {
  const positions: number[] = [];
  for (const corners of quads) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      positions.push(corners[i]!.x, roadHeight(track, corners[i]!) + y, corners[i]!.z);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
}

/** A rectangle from `from` to `to` ahead and `left` to `right` across (m, in a pose's frame). */
function rectangle(
  position: Vec2,
  heading: number,
  from: number,
  to: number,
  left: number,
  right: number,
): Vec2[] {
  return [
    toWorld(position, heading, from, left),
    toWorld(position, heading, from, right),
    toWorld(position, heading, to, right),
    toWorld(position, heading, to, left),
  ];
}

/** The pit lane's markings: a white frame for each box, and its two limit lines across it. */
function createPitMarkings(track: Track, lane: Track): THREE.Mesh {
  const rules = lane.pitRules!;
  const { length, width, line } = PIT_BOX;
  const quads: Vec2[][] = [];
  rules.boxes.forEach((_, box) => {
    const { position, heading } = boxSpot(lane, box, PIT_PARAMS);
    const [l, w] = [length / 2, width / 2];
    quads.push(
      rectangle(position, heading, -l, l, -w, -w + line),
      rectangle(position, heading, -l, l, w - line, w),
      rectangle(position, heading, l - line, l, -w, w),
      rectangle(position, heading, -l, -l + line, -w, w),
    );
  });
  for (const at of [rules.limitFrom, rules.limitTo]) {
    const s = lane.samples.find((sample) => sample.distance >= at) ?? lane.samples[0]!;
    quads.push(rectangle(s.position, headingOf(s.tangent), -0.3, 0.3, -s.halfWidth, s.halfWidth));
  }
  return paintedQuads(track, quads, '#e8e8e8', Y_GRID_BOX);
}

/** The own pit box, filled in yellow over its frame (`SceneView.markPitBox`). */
export function createOwnBoxMark(track: Track, box: number): THREE.Mesh {
  const lane = track.routes.find((road) => road.pit)!;
  const { position, heading } = boxSpot(lane, box, PIT_PARAMS);
  const { length, width, line } = PIT_BOX;
  const [l, w] = [length / 2 - line, width / 2 - line];
  return paintedQuads(track, [rectangle(position, heading, -l, l, -w, w)], '#f5c518', Y_GRID_BOX);
}

interface RoadMaterials {
  readonly asphalt: THREE.Material;
  readonly line: THREE.Material;
  readonly lowKerb: THREE.Material;
  readonly highKerb: THREE.Material;
  /** The low kerbs' in other colours, one each (`TrackTheme.kerb.stretches`). */
  readonly kerbs: readonly THREE.Material[];
  readonly gravel: THREE.Material;
  /** The run-off's grass, or the ground's sand or paving. */
  readonly verge: THREE.Material;
  /** The painted run-off's (`TrackTheme.runoff`). */
  readonly paint?: THREE.Material;
  /** The murals', one each (`TrackTheme.murals`). */
  readonly murals: readonly THREE.Material[];
  /** The pit lane's own tarmac (`TrackTheme.pitLane`). */
  readonly lane?: THREE.Material;
}

/** An empty strip (`laneBesideTrack`). */
const NOTHING: readonly [number, number] = [0, 0];

/**
 * Asphalt, edge lines, kerbs and run-offs of one road (`route`: -1 = main loop) over the segments
 * `include` picks. A branch's asphalt sits a hair lower, so the main road wins where they overlap;
 * the pit lane's ends at the track's edge (`beside`: what shows of it at each sample), its lines
 * where its own edges do.
 */
function createRoad(
  track: Track,
  road: Track,
  route: number,
  include: (segment: number) => boolean,
  theme: TrackTheme,
  materials: RoadMaterials,
  beside?: readonly (readonly [number, number])[],
): THREE.Mesh[] {
  const height = beside
    ? (s: TrackSample, offset: number): number => laneSurfaceHeight(track, s, offset)
    : surfaceHeight;
  const { fineRoad: fine = false } = theme;
  const meshes: THREE.Mesh[] = [
    ribbon(
      road,
      (s, i) => beside?.[i] ?? [-s.halfWidth, s.halfWidth],
      route < 0 ? Y_ASPHALT : Y_ASPHALT - 0.002,
      (beside && materials.lane) ?? materials.asphalt,
      ASPHALT_TILE,
      { include, metresAcross: ASPHALT_TILE, height, fine: route < 0 && fine },
    ),
  ];
  const { block, colors } = theme.kerb;
  const stretches = route < 0 ? (theme.kerb.stretches ?? []) : [];
  // True when the point `offset` m across sample i belongs to this road for the physics.
  const owns = (i: number, offset: number): boolean => {
    const s = road.samples[i]!;
    const p = vec2(s.position.x + s.normal.x * offset, s.position.z + s.normal.z * offset);
    return locateOnTrack(track, p).route === route;
  };

  for (const side of SIDES) {
    const k = sign(side);
    const info = road.sides[side];
    const kerbMid = (i: number): number =>
      k * (road.samples[i]!.halfWidth + (road.kerbOutset - road.kerbInset) / 2);
    const kerbIs = (kind: KerbKind) => (i: number) =>
      include(i) && info.kerb[i] === kind && owns(i, kerbMid(i));
    /** Low kerb in the colours of stretch `k` (-1: the circuit's own). */
    const colored = (k: number) => (i: number) => {
      const share = road.samples[i]!.distance / road.length;
      const at = stretches.findIndex((p) => p.side === side && share >= p.from && share < p.to);
      return at === k && kerbIs('low')(i);
    };
    const kerbBand: Band = (s) => [
      k * (s.halfWidth - road.kerbInset),
      k * (s.halfWidth + road.kerbOutset),
    ];
    const lineAt = (s: TrackSample): number => s.halfWidth - theme.edgeLineInset;
    /** Whether the pit lane's own edge is off the track at sample `i`. */
    const edgeOut = (i: number): boolean => {
      const [from, to] = beside![i]!;
      const edge = k > 0 ? to : -from;
      return to - from > EDGE_LINE_WIDTH && edge >= road.samples[i]!.halfWidth;
    };
    const lined = (i: number): boolean =>
      beside
        ? edgeOut(i) && edgeOut((i + 1) % road.samples.length)
        : owns(i, k * (lineAt(road.samples[i]!) - 0.2));
    // A pit lane with a look of its own has its lines from the props.
    const painted = beside === undefined || materials.lane === undefined;

    if (info.bands) {
      meshes.push(...createRunoffBands(road, side, include, theme, materials));
    } else {
      // The pit lane's, no run-off beside it: the ground under its walls' feet.
      const footing: Band = (s) => [k * s.halfWidth, k * (s.halfWidth + UNDER_WALL)];
      meshes.push(
        ribbon(road, footing, Y_RUNOFF, materials.verge, theme.ground.tile, {
          include: (i) => include(i) && lined(i),
          metresAcross: theme.ground.tile,
        }),
      );
    }
    meshes.push(
      ribbon(
        road,
        (s) => [k * (lineAt(s) - EDGE_LINE_WIDTH), k * lineAt(s)],
        Y_EDGE_LINE,
        materials.line,
        1,
        { include: (i) => painted && include(i) && lined(i), height },
      ),
      // One repeat = every colour.
      ribbon(road, kerbBand, Y_KERB, materials.lowKerb, block * colors.length, {
        include: colored(-1),
        fine,
      }),
      ...stretches.flatMap((stretch, k) =>
        stretch.side !== side
          ? []
          : [
              ribbon(road, kerbBand, Y_KERB, materials.kerbs[k]!, block * stretch.colors.length, {
                include: colored(k),
                fine,
              }),
            ],
      ),
      ribbon(road, kerbBand, Y_HIGH_KERB, materials.highKerb, 2, { include: kerbIs('high') }),
    );
  }
  return meshes;
}

/**
 * The real run-off on `side` (`TrackSideInfo.bands`): grass, gravel and asphalt just where the
 * physics has them, and the theme's paint by the kerbs and murals only where the run-off is paved.
 */
function createRunoffBands(
  road: Track,
  side: TrackSide,
  include: (segment: number) => boolean,
  theme: TrackTheme,
  materials: RoadMaterials,
): THREE.Mesh[] {
  const k = sign(side);
  const bands = road.sides[side].bands!;
  const { painted = 1, atKerbs, across = 0, toBarrier = false } = theme.runoff ?? {};
  const reach = toBarrier ? Infinity : across;
  const nearKerb = paintedByKerbs(road, side, atKerbs);
  /** The first paved band beside each segment, a mural's; -1: none. */
  const paved = bands.map((list) => list.findIndex((band) => band.kind === 'asphalt'));
  /** The mural beside segment `i`; -1: none. */
  const muralAt = bands.map((_, i) => {
    const share = road.samples[i]!.distance / road.length;
    if (paved[i]! < 0) return -1;
    return (theme.murals ?? []).findIndex(
      (m) => m.side === side && share >= m.from && share < m.to,
    );
  });
  const paint = (i: number): boolean =>
    materials.paint !== undefined &&
    muralAt[i]! < 0 &&
    nearKerb(i) &&
    bands[i]![0]!.kind === 'asphalt';
  /** Band `band` beside the segments that have it; the paint lies in its place, not over it. */
  const strip =
    (band: number): Band =>
    (s, i, segment) => {
      const [from, to] = runoffBandSpan(road, side, segment, band, i);
      const beyond = band === bands[segment]!.length - 1 ? UNDER_WALL : 0;
      const mural = muralAt[segment]! >= 0 && paved[segment] === band;
      const start = mural ? to : band === 0 && paint(segment) ? Math.min(reach, to) : from;
      return [k * (s.halfWidth + start), k * (s.halfWidth + to + beyond)];
    };
  const looks: Record<RunoffKind, { material: THREE.Material; tile: number }> = {
    grass: { material: materials.verge, tile: theme.ground.tile },
    gravel: { material: materials.gravel, tile: GRAVEL_REPEAT },
    asphalt: { material: materials.asphalt, tile: ASPHALT_TILE },
  };
  const meshes: THREE.Mesh[] = [];
  const count = Math.max(...bands.map((list) => list.length));
  for (let band = 0; band < count; band++) {
    for (const [kind, { material, tile }] of Object.entries(looks)) {
      const picked = (i: number): boolean => include(i) && bands[i]![band]?.kind === kind;
      if (!bands.some((_, i) => picked(i))) continue;
      meshes.push(
        ribbon(road, strip(band), Y_RUNOFF, material, tile, {
          include: picked,
          metresAcross: tile,
        }),
      );
    }
  }
  theme.murals?.forEach((mural, k) => {
    if (!muralAt.includes(k)) return;
    const { painted: repeat, across: metresAcross, swept } = mural;
    const material = materials.murals[k]!;
    const drawn = (i: number): boolean => include(i) && muralAt[i] === k;
    const across: Band = (s, i, segment) => {
      const [from, to] = runoffBandSpan(road, side, segment, paved[segment]!, i);
      return [sign(side) * (s.halfWidth + from), sign(side) * (s.halfWidth + to)];
    };
    if (!swept) {
      const look = { include: drawn, metresAcross, fromEdge: true };
      meshes.push(ribbon(road, across, Y_RUNOFF, material, repeat, look));
      return;
    }
    const cuts: Cuts = (s, i, segment) => {
      const [from, to] = across(s, i, segment);
      const reach = Math.abs(to - from);
      // The last segment ends on the line: the lap's end, not its start.
      const share = i < segment ? 1 : s.distance / road.length;
      const edges = swept.edges(share).map((edge) => Math.min(edge, reach));
      // Each band's own two lines, so that its colour never runs into the next one's.
      return swept.image.flatMap((end, band) => {
        const [start, own] = [swept.image[band - 1] ?? 0, edges[band - 1] ?? 0];
        const line = (edge: number, u: number) =>
          [from + sign(side) * edge, u / metresAcross] as const;
        return [line(own, start + SWEPT_INSET), line(edges[band]!, end - SWEPT_INSET)];
      });
    };
    meshes.push(cutRibbon(road, cuts, Y_RUNOFF, material, repeat, { include: drawn }));
  });
  if (materials.paint) {
    const paintBand: Band = (s, i, segment) => {
      const [, to] = runoffBandSpan(road, side, segment, 0, i);
      return [k * s.halfWidth, k * (s.halfWidth + Math.min(reach, to))];
    };
    meshes.push(
      ribbon(road, paintBand, Y_RUNOFF, materials.paint, painted, {
        include: (i) => include(i) && paint(i),
        metresAcross: across,
        fromEdge: true,
      }),
    );
  }
  return meshes;
}

/**
 * Whether the run-off at sample `i` of `side` is painted: everywhere without `reach`, else within
 * `reach` m along the lap of one of that side's kerbs (`TrackTheme.runoff.atKerbs`).
 */
function paintedByKerbs(
  road: Track,
  side: TrackSide,
  reach: number | undefined,
): (i: number) => boolean {
  if (reach === undefined) return () => true;
  const { kerb } = road.sides[side];
  const n = kerb.length;
  const span = Math.round((reach / road.length) * n);
  /** Samples from `i` to the nearest kerb that `way`. */
  const toKerb = (i: number, way: 1 | -1): number => {
    for (let d = 0; d <= span + PAINT_GAP; d++) {
      if (kerb[(((i + d * way) % n) + n) % n] !== 'none') return d;
    }
    return Infinity;
  };
  const painted = kerb.map((_, i) => {
    const [behind, ahead] = [toKerb(i, -1), toKerb(i, 1)];
    return Math.min(behind, ahead) <= span || behind + ahead <= 2 * span + PAINT_GAP;
  });
  return (i) => painted[i]!;
}

/** Painted stretches of run-off closer than this are one (samples). */
const PAINT_GAP = 8;

/** Vertical strips along the track's wall segments, one mesh per style (and layer) in use. */
function createWalls(track: Track, styleOf: (index: number) => WallStyle): THREE.Mesh[] {
  const indices = (style: WallStyle): number[] =>
    track.walls.map((_, i) => i).filter((i) => styleOf(i) === style);
  const meshes: THREE.Mesh[] = [];
  const tyres = indices('tyres');
  if (tyres.length > 0) {
    meshes.push(wallStrip(track, tyres, 0, WALL_HEIGHT, textured(tyreWallSurface()), TYRE_REPEAT));
  }
  const armco = indices('armco');
  if (armco.length > 0) {
    meshes.push(wallStrip(track, armco, 0, ARMCO_HEIGHT, cutout(armcoSurface()), ARMCO_REPEAT));
  }
  const armcoFence = indices('armcoFence');
  if (armcoFence.length > 0) {
    meshes.push(
      wallStrip(track, armcoFence, 0, ARMCO_HEIGHT, cutout(armcoSurface()), ARMCO_REPEAT),
      wallStrip(
        track,
        armcoFence,
        ARMCO_HEIGHT,
        ARMCO_HEIGHT + CATCH_FENCE_HEIGHT,
        cutout(chainFenceSurface()),
        CHAIN_REPEAT,
        CHAIN_REPEAT,
      ),
    );
  }
  const white = indices('whiteArmco');
  if (white.length > 0) {
    meshes.push(
      wallStrip(track, white, 0, ARMCO_HEIGHT, cutout(whiteArmcoSurface()), ARMCO_REPEAT),
    );
  }
  const concrete = indices('concrete');
  if (concrete.length > 0) {
    meshes.push(
      wallStrip(track, concrete, 0, CONCRETE_HEIGHT, textured(concreteSurface()), CONCRETE_REPEAT),
      wallStrip(
        track,
        concrete,
        CONCRETE_HEIGHT,
        CONCRETE_HEIGHT + CHAIN_HEIGHT,
        cutout(chainFenceSurface()),
        CHAIN_REPEAT,
        CHAIN_REPEAT,
      ),
    );
  }
  return meshes;
}

/**
 * Vertical strip from `bottom` to `top` along the wall segments `indices`: one texture tile every
 * `repeat` m along the wall and every `tileHeight` m up it.
 */
function wallStrip(
  track: Track,
  indices: readonly number[],
  bottom: number,
  top: number,
  material: THREE.Material,
  repeat: number,
  tileHeight: number = top - bottom,
): THREE.Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const vTop = (top - bottom) / tileHeight;
  let along = 0;
  for (const i of indices) {
    const wall = track.walls[i]!;
    // Each end at its sample's road height (0 on a flat track), up a banked corner's side.
    const road = roadOf(track, wall.route).samples;
    const footing = (s: TrackSample, p: Vec2): number =>
      surfaceHeight(s, dot(sub(p, s.position), s.normal));
    const hA = footing(road[wall.sample]!, wall.a);
    const hB = footing(road[(wall.sample + 1) % road.length]!, wall.b);
    const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z);
    const u0 = along / repeat;
    const u1 = (along + length) / repeat;
    along += length;
    positions.push(
      wall.a.x,
      hA + bottom,
      wall.a.z,
      wall.b.x,
      hB + bottom,
      wall.b.z,
      wall.a.x,
      hA + top,
      wall.a.z,
      wall.a.x,
      hA + top,
      wall.a.z,
      wall.b.x,
      hB + bottom,
      wall.b.z,
      wall.b.x,
      hB + top,
      wall.b.z,
    );
    uvs.push(u0, 0, u1, 0, u0, vTop, u0, vTop, u1, 0, u1, vTop);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

/** Chequered strip across the track at sample 0: two rows of 1 m squares. */
function createStartLine(track: Track): THREE.Mesh {
  const start = track.samples[0]!;
  const width = start.halfWidth * 2;
  const geometry = new THREE.PlaneGeometry(width, START_LINE_DEPTH);
  // The chequer's texture is shared: its repeat across (eight squares each) goes in the UVs.
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * width) / 8);
  const line = new THREE.Mesh(geometry, surfaceMaterial(checkerSurface()));
  line.rotation.x = -Math.PI / 2;
  // After lying flat the plane's width runs along X; turn it so it spans the track.
  line.rotation.z = Math.atan2(-start.normal.z, start.normal.x);
  line.position.set(
    start.position.x,
    start.height + slopeLift(start, START_LINE_DEPTH) + Y_START_LINE,
    start.position.z,
  );
  return line;
}

/**
 * The starting grid: at every `gridSlot` (where cars spawn) an F1-style box open at the back, a
 * line across in front of the car's nose and a short tick down each side. One mesh for all slots.
 */
function createGridBoxes(track: Track): THREE.Mesh {
  const positions: number[] = [];
  // A painted rectangle from `from` to `to` ahead and `left` to `right` across (m, slot's frame).
  const paint = (pose: Pose, from: number, to: number, left: number, right: number): void => {
    const heading = headingOf(pose.direction);
    const corners = [
      toWorld(pose.position, heading, from, left),
      toWorld(pose.position, heading, from, right),
      toWorld(pose.position, heading, to, right),
      toWorld(pose.position, heading, to, left),
    ];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      positions.push(corners[i]!.x, roadHeight(track, corners[i]!) + Y_GRID_BOX, corners[i]!.z);
    }
  };
  for (let slot = 0; slot < GRID_SLOTS; slot++) {
    const pose = gridSlot(track, slot);
    const front = GRID_BOX_FRONT;
    const half = GRID_BOX_WIDTH / 2;
    paint(pose, front - GRID_LINE, front, -half, half);
    paint(pose, front - GRID_BOX_TICK, front, -half, -half + GRID_LINE);
    paint(pose, front - GRID_BOX_TICK, front, half - GRID_LINE, half);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(
    geometry,
    new THREE.MeshLambertMaterial({ color: '#e8e8e8', side: THREE.DoubleSide }),
  );
}

/**
 * A gantry where each sector starts (S1 on the start line), readable from far away: two posts
 * just behind the walls and a board across the track labelled with the sector, plus a yellow
 * line on the asphalt (the start line already has its chequered one).
 */
function createSectorGantries(track: Track): THREE.Object3D[] {
  const post = new THREE.MeshLambertMaterial({ color: '#2a2a33' });
  const line = new THREE.MeshLambertMaterial({ color: '#f5c518' });
  return Array.from({ length: TRACK_RULES.sectorCount }, (_, sector) => {
    const start = track.sectorStarts[sector]!;
    const sample = nearestSample(track, start);
    const across = Math.atan2(-sample.normal.z, sample.normal.x);
    const wall = widestRunoffAt(track, track.samples.indexOf(sample));
    const reach = sample.halfWidth + wall + POST_SIZE;

    const gantry = new THREE.Group();
    gantry.position.set(sample.position.x, sample.height, sample.position.z);
    gantry.rotation.y = across; // local X now runs across the track

    const texture = createSectorBoardTexture(`S${sector + 1}`);
    texture.repeat.set((reach * 2) / BOARD_TILE, 1);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(reach * 2, BOARD_HEIGHT, 0.3),
      new THREE.MeshLambertMaterial({ map: texture }),
    );
    board.position.y = GANTRY_HEIGHT;
    gantry.add(board);
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(POST_SIZE, GANTRY_HEIGHT, POST_SIZE),
        post,
      );
      pillar.position.set(side * reach, GANTRY_HEIGHT / 2, 0);
      gantry.add(pillar);
    }
    if (sector > 0) {
      const paint = new THREE.Mesh(
        new THREE.PlaneGeometry(sample.halfWidth * 2, SECTOR_LINE_DEPTH),
        line,
      );
      paint.rotation.x = -Math.PI / 2;
      paint.position.y = slopeLift(sample, SECTOR_LINE_DEPTH) + Y_SECTOR_LINE;
      gantry.add(paint);
    }
    return gantry;
  });
}

/** The road's height under `p` (0 on a flat track, which is never located). */
function roadHeight(track: Track, p: { x: number; z: number }): number {
  return track.elevated ? locateOnTrack(track, vec2(p.x, p.z)).height : 0;
}

/** How much a flat paint `depth` m long (along the track) must rise to clear the slope at `sample`. */
function slopeLift(sample: TrackSample, depth: number): number {
  return (Math.abs(sample.grade) * depth) / 2;
}

/** Centreline sample closest to `distance` along the track. */
function nearestSample(track: Track, distance: number): TrackSample {
  let best = track.samples[0]!;
  for (const sample of track.samples) {
    if (Math.abs(sample.distance - distance) < Math.abs(best.distance - distance)) best = sample;
  }
  return best;
}
