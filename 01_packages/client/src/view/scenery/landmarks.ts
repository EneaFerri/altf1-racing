import * as THREE from 'three';
import type { Track, Vec2 } from '@altf1/shared';
import {
  createBelleEpoqueTexture,
  createCarpetTexture,
  createCheckerTexture,
  createFacadeTexture,
  createFlameGlassTexture,
  createGarageTexture,
  createGlassFacadeTexture,
  createLimestoneTexture,
} from '../pixelTexture';
import { clearance, insidePolygon, seededRandom } from './placement';
import { extrude, type TownBuilding } from './town';

// Landmarks around a real circuit, each on its real OSM footprint (Monaco's Casino and chapel,
// Mexico City's domes, Singapore's Flyer, Marina Bay Sands' SkyPark and the Esplanade's durians,
// Las Vegas's Sphere, Eiffel Tower, Fountains of Bellagio and Stratosphere; Baku's Flame Towers,
// Maiden Tower, Government House and Carpet Museum; Jeddah's Tower and King Fahd's Fountain on the
// horizon; Silverstone's Wing; Miami's Hard Rock Stadium: see 01_docs/themes.md).

const COPPER = '#6f9a8a';
const TERRACOTTA = '#b4593b';
/** Casino: mansard height (m), its inset (share of the way to the centre), towers (m). */
const MANSARD = 4;
const MANSARD_INSET = 0.15;
const TOWER_SIZE = 6;
const TOWER_RISE = 9;
const SPIRE = 7;
/** Chapel: wall height at most (m), bell tower size and height (m). */
const CHAPEL_HEIGHT = 9;
const BELFRY_SIZE = 3;
const BELFRY_HEIGHT = 16;
/**
 * Silverstone's Wing (m): garages' and glass floors' heights, the roof's least height and how
 * much it sweeps up towards the tower, its front edge's lift, overhang and thickness; trusses'
 * spacing, the tower's width and height (OSM: 30 m); roof segments.
 */
const WING_GARAGES = 6;
const WING_BODY = 14;
const WING_ROOF = 17;
const WING_SWEEP = 12;
const WING_LIFT = 3;
const WING_OVERHANG = 5;
const WING_THICKNESS = 1.2;
const WING_TRUSS = 40;
const WING_TOWER = 34;
const WING_TOWER_HEIGHT = 32;
const WING_SEGMENTS = 24;
/**
 * Miami's Hard Rock Stadium (m): the outer wall's height and inset in its OSM outline, the bowl's
 * tiers (how deep each, the top one's height), the field's inset, the white canopy's height,
 * thickness, its opening's inset and the corners' radius; the four masts' height, their inset from
 * the outline's corners, base radius; the cables from each mast's top to the canopy.
 */
const HARD_ROCK = {
  wall: 30,
  inset: 4,
  tiers: 4,
  tierDepth: 16,
  field: 86,
  canopy: 46,
  canopyThickness: 2.2,
  opening: 70,
  corner: 38,
  mast: 100,
  mastInset: 26,
  mastRadius: 1.8,
  cables: 4,
} as const;

/** The Singapore Flyer: wheel radius, hub height, capsules (m, count); lit rim colour. */
const FLYER_RADIUS = 75;
const FLYER_HUB = 90;
const FLYER_CAPSULES = 28;
const FLYER_SPOKES = 16;
const FLYER_LIGHT = '#bfe6ff';
/** Marina Bay Sands' SkyPark: deck width and depth, how far it runs past the end towers (m). */
const SKYPARK_WIDTH = 44;
const SKYPARK_DEPTH = 10;
const SKYPARK_OVERHANG = 35;
/** The Esplanade's durians: steel grey, their height as a share of their half-width. */
const DURIAN = '#8d949b';
const DURIAN_RISE = 0.75;

const flat = (color: string): THREE.Material =>
  new THREE.MeshLambertMaterial({ color, flatShading: true, side: THREE.DoubleSide });
const lit = (texture: THREE.Texture): THREE.Material =>
  new THREE.MeshLambertMaterial({ map: texture, side: THREE.DoubleSide });

/** Monte-Carlo's Casino: Belle Époque walls, a copper mansard, two towers facing the track. */
export function createCasino(track: Track, building: TownBuilding): THREE.Group {
  const { points, base } = building;
  const top = base + Math.max(building.height, 18);
  const copper = flat(COPPER);
  const group = extrude(points, base, top, lit(createBelleEpoqueTexture()), copper);
  const c = centroid(points);
  const inset = points.map((p) => ({
    x: p.x + (c.x - p.x) * MANSARD_INSET,
    z: p.z + (c.z - p.z) * MANSARD_INSET,
  }));
  group.add(extrude(inset, top, top + MANSARD, copper, copper));
  for (const corner of nearestToTrack(track, points, 2)) {
    // Each tower a little inside its corner.
    const at = { x: corner.x + (c.x - corner.x) * 0.08, z: corner.z + (c.z - corner.z) * 0.08 };
    group.add(
      tower(at, top + TOWER_RISE, TOWER_SIZE, SPIRE, lit(createBelleEpoqueTexture()), copper),
    );
  }
  return group;
}

/** The Chapelle Sainte-Dévote: ochre walls, a tiled pyramid roof, a small bell tower. */
export function createChapel(track: Track, building: TownBuilding): THREE.Group {
  const { points, base } = building;
  const top = base + Math.min(building.height, CHAPEL_HEIGHT);
  const walls = lit(createFacadeTexture('#e9c88e', '#8a5a3a'));
  const tiles = flat(TERRACOTTA);
  const group = extrude(points, base, top, walls, tiles);
  const c = centroid(points);
  const radius = Math.max(...points.map((p) => Math.hypot(p.x - c.x, p.z - c.z)));
  const roof = new THREE.Mesh(new THREE.ConeGeometry(radius, radius * 0.6, 4), tiles);
  roof.position.set(c.x, top + radius * 0.3, c.z);
  roof.rotation.y = Math.PI / 4;
  group.add(roof);
  const [corner] = nearestToTrack(track, points, 1);
  if (corner) group.add(tower(corner, base + BELFRY_HEIGHT, BELFRY_SIZE, 3, walls, tiles));
  return group;
}

/** A square tower `size` wide up to `top`, under a pyramid `spire` high. */
function tower(
  at: Vec2,
  top: number,
  size: number,
  spire: number,
  walls: THREE.Material,
  roof: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(size, top, size), walls);
  body.position.set(at.x, top / 2, at.z);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(size * 0.75, spire, 4), roof);
  cap.position.set(at.x, top + spire / 2, at.z);
  cap.rotation.y = Math.PI / 4;
  group.add(body, cap);
  return group;
}

