import type * as THREE from 'three';
import {
  dot,
  locateOnTrack,
  runoffAt,
  type Track,
  type TrackSide,
  type Vec2,
  type WallSegment,
} from '@altf1/shared';
import { createGrandstand, createPitBuilding, face, GRANDSTAND_REACH } from '../scenery/buildings';
import { createBrakeBoards } from '../scenery/brakeBoards';
import { createCityWalls, type CityWall } from '../scenery/cityWalls';
import {
  createCarpetMuseum,
  createCasino,
  createChapel,
  createDome,
  createDurian,
  createEiffel,
  createFlame,
  createFlyer,
  createFountains,
  createGovernmentHouse,
  createJeddahTower,
  createKingFahdFountain,
  createMaidenTower,
  createSkyPark,
  createSphere,
  createStrat,
  onHorizon,
} from '../scenery/landmarks';
import { createMountains } from '../scenery/nature';
import { createFloodlights, createStars } from '../scenery/night';
import {
  alongTrack,
  bowlPieces,
  fitsBeside,
  floodlightSpots,
  footprintBox,
  clearance,
  insidePolygon,
  mooredBoats,
  polygonBounds,
  polylineFootprint,
  scatter,
  standPieces,
  trackBounds,
  type Circle,
  type Footprint,
  type TrackSpot,
  pitLaneFootprint,
} from '../scenery/placement';
import { createOldRaceway, createPitLane, type RacewayPiece } from '../scenery/realCircuit';
import {
  createCity,
  createPalms,
  createPiers,
  createPools,
  createSea,
  type Facades,
  type TownBuilding,
} from '../scenery/town';
import { BOWL_PIECE, BOWL_REACH, createStadium } from '../scenery/stadium';
import { distanceToRing, lakeLevel, withLakes } from '../scenery/ground';
import { boxCorners, drape, liftInstances, lowestGround, type Ground } from '../scenery/onGround';
import { createTunnel, type TunnelSpan } from '../scenery/tunnel';
import { createYachts } from '../scenery/yachts';
import { propsOf } from '../scenery/props';
import { sweptEdges, type CircuitProps, type PitLaneLook } from '../scenery/props/solids';
import { tonedGrassSurface } from '../textures/grounds';
import { bandsSurface, crowdSurface } from '../textures/props';
import type { Surface } from '../textures/surface';
import type { TrackTheme, WallStyle } from './theme';

/** Night races: floodlight poles this far behind the wall (m); stars, and their dome's least radius. */
const FLOODLIGHT_OFFSET = 1.5;
const STARS = 600;
const STARS_MIN_RADIUS = 600;

/** Concrete walls reach this far past a grandstand or the pit lane, either end (m). */
const CONCRETE_MARGIN = 15;
/** Beyond a real run-off wider than this the barrier is tyres (m): a car may arrive fast there. */
const TYRES_BEYOND = 12;
/** A stand that doesn't fit beside a bend in one piece is drawn in pieces this long (m). */
export const STAND_PIECE = 15;
/** Trees: spacing in the woods and in the open park, and how many at most. */
const WOOD_SPACING = 9;
const PARK_SPACING = 24;
const MAX_WOOD_TREES = 2400;
const MAX_TREES_PER_WOOD = 400;
const PARK_TREES = 500;
const TREE_MARGIN = 8;
/** Town: boats at least this far beyond the walls (m); the hills behind it (radius m, arc rad). */
const BOAT_CLEARANCE = 3;
const HILLS_RADIUS = 1100;
const HILLS_ARC = 2.4;
/** Elevated track: a building on a slope rises at least this much above its uphill side (m). */
const UPHILL_FLOOR = 3.2;

