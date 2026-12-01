import * as THREE from 'three';
import {
  boxSpot,
  gridSlot,
  GRID_SLOTS,
  headingOf,
  locateOnLoop,
  locateOnTrack,
  PIT_PARAMS,
  roadOf,
  runoffAt,
  toWorld,
  TRACK_RULES,
  vec2,
  type KerbKind,
  type Pose,
  type Track,
  type TrackSample,
  type TrackSide,
  type Vec2,
} from '@altf1/shared';
import {
  createArmcoTexture,
  createChainFenceTexture,
  createCheckerTexture,
  createConcreteTexture,
  createGravelTexture,
  createKerbTexture,
  createSectorBoardTexture,
  createTyreWallTexture,
  createWoodFenceTexture,
} from './pixelTexture';
import { ribbon, type Band } from './ribbon';
import type { TrackTheme, WallStyle } from './themes/theme';

// Heights above the grass, stacked to avoid z-fighting between overlapping layers.
/** Elevated tracks only: the run-off's grass (on a flat one the ground itself shows there). */
const Y_RUNOFF = 0.005;
const Y_GRAVEL = 0.01;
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
/** Wooden fence: two rails on posts, see-through between them. */
const FENCE_HEIGHT = 1.4;
const FENCE_REPEAT = 3;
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

/** Metres covered by one texture repeat along the track. */
const ASPHALT_TILE = 12; // also across: the asphalt is textured in world metres, so pixels stay square
const GRAVEL_REPEAT = 6;
const WALL_REPEAT = 2;
/** Painted white line just inside each asphalt edge (m). */
const EDGE_LINE_WIDTH = 0.4;

/** Sector gantry: posts just behind the walls, a board across the whole track. */
const GANTRY_HEIGHT = 6;
const BOARD_HEIGHT = 1.6;
/** Length of one board tile (m): the 16×8 texture keeps square pixels. */
const BOARD_TILE = BOARD_HEIGHT * 2;
const POST_SIZE = 0.4;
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

const textured = (texture: THREE.Texture, color = '#ffffff'): THREE.MeshLambertMaterial =>
  new THREE.MeshLambertMaterial({ map: texture, color, side: THREE.DoubleSide });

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
    asphalt: textured(theme.asphalt()),
    line: new THREE.MeshLambertMaterial({ color: '#e8e8e8', side: THREE.DoubleSide }),
    lowKerb: textured(createKerbTexture(...theme.kerb.colors)),
    highKerb: textured(createKerbTexture('#f5c400', '#151515')),
    gravel: textured(createGravelTexture()),
    runoff: textured((theme.runoff ?? theme.ground).texture(), (theme.runoff ?? theme.ground).tint),
    // A run-off painted only by the kerbs (Spa's): the ground's grass on the rest.
    ...(theme.runoff?.atKerbs !== undefined && {
      runoffGrass: textured(theme.ground.texture(), theme.ground.tint),
    }),
  };
  group.add(...createRoad(track, track, -1, () => true, theme, materials));
  track.routes.forEach((road, route) => {
    const { from, to } = road.branch!;
    // The pit lane isn't drawn where it lies on the track's asphalt: there it is the track.
    const onTrack = (i: number): boolean => {
      const s = road.samples[i]!;
      const main = locateOnLoop(track, s.position);
      return Math.abs(main.lateral) <= main.halfWidth;
    };
    const onBranch = (i: number): boolean => {
      const d = road.samples[i]!.distance;
      return d >= from && d <= to && !(road.pit && onTrack(i));
    };
    group.add(...createRoad(track, road, route, onBranch, theme, materials));
  });
  group.add(
    ...createWalls(track, theme.wallStyle(track)),
    createStartLine(track),
    ...createSectorGantries(track),
  );
  if (theme.gridBoxes) group.add(createGridBoxes(track));
  const pitLane = track.routes.find((road) => road.pit);
  if (pitLane) group.add(createPitMarkings(track, pitLane));
  const { asphalt, line, lowKerb, highKerb, gravel, runoff, runoffGrass } = materials;
  return {
    object: group,
    road: [asphalt, line, lowKerb, highKerb],
    ground: [gravel, runoff, ...(runoffGrass ? [runoffGrass] : [])],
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
  readonly gravel: THREE.Material;
  readonly runoff: THREE.Material;
  /** The run-off's grass where it isn't painted (`TrackTheme.runoff.atKerbs`). */
  readonly runoffGrass?: THREE.Material;
}