function centroid(points: readonly Vec2[]): Vec2 {
  return {
    x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
    z: points.reduce((sum, p) => sum + p.z, 0) / points.length,
  };
}

/** The `count` footprint corners closest to the track (the building's front). */
function nearestToTrack(track: Track, points: readonly Vec2[], count: number): Vec2[] {
  return [...points].sort((a, b) => clearance(track, a) - clearance(track, b)).slice(0, count);
}

/** A domed arena (Mexico City's Palacio de los Deportes, the velodrome): low walls, a copper dome. */
export function createDome(building: TownBuilding): THREE.Group {
  const { points, base } = building;
  const top = base + Math.min(building.height, 8);
  const group = extrude(
    points,
    base,
    top,
    lit(createFacadeTexture('#d9d4c8', '#7a7468')),
    flat(COPPER),
  );
  const c = centroid(points);
  // An elliptic dome over the footprint, its two axes those of the footprint's extent.
  const along = points.map((p) => p.x - c.x);
  const across = points.map((p) => p.z - c.z);
  const rx = (Math.max(...along) - Math.min(...along)) / 2;
  const rz = (Math.max(...across) - Math.min(...across)) / 2;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    flat(COPPER),
  );
  dome.scale.set(rx * 0.95, Math.min(rx, rz) * 0.45, rz * 0.95);
  dome.position.set(c.x, top, c.z);
  group.add(dome);
  return group;
}

/**
 * The Singapore Flyer: a 150 m wheel on its hub 90 m up, facing the track (so the whole circle is
 * seen from it), spokes, capsules round the rim and a lit rim that shows through the fog at night,
 * on two A-frame legs. `building`: its base (the wheel's POI when its own building was left out).
 */
export function createFlyer(track: Track, building: TownBuilding): THREE.Group {
  const c = centroid(building.points);
  const near = nearestOnTrack(track, c);
  const group = new THREE.Group();
  // Built in the X–Y plane round the hub, then turned so its face looks at the track.
  const wheel = new THREE.Group();
  const steel = flat('#cfd6dc');
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(FLYER_RADIUS, 1.4, 6, 48),
    new THREE.MeshBasicMaterial({ color: FLYER_LIGHT, fog: false }),
  );
  wheel.add(rim);
  for (let i = 0; i < FLYER_SPOKES; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.5, FLYER_RADIUS, 0.5), steel);
    const angle = (i / FLYER_SPOKES) * Math.PI * 2;
    spoke.position.set(
      (Math.cos(angle) * FLYER_RADIUS) / 2,
      (Math.sin(angle) * FLYER_RADIUS) / 2,
      0,
    );
    spoke.rotation.z = angle - Math.PI / 2;
    wheel.add(spoke);
  }
  const capsule = flat('#e8eef2');
  for (let i = 0; i < FLYER_CAPSULES; i++) {
    const angle = (i / FLYER_CAPSULES) * Math.PI * 2;
    const box = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 6), capsule);
    box.position.set(Math.cos(angle) * (FLYER_RADIUS + 3), Math.sin(angle) * (FLYER_RADIUS + 3), 0);
    wheel.add(box);
  }
  wheel.add(new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 8, 8).rotateX(Math.PI / 2), steel));
  // Two legs either side of the wheel, from the ground to the hub.
  for (const side of [-1, 1]) {
    for (const lean of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(2, FLYER_HUB * 1.05, 2), steel);
      leg.position.set(lean * 12, -FLYER_HUB / 2, side * 6);
      leg.rotation.z = lean * 0.13;
      wheel.add(leg);
    }
  }
  wheel.position.set(c.x, building.base + FLYER_HUB, c.z);
  // The wheel's face (+Z) towards the track.
  wheel.rotation.y = Math.atan2(near.x - c.x, near.z - c.z);
  group.add(wheel);
  return group;
}

/**
 * Marina Bay Sands' SkyPark: the long deck across the tops of its three towers (drawn with the
 * town), running past the end ones, its edge lit.
 */
export function createSkyPark(towers: readonly TownBuilding[]): THREE.Group {
  const centres = towers.map((t) => centroid(t.points));
  // The deck runs along the line through the two towers furthest apart.
  let [a, b] = [centres[0]!, centres[0]!];
  for (const p of centres) {
    for (const q of centres) {
      if (Math.hypot(p.x - q.x, p.z - q.z) > Math.hypot(a.x - b.x, a.z - b.z)) [a, b] = [p, q];
    }
  }
  const length = Math.hypot(b.x - a.x, b.z - a.z) + 2 * SKYPARK_OVERHANG;
  const top = Math.max(...towers.map((t) => t.base + t.height));
  const group = new THREE.Group();
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(SKYPARK_WIDTH, SKYPARK_DEPTH, length),
    flat('#4a5560'),
  );
  const edge = new THREE.Mesh(
    new THREE.BoxGeometry(SKYPARK_WIDTH + 0.6, 2.5, length + 0.6),
    new THREE.MeshBasicMaterial({ color: '#d8f0ff', fog: false }),
  );
  edge.position.y = -SKYPARK_DEPTH / 2;
  group.add(deck, edge);
  group.position.set((a.x + b.x) / 2, top + SKYPARK_DEPTH / 2, (a.z + b.z) / 2);
  group.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
  return group;
}

/**
 * One of the Esplanade's "durians": low walls under a tall steel-grey shell over the footprint,
 * faceted like its spiky sunshades.
 */
export function createDurian(building: TownBuilding): THREE.Group {
  const { points, base } = building;
  const c = centroid(points);
  const along = points.map((p) => p.x - c.x);
  const across = points.map((p) => p.z - c.z);
  const rx = (Math.max(...along) - Math.min(...along)) / 2;
  const rz = (Math.max(...across) - Math.min(...across)) / 2;
  const group = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: DURIAN, flatShading: true }),
  );
  shell.scale.set(rx, Math.min(rx, rz) * DURIAN_RISE * 2, rz);
  shell.position.set(c.x, base, c.z);
  group.add(shell);
  return group;
}

/** The point of the track's centreline nearest to `p`. */
function nearestOnTrack(track: Track, p: Vec2): Vec2 {
  let best = track.samples[0]!.position;
  for (const s of track.samples) {
    if (
      Math.hypot(s.position.x - p.x, s.position.z - p.z) < Math.hypot(best.x - p.x, best.z - p.z)
    ) {
      best = s.position;
    }
  }
  return best;
}

/**
 * Las Vegas's Sphere: a lit LED ball on its footprint, sunk so its top is the building's height,
 * showing a pixel Earth (unlit, through the fog: it glows at night).
 */