/** A real circuit's surroundings, as `01_tools/openf1/scenery.ts` generates them (`<id>Layout.ts`). */
export interface RealCircuitScenery {
  readonly stands: readonly { readonly name: string; readonly footprint: readonly TrackSpot[] }[];
  readonly pitLane: { readonly width: number; readonly path: readonly TrackSpot[] };
  readonly pitBuildings: readonly (readonly TrackSpot[])[];
  readonly woods: readonly (readonly Vec2[])[];
  readonly oval: readonly RacewayPiece[];
  readonly ovalWidth: number;
  /** Stadiums beside or around the track (Mexico City's Foro Sol and ballpark): bowls of stands. */
  readonly stadiums?: readonly (readonly Vec2[])[];
  /**
   * A park circuit's surroundings (Mexico City, São Paulo): buildings (some domed), lakes, and
   * north. On an elevated track the buildings stand on the land and each lake lies at its own level.
   */
  readonly surroundings?: {
    readonly buildings: readonly (TownBuilding & { readonly dome: boolean })[];
    readonly lakes: readonly (readonly Vec2[])[];
    readonly north: Vec2;
  };
  /**
   * A town circuit (Monaco, Singapore): every building, the sea, piers, pools, palms and the
   * tunnel; `hills` behind it on the side away from the sea (Monaco).
   */
  readonly town?: {
    readonly hills?: boolean;
    /** `landmark`: drawn with its own model ('casino', 'chapel'), else a plain building. */
    readonly city: readonly (TownBuilding & { readonly landmark: string })[];
    readonly sea: readonly (readonly Vec2[])[];
    readonly islands: readonly (readonly Vec2[])[];
    readonly piers: readonly { readonly points: readonly Vec2[]; readonly area: boolean }[];
    readonly pools: readonly (readonly Vec2[])[];
    readonly palms: readonly Vec2[];
    /** The town's own trees that aren't palms (Melbourne's): the look's `trees`. */
    readonly trees?: readonly Vec2[];
    readonly tunnel: TunnelSpan | null;
    /** More than one tunnel (Madrid's): then `tunnel` is null. */
    readonly tunnels?: readonly TunnelSpan[];
    /** Old town walls beside the track, placed by hand (Baku's Icherisheher). */
    readonly cityWalls?: readonly CityWall[];
  };
}

/** A circuit's own props (`RealCircuitLook.extra`) and the areas they cover. */
export interface CircuitExtra {
  readonly objects: readonly THREE.Object3D[];
  readonly covers: readonly (readonly Vec2[])[];
  /** Areas whose plain buildings, stands and pit buildings give way to the props. */
  readonly clears?: readonly (readonly Vec2[])[];
}

/**
 * What differs between real circuits' looks: sky, light, ground, kerbs, their trees (and how many
 * in the open: PARK_TREES by default) and the barrier where there are no stands, pits or gravel.
 */
export type RealCircuitLook = Omit<TrackTheme, 'wallStyle' | 'scenery'> & {
  readonly trees: (spots: readonly Vec2[], seed: number) => THREE.Object3D;
  readonly parkTrees?: number;
  /**
   * A forest circuit (Spa's Ardennes): the woods as dense as this, more trees than the others'
   * (MAX_WOOD_TREES, MAX_TREES_PER_WOOD) in all and in each wood.
   */
  readonly forest?: { readonly trees: number; readonly perWood: number };
  /**
   * Grandstands along a slope drawn in steps (STAND_PIECE pieces, each on its own ground: Spa's,
   * down to Eau Rouge and up the Raidillon), not as one box on the lowest ground under it.
   */
  readonly steppedStands?: boolean;
  readonly barrier?: WallStyle;
  /**
   * The circuit's own model of its pit buildings (Silverstone's Wing), in `createPitBuilding`'s
   * frame and placed as it would be; left out: `createPitBuilding`.
   */
  readonly pitBuilding?: (track: Track, box: Footprint) => THREE.Object3D;
  /** Far scenery placed by compass (with surroundings): the track's centre and north. */
  readonly backdrop?: (centre: Vec2, north: Vec2) => THREE.Object3D;
  /**
   * Its stadiums drawn with their own model on their OSM outline (Miami's Hard Rock Stadium, the
   * track round it), not as a bowl of stands facing the field.
   */
  readonly stadium?: (outline: readonly Vec2[]) => THREE.Object3D;
  /**
   * The circuit's own props, placed by the track (Miami's marina inside turns 7–8), and the areas
   * they cover: no tree grows there.
   */
  readonly extra?: (track: Track, ground: Ground) => CircuitExtra;
  /**
   * On the real land, the town's `sea` is inland water, each piece at its own level (Melbourne's
   * lake, Montréal's river, the Bellagio's), not the sea at 0.
   */
  readonly inlandWater?: boolean;
  /** The grandstands' spectators, when not the usual ones (Zandvoort's orange). */
  readonly crowd?: Surface;
  /** Distance boards before the bends braked for (Monza's). */
  readonly brakeBoards?: boolean;
  /** The town's low houses under hipped roofs of clay tiles, not flat ones (Piacenza). */
  readonly tiledRoofs?: boolean;
  /** The town's own walls and shutters by day, when not the Riviera's (Città Studi). */
  readonly facades?: Facades;
  /**
   * A night race (Singapore, Las Vegas): floodlight poles behind the walls, one every
   * `floodlightSpacing` m per side, and stars. The dark sky and bright light are the look's own.
   */
  readonly night?: { readonly floodlightSpacing: number };
};