/**
 * Asphalt, edge lines, kerbs and gravel of one road (`route`: -1 = main loop) over the segments
 * `include` picks. A branch's asphalt sits a hair lower, so the main road wins where they overlap.
 */
function createRoad(
  track: Track,
  road: Track,
  route: number,
  include: (segment: number) => boolean,
  theme: TrackTheme,
  materials: RoadMaterials,
): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [
    ribbon(
      road,
      (s) => [-s.halfWidth, s.halfWidth],
      route < 0 ? Y_ASPHALT : Y_ASPHALT - 0.002,
      materials.asphalt,
      ASPHALT_TILE,
      { include, metresAcross: ASPHALT_TILE },
    ),
  ];
  const kerbRepeat = theme.kerb.block * 2; // one texture repeat = two blocks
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
    const kerbBand: Band = (s) => [
      k * (s.halfWidth - road.kerbInset),
      k * (s.halfWidth + road.kerbOutset),
    ];
    const lineAt = (s: TrackSample): number => s.halfWidth - theme.edgeLineInset;

    if (track.elevated || theme.runoff) {
      // The ground lies under the road there (GROUND_DROP): the run-off gets its own grass; so
      // does a circuit whose run-off differs from its ground (Lusail's, painted, on the sand).
      const painted = theme.runoff?.painted;
      const runoffBand: Band = (s, i) => [
        k * s.halfWidth,
        k * (s.halfWidth + runoffAt(road, side, i) + 0.3),
      ];
      const byKerb = paintedByKerbs(road, side, theme.runoff?.atKerbs);
      const across = theme.runoff?.across;
      const paintBand: Band =
        across === undefined
          ? runoffBand
          : (s, i) => [
              k * s.halfWidth,
              k * (s.halfWidth + Math.min(across, runoffAt(road, side, i) + 0.3)),
            ];
      meshes.push(
        ribbon(
          road,
          paintBand,
          Y_RUNOFF,
          materials.runoff,
          painted ?? theme.ground.tile,
          painted
            ? { include: (i) => include(i) && byKerb(i) }
            : { include, metresAcross: theme.ground.tile },
        ),
      );
      if (materials.runoffGrass) {
        meshes.push(
          // Under a strip painted only partly across (`across`), the grass runs on beyond it.
          ribbon(road, runoffBand, Y_RUNOFF - 0.002, materials.runoffGrass, theme.ground.tile, {
            include: (i) => include(i) && (across !== undefined || !byKerb(i)),
            metresAcross: theme.ground.tile,
          }),
        );
      }
    }
    meshes.push(
      ribbon(
        road,
        (s) => [k * (lineAt(s) - EDGE_LINE_WIDTH), k * lineAt(s)],
        Y_EDGE_LINE,
        materials.line,
        1,
        { include: (i) => include(i) && owns(i, k * (lineAt(road.samples[i]!) - 0.2)) },
      ),
      ribbon(
        road,
        (s, i) => [k * s.halfWidth, k * (s.halfWidth + runoffAt(road, side, i) - 0.3)],
        Y_GRAVEL,
        materials.gravel,
        GRAVEL_REPEAT,
        {
          include: (i) =>
            include(i) &&
            info.runoff[i] === 'gravel' &&
            owns(i, k * (road.samples[i]!.halfWidth + runoffAt(road, side, i) / 2)),
        },
      ),
      // A run-off area: paved (`runoffAreas`).
      ribbon(
        road,
        (s, i) => [k * s.halfWidth, k * (s.halfWidth + runoffAt(road, side, i) - 0.3)],
        Y_GRAVEL,
        materials.asphalt,
        ASPHALT_TILE,
        {
          include: (i) => include(i) && info.runoff[i] === 'asphalt',
          metresAcross: ASPHALT_TILE,
        },
      ),
      ribbon(road, kerbBand, Y_KERB, materials.lowKerb, kerbRepeat, { include: kerbIs('low') }),
      ribbon(road, kerbBand, Y_HIGH_KERB, materials.highKerb, 2, { include: kerbIs('high') }),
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
  const painted = kerb.map((_, i) => {
    for (let d = -span; d <= span; d++) if (kerb[(i + d + n) % n] !== 'none') return true;
    return false;
  });
  return (i) => painted[i]!;
}