export function createSphere(building: TownBuilding): THREE.Mesh {
  const c = centroid(building.points);
  const radius = Math.max(...building.points.map((p) => Math.hypot(p.x - c.x, p.z - c.z)));
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 24, 16),
    new THREE.MeshBasicMaterial({ map: pixelEarth(), fog: false }),
  );
  ball.position.set(c.x, building.base + building.height - radius, c.z);
  return ball;
}

/** A 64 × 32 pixel Earth: blue ocean, green and sandy continents, white poles. Seeded. */
function pixelEarth(): THREE.Texture {
  const [w, h] = [64, 32];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const random = seededRandom(41);
  // Land: a few blobs of overlapping discs.
  const blobs = Array.from({ length: 9 }, () => ({
    x: random() * w,
    y: 6 + random() * (h - 12),
    r: 3 + random() * 6,
  }));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const land = blobs.some((b) => Math.hypot(((x - b.x + w * 1.5) % w) - w / 2, y - b.y) < b.r);
      const pole = y < 3 || y > h - 4;
      ctx.fillStyle = pole
        ? '#f2f6fa'
        : land
          ? random() < 0.3
            ? '#c9b37a'
            : '#3f9a4a'
          : '#1d5fb8';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The Eiffel Tower's share of its height at each platform, and its legs' half-width (m). */
const EIFFEL_LEVELS = [0, 0.22, 0.47, 0.95] as const;
const EIFFEL_HALF = [1, 0.45, 0.24, 0.04] as const;
const EIFFEL_BASE = 22;

/**
 * Paris Las Vegas's Eiffel Tower (half the real one): three tapering lattice stages with two
 * platforms and an antenna, lit gold.
 */
export function createEiffel(building: TownBuilding): THREE.Group {
  const c = centroid(building.points);
  const top = building.height;
  const group = new THREE.Group();
  const lattice = new THREE.MeshBasicMaterial({
    map: latticeTexture(),
    color: '#ffd27a',
    transparent: true,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });
  const gold = new THREE.MeshBasicMaterial({ color: '#e8b75a' });
  for (let i = 0; i < 3; i++) {
    const [y0, y1] = [EIFFEL_LEVELS[i]! * top, EIFFEL_LEVELS[i + 1]! * top];
    // A square frustum: 4 radial segments, turned 45° so its faces are square to the axes.
    const r0 = EIFFEL_HALF[i]! * EIFFEL_BASE * Math.SQRT2;
    const r1 = EIFFEL_HALF[i + 1]! * EIFFEL_BASE * Math.SQRT2;
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, y1 - y0, 4, 1, true), lattice);
    stage.rotation.y = Math.PI / 4;
    stage.position.set(c.x, building.base + (y0 + y1) / 2, c.z);
    group.add(stage);
    if (i < 2) {
      const size = EIFFEL_HALF[i + 1]! * EIFFEL_BASE * 2.3;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(size, 2, size), gold);
      deck.position.set(c.x, building.base + y1, c.z);
      group.add(deck);
    }
  }
  const antenna = new THREE.Mesh(new THREE.BoxGeometry(0.8, top * 0.05, 0.8), gold);
  antenna.position.set(c.x, building.base + top * 0.975, c.z);
  group.add(antenna);
  return group;
}

/** Cross-braced iron lattice: a frame and its diagonals, the rest see-through. */
function latticeTexture(): THREE.Texture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, 2);
  ctx.fillRect(0, 0, 2, size);
  for (let i = 0; i < size; i++) {
    ctx.fillRect(i, i, 1, 1);
    ctx.fillRect(size - 1 - i, i, 1, 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 6);
  return texture;
}

/** The Fountains of Bellagio: jets per side of the lake, their tallest height (m). */
const FOUNTAIN_JETS = 28;
const FOUNTAIN_HEIGHT = 55;

/**
 * The Fountains of Bellagio: a row of lit water jets along the lake (the `lakes` ring holding the
 * landmark's middle) through its middle, rising and falling along the row, glowing through the fog.
 */
export function createFountains(
  building: TownBuilding,
  lakes: readonly (readonly Vec2[])[],
): THREE.Group {
  const c = centroid(building.points);
  const group = new THREE.Group();
  const lake = lakes.find((ring) => insidePolygon(c, ring));
  if (!lake) return group;
  // The row runs from the middle towards the lake's furthest shore and back the other way.
  const far = lake.reduce((a, p) =>
    Math.hypot(p.x - c.x, p.z - c.z) > Math.hypot(a.x - c.x, a.z - c.z) ? p : a,
  );
  const len = Math.hypot(far.x - c.x, far.z - c.z);
  const dir = { x: (far.x - c.x) / len, z: (far.z - c.z) / len };
  const water = new THREE.MeshBasicMaterial({
    color: '#dff3ff',
    transparent: true,
    opacity: 0.8,
    fog: false,
    depthWrite: false,
  });
  const jets = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 1, 1.6), water, FOUNTAIN_JETS);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  for (let i = 0; i < FOUNTAIN_JETS; i++) {
    const t = (i / (FOUNTAIN_JETS - 1)) * 2 - 1; // −1 … 1 along the row
    const at = { x: c.x + dir.x * t * len * 0.8, z: c.z + dir.z * t * len * 0.8 };
    if (!insidePolygon(at, lake)) {
      m.compose(new THREE.Vector3(at.x, -10, at.z), q, new THREE.Vector3(0, 0, 0));
    } else {
      const height = FOUNTAIN_HEIGHT * (0.35 + 0.65 * Math.abs(Math.cos(t * Math.PI * 1.5)));
      m.compose(new THREE.Vector3(at.x, height / 2, at.z), q, new THREE.Vector3(1, height, 1));
    }
    jets.setMatrixAt(i, m);
  }
  group.add(jets);
  return group;
}

/** The Stratosphere: shaft radius, pod bottom and height (m). */
const STRAT_SHAFT = 10;
const STRAT_POD = 0.75;
const STRAT_POD_HEIGHT = 30;

/**
 * The Stratosphere, far up the Strip: a concrete shaft, the lit observation pod near the top and
 * its mast with a red beacon. The pod and the beacon glow through the fog: from the track, a light
 * high in the sky to the north.
 */