/**
 * The theme of a real circuit: its starting grid painted, its OSM scenery (stands, in pieces along
 * bends; pit lane and buildings, old raceways, trees dense in the woods and sparse in the open) and
 * walls by place, drawn with `look`. See 01_docs/themes.md.
 */
export function realCircuitTheme(scenery: RealCircuitScenery, look: RealCircuitLook): TrackTheme {
  const {
    trees,
    parkTrees = PARK_TREES,
    forest = { trees: MAX_WOOD_TREES, perWood: MAX_TREES_PER_WOOD },
    steppedStands = false,
    barrier = 'armco',
    pitBuilding,
    backdrop,
    stadium,
    extra,
    inlandWater = false,
    crowd,
    brakeBoards = false,
    tiledRoofs = false,
    facades,
    night,
    ...theme
  } = look;
  // On the real land (São Paulo), the park's lakes sunk into it, and a town's inland water; the
  // water drawn at their levels.
  const dry = theme.groundHeight;
  const lakes = [
    ...(scenery.surroundings?.lakes ?? []),
    ...(inlandWater ? (scenery.town?.sea ?? []) : []),
  ];
  const wet = dry && lakes.length > 0 ? dry : undefined;
  return {
    ...theme,
    ...(wet ? { groundHeight: (track: Track) => withLakes(wet(track), lakes) } : {}),
    gridBoxes: true,
    ...(night ? { carLights: true } : {}),
    wallStyle: (track) => wallsByPlace(track, scenery, barrier, theme.pitLane),
    scenery: (track, ground) => [
      ...buildScenery(
        track,
        scenery,
        trees,
        { park: parkTrees, ...forest },
        steppedStands,
        pitBuilding,
        backdrop,
        { stadium, extra, crowd, tiledRoofs, facades, pitLane: theme.pitLane },
        ground,
        night !== undefined,
        wet ? lakes.map((ring) => ({ ring, level: lakeLevel(wet(track), ring) })) : [],
        farDome(track, theme.viewDistance),
      ),
      ...(brakeBoards ? [createBrakeBoards(track)] : []),
      ...(night ? nightScenery(track, night.floodlightSpacing, theme.viewDistance, ground) : []),
    ],
  };
}

/** Metres per repeat of the grass. */
const GRASS_TILE = 16;
/** Pixels of a mural's surface: there are many, of few colours. */
const MURAL_SIZE = 256;

/**
 * A look with a circuit's own props (`props/<id>.ts`): its kerbs, painted run-off, grass and
 * spectators, its landmarks standing on the ground. `id` names its textures.
 */