/** Vertical strips along the track's wall segments, one mesh per style (and layer) in use. */
function createWalls(track: Track, styleOf: (index: number) => WallStyle): THREE.Mesh[] {
  const indices = (style: WallStyle): number[] =>
    track.walls.map((_, i) => i).filter((i) => styleOf(i) === style);
  const cutout = (texture: THREE.Texture): THREE.Material =>
    new THREE.MeshLambertMaterial({ map: texture, side: THREE.DoubleSide, alphaTest: 0.5 });
  const meshes: THREE.Mesh[] = [];
  const tyres = indices('tyres');
  if (tyres.length > 0) {
    meshes.push(
      wallStrip(track, tyres, 0, WALL_HEIGHT, textured(createTyreWallTexture()), WALL_REPEAT),
    );
  }
  const fence = indices('fence');
  if (fence.length > 0) {
    meshes.push(
      wallStrip(track, fence, 0, FENCE_HEIGHT, cutout(createWoodFenceTexture()), FENCE_REPEAT),
    );
  }
  const armco = indices('armco');
  if (armco.length > 0) {
    meshes.push(
      wallStrip(track, armco, 0, ARMCO_HEIGHT, cutout(createArmcoTexture()), ARMCO_REPEAT),
    );
  }
  const armcoFence = indices('armcoFence');
  if (armcoFence.length > 0) {
    meshes.push(
      wallStrip(track, armcoFence, 0, ARMCO_HEIGHT, cutout(createArmcoTexture()), ARMCO_REPEAT),
      wallStrip(
        track,
        armcoFence,
        ARMCO_HEIGHT,
        ARMCO_HEIGHT + CATCH_FENCE_HEIGHT,
        cutout(createChainFenceTexture()),
        CHAIN_REPEAT,
        CHAIN_REPEAT,
      ),
    );
  }
  const concrete = indices('concrete');
  if (concrete.length > 0) {
    meshes.push(
      wallStrip(
        track,
        concrete,
        0,
        CONCRETE_HEIGHT,
        textured(createConcreteTexture()),
        CONCRETE_REPEAT,
      ),
      wallStrip(
        track,
        concrete,
        CONCRETE_HEIGHT,
        CONCRETE_HEIGHT + CHAIN_HEIGHT,
        cutout(createChainFenceTexture()),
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
    // Each end at its sample's road height (0 on a flat track).
    const road = roadOf(track, wall.route).samples;
    const hA = road[wall.sample]!.height;
    const hB = road[(wall.sample + 1) % road.length]!.height;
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

/** Chequered strip across the track at sample 0. */
function createStartLine(track: Track): THREE.Mesh {
  const start = track.samples[0]!;
  const texture = createCheckerTexture(16, '#ffffff', '#111111');
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(start.halfWidth / 2, 0.5);
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(start.halfWidth * 2, 2),
    new THREE.MeshLambertMaterial({ map: texture }),
  );
  line.rotation.x = -Math.PI / 2;
  // After lying flat the plane's width runs along X; turn it so it spans the track.
  line.rotation.z = Math.atan2(-start.normal.z, start.normal.x);
  line.position.set(
    start.position.x,
    start.height + slopeLift(start, 2) + Y_START_LINE,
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
    const reach = sample.halfWidth + track.runoffWidth + POST_SIZE;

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