export function createStrat(building: TownBuilding): THREE.Group {
  const c = centroid(building.points);
  const top = building.base + building.height;
  const podY = building.base + building.height * STRAT_POD;
  const group = new THREE.Group();
  const concrete = new THREE.MeshLambertMaterial({ color: '#c9c4bb', flatShading: true });
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(STRAT_SHAFT * 0.8, STRAT_SHAFT * 1.4, podY - building.base, 8),
    concrete,
  );
  shaft.position.set(c.x, (building.base + podY) / 2, c.z);
  const pod = new THREE.Mesh(
    new THREE.CylinderGeometry(28, 22, STRAT_POD_HEIGHT, 12),
    new THREE.MeshBasicMaterial({ color: '#ffe3a6', fog: false }),
  );
  pod.position.set(c.x, podY + STRAT_POD_HEIGHT / 2, c.z);
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 3, top - podY - STRAT_POD_HEIGHT, 6),
    new THREE.MeshBasicMaterial({ color: '#d9dde2', fog: false }),
  );
  mast.position.set(c.x, (podY + STRAT_POD_HEIGHT + top) / 2, c.z);
  const beacon = new THREE.Mesh(
    new THREE.BoxGeometry(3, 3, 3),
    new THREE.MeshBasicMaterial({ color: '#ff2a1f', fog: false }),
  );
  beacon.position.set(c.x, top, c.z);
  group.add(shaft, pod, mast, beacon);
  return group;
}

/** The Flame Towers: rings up each flame, how much of its footprint is left at the tip, its lean. */
const FLAME_RINGS = 18;
const FLAME_TIP = 0.06;
const FLAME_LEAN = 0.35;
/** Facade textures repeat every this many metres (one bay, one floor). */
const BAY = 3.2;

/**
 * One of Baku's Flame Towers: its real footprint and height (OSM), rising as a flame of blue glass,
 * narrowing faster towards the top and leaning to its footprint's far end, to a pointed tip.
 */
export function createFlame(building: TownBuilding): THREE.Mesh {
  const { points, base, height } = building;
  const c = centroid(points);
  const far = points.reduce((a, p) =>
    Math.hypot(p.x - c.x, p.z - c.z) > Math.hypot(a.x - c.x, a.z - c.z) ? p : a,
  );
  const rings = Array.from({ length: FLAME_RINGS + 1 }, (_, k) => {
    const t = k / FLAME_RINGS;
    // Full-bodied most of the way up, then curling in fast to the tip: a flame, not a cone.
    const keep = 1 - (1 - FLAME_TIP) * t ** 5;
    const lean = FLAME_LEAN * t ** 2;
    const middle = { x: c.x + (far.x - c.x) * lean, z: c.z + (far.z - c.z) * lean };
    return points.map((p) => ({
      x: middle.x + (p.x - c.x) * keep,
      y: base + height * t,
      z: middle.z + (p.z - c.z) * keep,
    }));
  });
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let k = 0; k < FLAME_RINGS; k++) {
    const [low, high] = [rings[k]!, rings[k + 1]!];
    let u = 0;
    low.forEach((a, i) => {
      const j = (i + 1) % low.length;
      const [b, d, e] = [low[j]!, high[i]!, high[j]!];
      const du = Math.hypot(b.x - a.x, b.z - a.z) / BAY;
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
      positions.push(d.x, d.y, d.z, b.x, b.y, b.z, e.x, e.y, e.z);
      uvs.push(u, a.y / BAY, u + du, b.y / BAY, u, d.y / BAY);
      uvs.push(u, d.y / BAY, u + du, b.y / BAY, u + du, e.y / BAY);
      u += du;
    });
  }
  // The tip closed by a fan round its middle.
  const top = rings[FLAME_RINGS]!;
  const tip = centroid(top);
  const y = base + height;
  top.forEach((a, i) => {
    const b = top[(i + 1) % top.length]!;
    positions.push(a.x, y, a.z, b.x, y, b.z, tip.x, y + 2, tip.z);
    uvs.push(0, 0, 1, 0, 0.5, 1);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return new THREE.Mesh(
    geometry,
    new THREE.MeshPhongMaterial({
      map: createFlameGlassTexture(),
      shininess: 80,
      specular: '#9fc3e0',
      side: THREE.DoubleSide,
    }),
  );
}

/** The Maiden Tower: diameter and height (m, real), its buttress (m), battlements. */
const MAIDEN_RADIUS = 8.25;
const MAIDEN_HEIGHT = 29.5;
const BUTTRESS_WIDTH = 7;
const BUTTRESS_DEPTH = 6;
const MERLONS = 24;

/**
 * Baku's Maiden Tower (Qız Qalası, 12th century): a round limestone tower 16.5 m across and
 * 29.5 m high on its OSM footprint, its buttress towards the sea (the track side), battlements on
 * top.
 */
export function createMaidenTower(track: Track, building: TownBuilding): THREE.Group {
  const c = centroid(building.points);
  const base = building.base;
  // One texture repeat per facade bay and floor: round the tower, and across the buttress.
  const stone = lit(
    tiled(createLimestoneTexture(), (2 * Math.PI * MAIDEN_RADIUS) / BAY, MAIDEN_HEIGHT / BAY),
  );
  const flank = lit(tiled(createLimestoneTexture(), BUTTRESS_WIDTH / BAY, MAIDEN_HEIGHT / BAY));
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(MAIDEN_RADIUS, MAIDEN_RADIUS * 1.04, MAIDEN_HEIGHT, 24),
    stone,
  );
  body.position.set(c.x, base + MAIDEN_HEIGHT / 2, c.z);
  group.add(body);
  const near = nearestOnTrack(track, c);
  const angle = Math.atan2(near.x - c.x, near.z - c.z);
  const buttress = new THREE.Mesh(
    new THREE.BoxGeometry(BUTTRESS_WIDTH, MAIDEN_HEIGHT - 2, BUTTRESS_DEPTH),
    flank,
  );
  buttress.position.set(
    c.x + Math.sin(angle) * MAIDEN_RADIUS,
    base + (MAIDEN_HEIGHT - 2) / 2,
    c.z + Math.cos(angle) * MAIDEN_RADIUS,
  );
  buttress.rotation.y = angle;
  group.add(buttress);
  for (let i = 0; i < MERLONS; i += 2) {
    const a = (i / MERLONS) * Math.PI * 2;
    const merlon = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.3, 0.8), flank);
    merlon.position.set(
      c.x + Math.sin(a) * (MAIDEN_RADIUS - 0.4),
      base + MAIDEN_HEIGHT + 0.65,
      c.z + Math.cos(a) * (MAIDEN_RADIUS - 0.4),
    );
    merlon.rotation.y = a;
    group.add(merlon);
  }
  return group;
}

/** Government House: its central tower (m: size, rise above the roof, the top storey's). */
const GOV_TOWER = 18;
const GOV_RISE = 22;
const GOV_TOP = 9;

/**
 * Baku's Government House (Hökumət Evi) on Azadliq Square: its OSM footprint and height in pale
 * sandstone, a stepped central tower on the side facing the track, and corner turrets.
 */