export function withProps(
  id: string,
  props: CircuitProps,
  look: Omit<
    RealCircuitLook,
    | 'kerb'
    | 'runoff'
    | 'murals'
    | 'ground'
    | 'extra'
    | 'crowd'
    | 'edgeLineInset'
    | 'pitLane'
    | 'fineRoad'
  > & {
    readonly ground: Pick<
      TrackTheme['ground'],
      'margin' | 'tint' | 'lawns' | 'depth' | 'highland'
    > &
      Partial<Pick<TrackTheme['ground'], 'surface' | 'tile'>>;
  },
): RealCircuitLook {
  const { paint, murals, grass, crowd, pitLane, fineRoad } = props;
  const { ground, ...rest } = look;
  const surface = ground.surface ?? (() => tonedGrassSurface(grass!.dark, grass!.light));
  return {
    ...rest,
    ground: { tile: GRASS_TILE, ...ground, surface },
    kerb: {
      colors: props.kerbs,
      block: props.kerbBlock ?? 1.5,
      ...(props.kerbStretches && { stretches: props.kerbStretches }),
    },
    edgeLineInset: 0,
    ...(paint && {
      runoff: {
        surface: () => bandsSurface(id, paint),
        painted: paint.repeat,
        across: paint.bands[paint.bands.length - 1]!.to,
        ...(paint.atKerbs !== undefined && { atKerbs: paint.atKerbs }),
      },
    }),
    ...(murals && {
      murals: murals.map(({ side, from, to, ...mural }, i) => ({
        side,
        from,
        to,
        surface: () => bandsSurface(`${id}Mural${i}`, mural, MURAL_SIZE),
        painted: mural.repeat,
        across: mural.bands[mural.bands.length - 1]!.to,
        ...(mural.sweep && {
          swept: {
            edges: (share: number) => sweptEdges(mural.sweep!, share),
            image: mural.bands.map((band) => band.to),
          },
        }),
      })),
    }),
    ...(crowd && { crowd: crowdSurface(crowd.seat, crowd.shirts) }),
    ...(pitLane && { pitLane }),
    ...(fineRoad && { fineRoad }),
    extra: (track, height) => {
      const { objects, covers } = propsOf(props, track, height);
      return { objects, covers, clears: covers };
    },
  };
}

/** Stretches of one side of the track, as lap fractions (a stretch over the line is split). */
type Stretch = { readonly side: TrackSide; readonly from: number; readonly to: number };

function stretchOf(spots: readonly TrackSpot[], margin: number): Stretch[] {
  const side: TrackSide = spots[0]![1] >= 0 ? 'right' : 'left';
  const ats = spots.map(([at]) => at);
  let from = Math.min(...ats);
  let to = Math.max(...ats);
  if (to - from > 0.5) {
    // Over the line: the footprint is at both ends of the lap.
    from = Math.max(...ats.filter((a) => a < 0.5));
    to = Math.min(...ats.filter((a) => a >= 0.5));
    return [
      { side, from: to - margin, to: 1 },
      { side, from: 0, to: from + margin },
    ];
  }
  return [{ side, from: from - margin, to: to + margin }];
}

/**
 * Concrete with a fence by the stands and the pit lane, tyres beyond the wide run-offs, whatever
 * they are made of, else `barrier`.
 */
function wallsByPlace(
  track: Track,
  scenery: RealCircuitScenery,
  barrier: WallStyle,
  pitLane?: PitLaneLook,
): (index: number) => WallStyle {
  const margin = CONCRETE_MARGIN / track.length;
  const concrete = [
    ...scenery.stands.flatMap((s) => stretchOf(s.footprint, margin)),
    ...stretchOf(scenery.pitLane.path, margin),
  ];
  return (index) => {
    const wall = track.walls[index]!;
    // The pit lane's own walls (Grand Prix): its pit wall and the garages' side.
    if (wall.route >= 0) {
      return pitLane ? laneWall(track.routes[wall.route]!, wall, pitLane) : 'concrete';
    }
    // A right-hand wall faces left, towards the track.
    const side: TrackSide =
      dot(wall.normal, track.samples[wall.sample]!.normal) < 0 ? 'right' : 'left';
    const at = wall.progress / track.length;
    // Across from a tunnel's open gallery: before its tiles, white and with no fence.
    const tunnel = scenery.town?.tunnels?.find((t) => t.gallery && at >= t.from && at <= t.to);
    if (tunnel && tunnel.gallery!.side !== side) return 'whiteArmco';
    if (concrete.some((s) => s.side === side && at >= s.from && at <= s.to)) return 'concrete';
    // Tyres where a car may arrive fast, else the circuit's barrier.
    return runoffAt(track, side, wall.sample) > TYRES_BEYOND ? 'tyres' : barrier;
  };
}

/** A wall of a pit lane with a look of its own: guard rails, none before its garages. */
function laneWall(lane: Track, wall: WallSegment, { garages }: PitLaneLook): WallStyle {
  const { boxes, garageSide } = lane.pitRules!;
  const s = lane.samples[wall.sample]!;
  const side = dot(wall.normal, s.normal) < 0 ? 1 : -1;
  const before = Math.min(...boxes) - garages.before;
  const after = Math.max(...boxes) + garages.after;
  return side === garageSide && s.distance >= before && s.distance <= after ? 'open' : 'armco';
}

/**
 * Green-grey hills behind a town (Monaco's slopes of the Alpes-Maritimes): an arc of peaks on the
 * side away from the sea, never over it.
 */
function createHills(track: Track, sea: readonly (readonly Vec2[])[]): THREE.Object3D {
  const bounds = trackBounds(track);
  const centre = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 };
  const water = sea.flat();
  const toSea = water.length
    ? Math.atan2(
        water.reduce((sum, p) => sum + p.z, 0) / water.length - centre.z,
        water.reduce((sum, p) => sum + p.x, 0) / water.length - centre.x,
      )
    : 0;
  const land = toSea + Math.PI;
  return createMountains(centre, HILLS_RADIUS, 23, {
    colors: ['#7d8a6a', '#8a957a', '#73805f', '#949c84'],
    arc: [land - HILLS_ARC / 2, land + HILLS_ARC / 2],
  });
}

/** Places an object built facing +Z with its front centre on a footprint's front. */
function placeOn(object: THREE.Object3D, box: Footprint): THREE.Object3D {
  object.position.set(box.front.x, 0, box.front.z);
  face(object, box.towardsTrack);
  return object;
}

/** A circle covering a footprint, to keep trees off it. */
function cover(box: Footprint): Circle {
  return {
    x: box.front.x - box.towardsTrack.x * (box.depth / 2),
    z: box.front.z - box.towardsTrack.z * (box.depth / 2),
    r: Math.max(box.length, box.depth) / 2 + 6,
  };
}