export function createGovernmentHouse(track: Track, building: TownBuilding): THREE.Group {
  const { points, base } = building;
  const top = base + building.height;
  const walls = lit(createBelleEpoqueTexture());
  const roof = flat('#cbbd9c');
  const group = extrude(points, base, top, walls, roof);
  const c = centroid(points);
  const near = nearestOnTrack(track, c);
  // The tower on the front wing (the footprint is a U round a courtyard): the middle of the edge
  // facing the track, stepped in by half the tower.
  const edges = points.map((p, i) => [p, points[(i + 1) % points.length]!] as const);
  const [ea, eb] = edges.reduce((best, e) => {
    const mid = (x: readonly [Vec2, Vec2]) => ({
      x: (x[0].x + x[1].x) / 2,
      z: (x[0].z + x[1].z) / 2,
    });
    const d = (x: readonly [Vec2, Vec2]) => Math.hypot(mid(x).x - near.x, mid(x).z - near.z);
    return Math.hypot(e[1].x - e[0].x, e[1].z - e[0].z) > GOV_TOWER && d(e) < d(best) ? e : best;
  });
  const mid = { x: (ea.x + eb.x) / 2, z: (ea.z + eb.z) / 2 };
  const d = Math.hypot(c.x - mid.x, c.z - mid.z) || 1;
  const at = {
    x: mid.x + ((c.x - mid.x) / d) * (GOV_TOWER / 2),
    z: mid.z + ((c.z - mid.z) / d) * (GOV_TOWER / 2),
  };
  const angle = Math.atan2(eb.x - ea.x, eb.z - ea.z);
  const stages: [number, number, number][] = [
    [GOV_TOWER, base, top + GOV_RISE],
    [GOV_TOWER * 0.6, top + GOV_RISE, top + GOV_RISE + GOV_TOP],
  ];
  for (const [size, from, to] of stages) {
    const face = lit(tiled(createBelleEpoqueTexture(), size / BAY, (to - from) / BAY));
    const box = new THREE.Mesh(new THREE.BoxGeometry(size, to - from, size), face);
    box.position.set(at.x, (from + to) / 2, at.z);
    box.rotation.y = angle;
    group.add(box);
  }
  const spire = new THREE.Mesh(new THREE.ConeGeometry(GOV_TOWER * 0.42, 7, 4), roof);
  spire.position.set(at.x, top + GOV_RISE + GOV_TOP + 3.5, at.z);
  spire.rotation.y = angle + Math.PI / 4;
  group.add(spire);
  for (const corner of nearestToTrack(track, points, 3).slice(1)) {
    const face = lit(tiled(createBelleEpoqueTexture(), 6 / BAY, (top + 6) / BAY));
    group.add(tower(corner, top + 6, 6, 4, face, roof));
  }
  return group;
}

/** The Carpet Museum: its roll's radius at most (m), the roll's end drawn as a spiral. */
const CARPET_RADIUS = 9;

/**
 * Baku's Carpet Museum on the boulevard: a carpet half rolled up, lying along its OSM footprint's
 * long side: a cylinder of carpet, its ends a spiral.
 */
export function createCarpetMuseum(building: TownBuilding): THREE.Group {
  const { points, base } = building;
  // The footprint's long axis: its two points furthest apart.
  let [a, b] = [points[0]!, points[0]!];
  for (const p of points) {
    for (const q of points) {
      if (Math.hypot(p.x - q.x, p.z - q.z) > Math.hypot(a.x - b.x, a.z - b.z)) [a, b] = [p, q];
    }
  }
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const axis = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
  const across = points.map((p) => (p.x - a.x) * -axis.z + (p.z - a.z) * axis.x);
  const width = Math.max(...across) - Math.min(...across);
  const radius = Math.min(CARPET_RADIUS, width / 2);
  const mid = (Math.max(...across) + Math.min(...across)) / 2;
  const carpet = createCarpetTexture();
  tiled(carpet, (2 * Math.PI * radius) / 8, (length * 0.9) / 8);
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length * 0.9, 24, 1), [
    lit(carpet),
    lit(spiralTexture()),
    lit(spiralTexture()),
  ]);
  roll.rotation.z = Math.PI / 2;
  const group = new THREE.Group();
  const holder = new THREE.Group();
  holder.add(roll);
  holder.position.set(
    (a.x + b.x) / 2 - axis.z * mid,
    base + radius,
    (a.z + b.z) / 2 + axis.x * mid,
  );
  holder.rotation.y = -Math.atan2(axis.z, axis.x);
  group.add(holder);
  return group;
}

/** A rolled carpet's end: its layers wound round, red and navy. */
function spiralTexture(): THREE.Texture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x - 7.5, y - 7.5);
      const turn = (r + Math.atan2(y - 7.5, x - 7.5) / Math.PI) % 2;
      ctx.fillStyle = r > 7.6 ? '#1f2f5a' : turn < 1 ? '#a3242c' : '#e9dcc0';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** `texture` repeating `u` × `v` times over a mesh's own texture coordinates. */
function tiled(texture: THREE.Texture, u: number, v: number): THREE.Texture {
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(Math.max(1, Math.round(u)), Math.max(1, Math.round(v)));
  return texture;
}

/**
 * A landmark beyond the camera's far plane (Jeddah's, 10–13 km away), drawn on the horizon: its
 * footprint's middle pulled in towards `centre` (the track's) to `radius`, the whole scaled with
 * it, so that from the track it stands in its real direction and looks as tall as the real one.
 */
export function onHorizon(
  object: THREE.Object3D,
  footprint: readonly Vec2[],
  centre: Vec2,
  radius: number,
): THREE.Object3D {
  const at = centroid(footprint);
  const distance = Math.hypot(at.x - centre.x, at.z - centre.z);
  if (distance <= radius) return object;
  const k = radius / distance;
  const group = new THREE.Group();
  group.add(object);
  group.scale.setScalar(k);
  group.position.set(centre.x * (1 - k), 0, centre.z * (1 - k));
  return group;
}

/** The Jeddah Tower: angular steps round, rings up, its three wings' taper (share of the way up). */
const TOWER_STEPS = 48;
const TOWER_RINGS = 16;
const TOWER_CORE = 0.42;
const TOWER_WING_TAPER = [0.22, 0.32, 0.42] as const;
/** Its unfinished top: the core above the last floor, the tower cranes (m). */
const TOWER_CORE_RISE = 18;
const CRANE_MAST = 42;
const CRANE_JIB = 58;
const CRANE_COUNTER = 20;
/** Aviation lights up its wings, this far apart (m); its lights' size on screen (px). */
const AVIATION_STEP = 60;
const TOWER_LIGHT_PX = 3;