function buildScenery(
  track: Track,
  scenery: RealCircuitScenery,
  trees: RealCircuitLook['trees'],
  treeCounts: { readonly park: number; readonly trees: number; readonly perWood: number },
  steppedStands: boolean,
  pitBuilding: RealCircuitLook['pitBuilding'],
  backdrop: RealCircuitLook['backdrop'],
  own: Pick<RealCircuitLook, 'stadium' | 'extra' | 'crowd' | 'tiledRoofs' | 'facades' | 'pitLane'>,
  ground: Ground,
  night: boolean,
  lakes: readonly { readonly ring: readonly Vec2[]; readonly level: number }[],
  horizon: FarDome,
): THREE.Object3D[] {
  const objects: THREE.Object3D[] = [];
  const keepClear: Circle[] = [];
  // On an elevated track (Monaco) every prop stands on the ground; flat tracks skip it all.
  const elevated = track.elevated;
  const standOn = (object: THREE.Object3D, box: Footprint): THREE.Object3D => {
    if (elevated) object.position.y = lowestGround(ground, boxCorners(box));
    return object;
  };
  const draped = (object: THREE.Object3D): THREE.Object3D =>
    elevated ? drape(object, ground) : object;
  const lifted = (object: THREE.Object3D): THREE.Object3D =>
    elevated ? liftInstances(object, ground) : object;

  const { town: flatTown } = scenery;
  // On the ground: every building from the lowest ground under it, rising at least a floor above
  // its uphill side (Monaco's buildings are built into the slopes); those on the tunnel's roof
  // (base > 0) from the road under them.
  const town =
    flatTown && elevated
      ? {
          ...flatTown,
          city: flatTown.city.map((b) =>
            b.base > 0
              ? { ...b, base: b.base + roadHeightUnder(track, b.points) }
              : onSlope(b, ground),
          ),
        }
      : flatTown;
  /** Something drawn on the water at 0, raised to the level of the inland water it is on. */
  const onWater = (object: THREE.Object3D): THREE.Object3D => {
    if (!town || !lakes.some(({ ring }) => town.sea.includes(ring))) return object;
    const level = (p: Vec2): number =>
      (
        lakes.find(({ ring }) => insidePolygon(p, ring)) ??
        lakes.reduce((a, b) => (distanceToRing(p, a.ring) <= distanceToRing(p, b.ring) ? a : b))
      ).level;
    return liftInstances(drape(object, level), level);
  };
  const extra = own.extra?.(track, ground);
  /** Whether the circuit's own props stand where something plain on `points` would. */
  const replacedOn = (points: readonly Vec2[]): boolean =>
    (extra?.clears ?? []).some((ring) => insidePolygon(middle(points), ring));
  const replaced = (b: TownBuilding): boolean => replacedOn(b.points);
  const replacedBeside = (footprint: readonly TrackSpot[]): boolean =>
    extra?.clears !== undefined && replacedOn(boxCorners(footprintBox(track, footprint)));

  for (const stand of scenery.stands) {
    if (replacedBeside(stand.footprint)) continue;
    for (const box of standPieces(
      track,
      stand.footprint,
      GRANDSTAND_REACH,
      STAND_PIECE,
      steppedStands,
    )) {
      objects.push(standOn(placeOn(createGrandstand(box.length, own.crowd), box), box));
      keepClear.push(cover(box));
    }
  }
  // The pit lane drivable in the Grand Prix (a road of the track, drawn with it); none elsewhere.
  const drivable = track.routes.some((route) => route.pit);
  const onLane = pitLaneFootprint(track, 1);
  for (const building of scenery.pitBuildings) {
    if (replacedBeside(building)) continue;
    const box = footprintBox(track, building);
    // Placed beside the scenery's lane: one that would stand on the drivable lane is left out.
    if (boxCorners(box).some((c) => onLane.some((o) => Math.hypot(c.x - o.x, c.z - o.z) < o.r))) {
      continue;
    }
    const height = box.length > 150 ? 9 : 6;
    const pit = pitBuilding
      ? pitBuilding(track, box)
      : createPitBuilding(box.length, Math.max(8, box.depth), height);
    objects.push(standOn(placeOn(pit, box), box));
    keepClear.push(cover(box));
  }

  // The pit lane: drivable in the Grand Prix (drawn with the track, as one with a look of its own
  // is in every mode), else scenery.
  const { pitLane } = scenery;
  if (drivable || own.pitLane) {
    keepClear.push(...pitLaneFootprint(drivable ? track : own.pitLane!.track(), 4));
  } else {
    objects.push(draped(createPitLane(track, pitLane.path, pitLane.width)));
    keepClear.push(...polylineFootprint(alongTrack(track, pitLane.path, 8), pitLane.width / 2 + 4));
  }

  if (scenery.oval.length > 0) {
    objects.push(draped(createOldRaceway(track, scenery.oval, scenery.ovalWidth)));
    for (const piece of scenery.oval) {
      keepClear.push(...polylineFootprint(piece.points, scenery.ovalWidth / 2 + 4, 8));
    }
  }

  // Where a stand, the pits or the track already are, a bowl is left out.
  const inside = (c: Circle, box: Footprint): boolean =>
    Math.hypot(
      box.front.x - box.towardsTrack.x * (box.depth / 2) - c.x,
      box.front.z - box.towardsTrack.z * (box.depth / 2) - c.z,
    ) < c.r;
  for (const outline of scenery.stadiums ?? []) {
    if (own.stadium) {
      const stadium = own.stadium(outline);
      if (elevated) stadium.position.y = lowestGround(ground, outline);
      objects.push(stadium);
      continue;
    }
    const pieces = bowlPieces(outline, BOWL_PIECE, BOWL_REACH.back).filter(
      (box) => fitsBeside(track, box, BOWL_REACH) && !keepClear.some((c) => inside(c, box)),
    );
    objects.push(
      createStadium(pieces, (box) => (elevated ? lowestGround(ground, boxCorners(box)) : 0)),
    );
    keepClear.push(...pieces.map(cover));
  }

  const { surroundings } = scenery;
  if (surroundings) {
    const standing = surroundings.buildings.filter((b) => !replaced(b));
    const buildings = elevated ? standing.map((b) => onSlope(b, ground)) : standing;
    objects.push(
      createCity(
        buildings.filter((b) => !b.dome),
        23,
        night,
      ),
      ...buildings.filter((b) => b.dome).map(createDome),
    );
    if (lakes.length > 0) {
      for (const { ring, level } of lakes) {
        const water = createSea([ring], [], night);
        water.position.y = level;
        objects.push(water);
      }
    } else objects.push(createSea(surroundings.lakes, [], night));
    if (backdrop) {
      const bounds = trackBounds(track);
      const centre = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 };
      objects.push(backdrop(centre, surroundings.north));
    }
  }

  /** A landmark beyond the far plane, drawn on the horizon in its direction (Jeddah's). */
  const far = (object: THREE.Object3D, b: TownBuilding): THREE.Object3D =>
    onHorizon(object, b.points, horizon.centre, horizon.radius);
  if (town) {
    // Drawn by their own model instead of a plain building; Marina Bay Sands' towers stay plain
    // buildings, joined on top by the SkyPark.
    const landmarks = {
      casino: createCasino,
      chapel: createChapel,
      flyer: createFlyer,
      durian: (_track: Track, b: TownBuilding) => createDurian(b),
      sphere: (_track: Track, b: TownBuilding) => createSphere(b),
      eiffel: (_track: Track, b: TownBuilding) => createEiffel(b),
      strat: (_track: Track, b: TownBuilding) => createStrat(b),
      fountains: (_track: Track, b: TownBuilding) => onWater(createFountains(b, town.sea)),
      flame: (_track: Track, b: TownBuilding) => createFlame(b),
      maiden: createMaidenTower,
      government: createGovernmentHouse,
      carpet: (_track: Track, b: TownBuilding) => createCarpetMuseum(b),
      jeddahTower: (_track: Track, b: TownBuilding) => far(createJeddahTower(b), b),
      kingFahd: (_track: Track, b: TownBuilding) => far(createKingFahdFountain(b), b),
    } as const;
    for (const b of town.city) {
      const build = landmarks[b.landmark as keyof typeof landmarks];
      if (build) objects.push(build(track, b));
    }
    const sands = town.city.filter((b) => b.landmark === 'sands');
    if (sands.length > 1) objects.push(createSkyPark(sands));
    const boats = mooredBoats(
      town.piers,
      town.sea,
      (p) => clearance(track, p) > BOAT_CLEARANCE,
      17,
    );
    objects.push(
      createCity(
        town.city.filter((b) => !(b.landmark in landmarks) && !replaced(b)),
        11,
        night,
        own.tiledRoofs,
        own.facades,
      ),
      onWater(createYachts(boats, 19)),
      onWater(createSea(town.sea, town.islands, night)),
      onWater(createPiers(town.piers)),
      draped(createPools(town.pools)),
      lifted(createPalms(town.palms, 13)),
      ...(town.trees ? [lifted(trees(town.trees, 13))] : []),
    );
    if (town.hills) objects.push(createHills(track, town.sea));
    for (const span of town.tunnels ?? (town.tunnel ? [town.tunnel] : [])) {
      if (!span.gallery) objects.push(createTunnel(track, span));
    }
    if (town.cityWalls) {
      objects.push(createCityWalls(track, town.cityWalls, elevated ? ground : undefined));
    }
  }
  if (extra) objects.push(...extra.objects);
  // Trees grow in the gardens and the park, never inside a building, the water or a stadium.
  const blocked = [
    ...(extra?.covers ?? []),
    ...(town?.city.map((b) => b.points) ?? []),
    ...(town?.sea ?? []),
    ...(surroundings?.buildings.map((b) => b.points) ?? []),
    ...(surroundings?.lakes ?? []),
    ...(scenery.stadiums ?? []),
  ];
  const free = (p: Vec2): boolean => !blocked.some((ring) => insidePolygon(p, ring));

  // Dense in the woods, sparse elsewhere.
  const options = { margin: TREE_MARGIN, avoid: keepClear };
  const inWoods = scenery.woods
    .flatMap((wood, i) => {
      const bounds = polygonBounds(wood);
      const area = (bounds.maxX - bounds.minX) * (bounds.maxZ - bounds.minZ);
      const count = Math.min(treeCounts.perWood, Math.round((area * 0.5) / WOOD_SPACING ** 2));
      return scatter(track, count, bounds, {
        ...options,
        seed: 101 + i,
        spacing: WOOD_SPACING,
        inside: wood,
      });
    })
    .slice(0, treeCounts.trees);
  const inPark = scatter(track, treeCounts.park, trackBounds(track, 350), {
    ...options,
    seed: 7,
    spacing: PARK_SPACING,
  });
  objects.push(lifted(trees([...inWoods, ...inPark].filter(free), 5)));
  return objects;
}

/** A night race's floodlights (behind the walls, on the ground) and stars on the far dome. */
function nightScenery(
  track: Track,
  spacing: number,
  viewDistance: number,
  ground: Ground,
): THREE.Object3D[] {
  const floodlights = createFloodlights(floodlightSpots(track, spacing, FLOODLIGHT_OFFSET));
  const { centre, radius } = farDome(track, viewDistance);
  return [
    track.elevated ? liftInstances(floodlights, ground) : floodlights,
    createStars(centre, radius, STARS, 29),
  ];
}

/** The far sky's dome round the track's centre: inside the camera's far plane from anywhere on it. */
interface FarDome {
  readonly centre: Vec2;
  readonly radius: number;
}

function farDome(track: Track, viewDistance: number): FarDome {
  const bounds = trackBounds(track);
  const centre = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 };
  const reach = Math.hypot(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) / 2;
  return { centre, radius: Math.max(STARS_MIN_RADIUS, viewDistance - reach - 100) };
}

/**
 * A building on an elevated track's ground: from the lowest ground under it, rising at least a
 * floor above its uphill side (built into the slope, as Monaco's and São Paulo's are).
 */
function onSlope<B extends TownBuilding>(b: B, ground: Ground): B {
  const under = b.points.map(ground);
  const base = Math.min(...under);
  return { ...b, base, height: Math.max(b.height, Math.max(...under) - base + UPHILL_FLOOR) };
}

/** The mean of a footprint's points. */
function middle(points: readonly Vec2[]): Vec2 {
  return {
    x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
    z: points.reduce((sum, p) => sum + p.z, 0) / points.length,
  };
}

/** The road's height under a footprint's middle (a building on the tunnel's roof). */
function roadHeightUnder(track: Track, points: readonly Vec2[]): number {
  return locateOnTrack(track, middle(points)).height;
}