/**
 * The Jeddah Tower (Kingdom Tower), under construction: its three wings round a core, each wing
 * tapering at its own rate (the real one's sloping faces), as high as OSM has it (376 m); glass
 * lit floor by floor in its lower part, its unclad top floors and the core above them floodlit,
 * three tower cranes; red aviation lights and white work lights that stay a few pixels wide from
 * the track, as the real ones shine from afar. Lit by itself at night: it ignores the fog.
 */
export function createJeddahTower(building: TownBuilding): THREE.Group {
  const c = centroid(building.points);
  const height = building.height;
  const r0 = Math.max(...building.points.map((p) => Math.hypot(p.x - c.x, p.z - c.z)));
  // The wings point away from the footprint's farthest corner and at ±120° from it.
  const far = building.points.reduce((a, p) =>
    Math.hypot(p.x - c.x, p.z - c.z) > Math.hypot(a.x - c.x, a.z - c.z) ? p : a,
  );
  const wing0 = Math.atan2(far.z - c.z, far.x - c.x);
  const radiusAt = (angle: number, up: number): number => {
    let wings = 0;
    TOWER_WING_TAPER.forEach((taper, k) => {
      const bump = Math.max(0, Math.cos(angle - wing0 - (k * 2 * Math.PI) / 3)) ** 3;
      wings += bump * (1 - taper * up);
    });
    return r0 * (TOWER_CORE + (1 - TOWER_CORE) * wings);
  };
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= TOWER_RINGS; j++) {
    const up = j / TOWER_RINGS;
    for (let i = 0; i <= TOWER_STEPS; i++) {
      const angle = (i / TOWER_STEPS) * Math.PI * 2;
      const r = radiusAt(angle, up);
      positions.push(c.x + Math.cos(angle) * r, up * height, c.z + Math.sin(angle) * r);
      uvs.push((i / TOWER_STEPS) * 12, up);
    }
  }
  const row = TOWER_STEPS + 1;
  for (let j = 0; j < TOWER_RINGS; j++) {
    for (let i = 0; i < TOWER_STEPS; i++) {
      const a = j * row + i;
      index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  const group = new THREE.Group();
  group.add(
    new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ map: towerGlass(), fog: false, side: THREE.DoubleSide }),
    ),
  );

  const glow = (color: string): THREE.Material =>
    new THREE.MeshBasicMaterial({ color, fog: false });
  const box = (
    material: THREE.Material,
    size: readonly [number, number, number],
    at: readonly [number, number, number],
    yaw = 0,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...at);
    mesh.rotation.y = yaw;
    return mesh;
  };
  // The core above the last floor, lit by the work lights.
  const coreRadius = r0 * TOWER_CORE * 0.8;
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(coreRadius, coreRadius, TOWER_CORE_RISE, 12),
    glow('#8d877b'),
  );
  core.position.set(c.x, height + TOWER_CORE_RISE / 2, c.z);
  group.add(core);
  const crane = glow('#d4a62a');
  const red: number[] = [];
  const work: number[] = [];
  const deck = height + TOWER_CORE_RISE;
  [0, 1, 2].forEach((k) => {
    const angle = wing0 + (k * 2 * Math.PI) / 3 + Math.PI / 3;
    const x = c.x + Math.cos(angle) * coreRadius * 0.6;
    const z = c.z + Math.sin(angle) * coreRadius * 0.6;
    const top = deck + CRANE_MAST + k * 6;
    const yaw = -(angle + 0.9 * k);
    const along = { x: Math.cos(-yaw), z: Math.sin(-yaw) };
    group.add(
      box(crane, [2.4, top - deck, 2.4], [x, (deck + top) / 2, z]),
      box(
        crane,
        [CRANE_JIB, 2, 2],
        [x + along.x * (CRANE_JIB / 2), top, z + along.z * (CRANE_JIB / 2)],
        yaw,
      ),
      box(
        crane,
        [CRANE_COUNTER, 3, 3],
        [x - along.x * (CRANE_COUNTER / 2), top, z - along.z * (CRANE_COUNTER / 2)],
        yaw,
      ),
    );
    red.push(x, top + 4, z, x + along.x * CRANE_JIB, top + 1.5, z + along.z * CRANE_JIB);
  });
  for (let k = 0; k < 6; k++) {
    const angle = (k / 6) * Math.PI * 2;
    work.push(c.x + Math.cos(angle) * coreRadius, deck, c.z + Math.sin(angle) * coreRadius);
  }
  // Red lights up each wing's edge.
  [0, 1, 2].forEach((k) => {
    const angle = wing0 + (k * 2 * Math.PI) / 3;
    for (let y = AVIATION_STEP; y < height; y += AVIATION_STEP) {
      const r = radiusAt(angle, y / height) + 1;
      red.push(c.x + Math.cos(angle) * r, y, c.z + Math.sin(angle) * r);
    }
  });
  group.add(lights(red, '#ff2a1f', TOWER_LIGHT_PX), lights(work, '#fff4d6', TOWER_LIGHT_PX));
  return group;
}

/** Lights as points of a fixed size on screen (px), whatever their distance; they ignore the fog. */
function lights(positions: readonly number[], color: string, size: number): THREE.Points {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({ color, size, sizeAttenuation: false, fog: false }),
  );
}

/**
 * The tower's glass at night: blue-grey, lit floor by floor in its lower part (fitted out), dark
 * above, its unclad top floors floodlit concrete.
 */
function towerGlass(): THREE.Texture {
  const width = 16;
  const height = 96;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const random = seededRandom(41);
  for (let y = 0; y < height; y++) {
    // Canvas rows run top down: the tower's top is row 0.
    const up = 1 - y / height;
    const floor = y % 2 === 0;
    for (let x = 0; x < width; x++) {
      const lit = floor && up < 0.6 && random() < 0.2 * (1 - up / 0.6) + 0.03;
      const unclad = up > 0.9;
      ctx.fillStyle = unclad
        ? floor
          ? '#9a9384'
          : '#6f6a60'
        : lit
          ? '#e8cf96'
          : floor
            ? '#465068'
            : '#3a4359';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** King Fahd's Fountain: its jet's height (OSM: 312 m), how much of it rises in a column. */
const KING_FAHD_HEIGHT = 312;
const KING_FAHD_COLUMN = 0.85;
/** The lit jet as seen from afar: one point every this many metres up it, this wide (px). */
const KING_FAHD_STEP = 3;
const KING_FAHD_PX = 3;

/**
 * King Fahd's Fountain, in the sea off Jeddah's Corniche: the world's tallest jet, lit white at
 * night: a column rising from a cloud of spray, its crown spreading, the water falling back in a
 * wide veil drifting with the wind. The lit jet stays a few pixels wide from the track (as the real
 * one, a bright streak on the horizon); it ignores the fog.
 */
export function createKingFahdFountain(building: TownBuilding): THREE.Group {
  const c = centroid(building.points);
  const top = KING_FAHD_HEIGHT * KING_FAHD_COLUMN;
  const water = (opacity: number): THREE.Material =>
    new THREE.MeshBasicMaterial({
      color: '#eaf4ff',
      transparent: true,
      opacity,
      fog: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  const column = new THREE.Mesh(new THREE.CylinderGeometry(14, 6, top, 10, 1, true), water(0.85));
  column.position.set(c.x, top / 2, c.z);
  const crownHeight = KING_FAHD_HEIGHT - top;
  const crown = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), water(0.55));
  crown.scale.set(30, crownHeight, 30);
  crown.position.set(c.x + 6, top, c.z);
  const veilHeight = top * 0.95;
  const veil = new THREE.Mesh(
    new THREE.CylinderGeometry(30, 85, veilHeight, 16, 1, true),
    water(0.22),
  );
  veil.position.set(c.x + 25, veilHeight / 2, c.z);
  const spray = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6), water(0.4));
  spray.scale.set(65, 18, 65);
  spray.position.set(c.x + 15, 0, c.z);
  // The jet itself, bright from afar: rising straight, bending downwind at the crown.
  const jet: number[] = [];
  for (let y = 0; y <= KING_FAHD_HEIGHT; y += KING_FAHD_STEP) {
    const bend = Math.max(0, y - top) * 0.4;
    jet.push(c.x + bend, y, c.z);
  }
  const group = new THREE.Group();
  group.add(veil, spray, column, crown, lights(jet, '#f4fbff', KING_FAHD_PX));
  return group;
}

/**
 * Silverstone's Wing (the pit and paddock building on the Hamilton Straight, after the owner's
 * photo), `length` × `depth` m: garages on the ground floor, two glass floors above, under its
 * wing-shaped roof (dark on top, white beneath, a red line along its edge, held by red trusses),
 * which sweeps up to the dark chequered media tower at one end (`towerEnd`: +1 = local +x).
 * Local frame as `createPitBuilding`'s: x along the track, the front (z = 0) towards it.
 */
export function createSilverstoneWing(
  length: number,
  depth: number,
  towerEnd: 1 | -1,
): THREE.Group {
  const group = new THREE.Group();
  const half = length / 2;
  // Garages and the glass floors above them.
  const concrete = new THREE.MeshLambertMaterial({ color: '#c9ccd0' });
  const garages = new THREE.Mesh(new THREE.BoxGeometry(length, WING_GARAGES, depth), [
    concrete,
    concrete,
    concrete,
    concrete,
    new THREE.MeshLambertMaterial({ map: tiled(createGarageTexture(), length / 6, 1) }),
    concrete,
  ]);
  garages.position.set(0, WING_GARAGES / 2, -depth / 2);
  const floors = WING_BODY - WING_GARAGES;
  const glass = new THREE.MeshLambertMaterial({
    map: tiled(createGlassFacadeTexture(), length / 5, floors / 4),
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(length, floors, depth - 2), [
    concrete,
    concrete,
    concrete,
    concrete,
    glass,
    glass,
  ]);
  body.position.set(0, WING_GARAGES + floors / 2, -depth / 2 - 1);
  group.add(garages, body);

  // The roof: a thin wing, its front edge higher than its back, rising towards the tower end.
  const rise = (x: number): number =>
    WING_ROOF + WING_SWEEP * Math.pow((towerEnd * x + half) / length, 3);
  const top: number[] = [];
  const under: number[] = [];
  const edge: number[] = [];
  const front = WING_OVERHANG;
  const back = -depth - 2;
  for (let i = 0; i < WING_SEGMENTS; i++) {
    const x0 = -half + (length * i) / WING_SEGMENTS;
    const x1 = -half + (length * (i + 1)) / WING_SEGMENTS;
    const [f0, f1] = [rise(x0) + WING_LIFT, rise(x1) + WING_LIFT];
    const [b0, b1] = [rise(x0), rise(x1)];
    top.push(x0, f0, front, x1, f1, front, x1, b1, back, x0, f0, front, x1, b1, back, x0, b0, back);
    const t = WING_THICKNESS;
    under.push(
      x0,
      f0 - t,
      front,
      x1,
      b1 - t,
      back,
      x1,
      f1 - t,
      front,
      x0,
      f0 - t,
      front,
      x0,
      b0 - t,
      back,
      x1,
      b1 - t,
      back,
    );
    edge.push(
      x0,
      f0 - t,
      front,
      x1,
      f1 - t,
      front,
      x1,
      f1,
      front,
      x0,
      f0 - t,
      front,
      x1,
      f1,
      front,
      x0,
      f0,
      front,
    );
  }
  // The white underside faces the ground's (green) light only: lit by itself too, as the real
  // one's bright soffit.
  const surface = (positions: number[], color: string, emissive = '#000000'): THREE.Mesh => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return new THREE.Mesh(
      geometry,
      new THREE.MeshLambertMaterial({ color, emissive, side: THREE.DoubleSide }),
    );
  };
  group.add(
    surface(top, '#44484f'),
    surface(under, '#ecedee', '#8e9196'),
    surface(edge, '#c8102e'),
  );
  // The glass floors' back reaches up to the roof: a wall of cladding under it.
  const fill = new THREE.Mesh(
    new THREE.BoxGeometry(length, 1, depth - 2),
    new THREE.MeshLambertMaterial({ color: '#b9bdc2' }),
  );
  fill.scale.y = WING_ROOF - WING_BODY;
  fill.position.set(0, WING_BODY + (WING_ROOF - WING_BODY) / 2, -depth / 2 - 1);
  group.add(fill);

  // Red trusses under the roof's front edge.
  const red = new THREE.MeshLambertMaterial({ color: '#b3122a' });
  for (let x = -half + WING_TRUSS / 2; x < half; x += WING_TRUSS) {
    const height = rise(x) + WING_LIFT - WING_THICKNESS - WING_BODY;
    const truss = new THREE.Mesh(new THREE.BoxGeometry(0.6, height, 0.6), red);
    truss.position.set(x, WING_BODY + height / 2, front - 1);
    truss.rotation.z = 0.25;
    group.add(truss);
  }

  // The media tower: a dark chequered wedge, its top sloping up to the roof's tip.
  const tower = new THREE.Shape();
  tower.moveTo(-WING_TOWER / 2, 0);
  tower.lineTo(WING_TOWER / 2, 0);
  tower.lineTo(WING_TOWER / 2, WING_TOWER_HEIGHT);
  tower.lineTo(-WING_TOWER / 2, WING_TOWER_HEIGHT * 0.72);
  tower.closePath();
  const wedge = new THREE.ExtrudeGeometry(tower, { depth: depth - 4, bevelEnabled: false });
  // The extrusion's UVs are metres: one chequer texture (4 × 4 cells) every 6 m.
  const chequer = createCheckerTexture(8, '#2b2d31', '#4a4d52');
  chequer.wrapS = THREE.RepeatWrapping;
  chequer.wrapT = THREE.RepeatWrapping;
  chequer.repeat.set(1 / 6, 1 / 6);
  const mesh = new THREE.Mesh(wedge, new THREE.MeshLambertMaterial({ map: chequer }));
  mesh.scale.x = towerEnd;
  mesh.position.set(towerEnd * (half - WING_TOWER / 2), 0, -depth + 2);
  group.add(mesh);
  return group;
}

/**
 * Miami's Hard Rock Stadium, the track round it, on its OSM outline (after the owner's photos): its
 * pale outer wall, the bowl's aqua seats in tiers down to the green field, the white canopy over
 * the seats and its four white masts at the corners, cables down to the canopy.
 */
export function createHardRockStadium(outline: readonly Vec2[]): THREE.Group {
  const { centre, angle, length, width } = outlineRectangle(outline);
  const h = HARD_ROCK;
  const ring = (inset: number): THREE.Shape => {
    const l = length / 2 - inset;
    const w = width / 2 - inset;
    const r = Math.max(4, Math.min(h.corner - inset / 2, l, w) * 0.9);
    const path = new THREE.Shape();
    path.moveTo(-l + r, -w);
    path.lineTo(l - r, -w);
    path.quadraticCurveTo(l, -w, l, -w + r);
    path.lineTo(l, w - r);
    path.quadraticCurveTo(l, w, l - r, w);
    path.lineTo(-l + r, w);
    path.quadraticCurveTo(-l, w, -l, w - r);
    path.lineTo(-l, -w + r);
    path.quadraticCurveTo(-l, -w, -l + r, -w);
    return path;
  };
  // A ring between two insets, `bottom` to `top` m up (the shape lies flat, extruded upwards).
  const band = (
    outer: number,
    inner: number,
    bottom: number,
    top: number,
    material: THREE.Material,
  ): THREE.Mesh => {
    const shape = ring(outer);
    shape.holes.push(ring(inner));
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: top - bottom,
      bevelEnabled: false,
      curveSegments: 6,
    });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, bottom, 0);
    return new THREE.Mesh(geometry, material);
  };
  const group = new THREE.Group();
  const concrete = new THREE.MeshLambertMaterial({ color: '#d6d9dc' });
  const seats = new THREE.MeshLambertMaterial({ color: '#1f97a3' });
  const white = new THREE.MeshLambertMaterial({ color: '#f5f6f7', emissive: '#3a3d40' });
  group.add(band(h.inset, h.inset + 3, 0, h.wall, concrete));
  // The tiers, stepping down from under the canopy to the field.
  for (let k = 0; k < h.tiers; k++) {
    const outer = h.inset + 3 + k * h.tierDepth;
    group.add(band(outer, outer + h.tierDepth, 0, h.wall * (1 - k / h.tiers), seats));
  }
  const field = new THREE.Mesh(
    new THREE.ShapeGeometry(ring(h.field)),
    new THREE.MeshLambertMaterial({ color: '#3f8d3a' }),
  );
  field.geometry.rotateX(-Math.PI / 2);
  field.position.y = 0.3;
  group.add(field);
  group.add(band(h.inset - 1, h.opening, h.canopy, h.canopy + h.canopyThickness, white));
  // Columns under the canopy's outer edge, every ~25 m round the wall.
  const posts = new THREE.MeshLambertMaterial({ color: '#e9ebed' });
  const l = length / 2 - h.inset;
  const w = width / 2 - h.inset;
  for (const [x0, z0, x1, z1] of [
    [-l, -w, l, -w],
    [l, -w, l, w],
    [l, w, -l, w],
    [-l, w, -l, -w],
  ] as const) {
    const count = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / 25));
    for (let i = 1; i < count; i++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1.2, h.canopy - h.wall, 1.2), posts);
      post.position.set(
        x0 + ((x1 - x0) * i) / count,
        (h.canopy + h.wall) / 2,
        z0 + ((z1 - z0) * i) / count,
      );
      group.add(post);
    }
  }
  // The four masts and their cables down to the canopy.
  const cable = new THREE.MeshLambertMaterial({ color: '#5d6166' });
  const up = new THREE.Vector3(0, 1, 0);
  for (const [sx, sz] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const) {
    const x = sx * (length / 2 - h.mastInset);
    const z = sz * (width / 2 - h.mastInset);
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(h.mastRadius * 0.3, h.mastRadius, h.mast, 10),
      white,
    );
    mast.position.set(x, h.mast / 2, z);
    group.add(mast);
    const top = new THREE.Vector3(x, h.mast * 0.92, z);
    for (let k = 0; k < h.cables; k++) {
      // Fanned out over the canopy, along both sides from the corner.
      const along = (k + 1) / (h.cables + 1);
      const end = new THREE.Vector3(
        k % 2 === 0 ? x - sx * along * (length / 2) : x,
        h.canopy + h.canopyThickness,
        k % 2 === 0 ? z : z - sz * along * (width / 2),
      );
      const span = end.clone().sub(top);
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, span.length(), 4), cable);
      wire.position.copy(top.clone().add(end).multiplyScalar(0.5));
      wire.quaternion.setFromUnitVectors(up, span.normalize());
      group.add(wire);
    }
  }
  group.position.set(centre.x, 0, centre.z);
  group.rotation.y = -angle;
  return group;
}

/**
 * The smallest rectangle round an outline (tried every degree): its centre, the angle of its long
 * side (radians from +x towards +z) and its sides.
 */
export function outlineRectangle(outline: readonly Vec2[]): {
  readonly centre: Vec2;
  readonly angle: number;
  readonly length: number;
  readonly width: number;
} {
  let best = { area: Infinity, centre: { x: 0, z: 0 }, angle: 0, length: 0, width: 0 };
  for (let degree = 0; degree < 90; degree++) {
    const a = (degree * Math.PI) / 180;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const us = outline.map((p) => p.x * c + p.z * s);
    const vs = outline.map((p) => -p.x * s + p.z * c);
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    const area = (u1 - u0) * (v1 - v0);
    if (area >= best.area) continue;
    const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
    const long = u1 - u0 >= v1 - v0;
    best = {
      area,
      centre: { x: u * c - v * s, z: u * s + v * c },
      angle: long ? a : a + Math.PI / 2,
      length: Math.max(u1 - u0, v1 - v0),
      width: Math.min(u1 - u0, v1 - v0),
    };
  }
  return best;
}
