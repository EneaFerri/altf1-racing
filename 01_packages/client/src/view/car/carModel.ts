import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAR_WHEELS } from '@altf1/shared';
import { LOOSE_TREAD, WHEEL_RADIUS } from '../carDamageLook';
import type { Livery } from '../pixelTexture';
import { qualitySettings } from '../quality';
import { loft, type LoftMesh, type LoftStation } from './loft';

/**
 * The F1 car's geometry, a port of the macOS app's `CarEntity.swift` (after the owner's photos):
 * the lofted body (a long thin nose, the bulkhead ahead of the open cockpit, the airbox behind the
 * driver's head, the engine cover sloping to the gearbox, the sidepods narrowing to the rear, a
 * wide floor), multi-element wings, the rain light, suspension, halo, mirrors, the driver (helmet,
 * arms on the wheel, legs) and 18-inch wheels. Local axes as the simulation's: forward −Z, right
 * +X, up +Y. Every part's colour is baked into its vertices and the parts are merged by finish,
 * so a car is a few draw calls; made once per livery and shared by every car wearing it.
 */

/**
 * How a part is drawn (CarView's materials): `gloss` paint and carbon, `matte` rubber, cloth and
 * the floor, `glow` lit displays; `lamp` the red lights (lit in a night race or the rain), `halo`
 * their glow, `band` the tyres' compound band.
 */
export type Finish = 'gloss' | 'matte' | 'glow' | 'lamp' | 'halo' | 'band';

/** A set of parts merged by finish. */
export type Merged = Partial<Record<Finish, THREE.BufferGeometry>>;

type Vec3 = readonly [number, number, number];

/** One wheel: its pivot (steers, squashes when flat), the parts on its spinner, its loose tread. */
export interface WheelModel {
  readonly position: Vec3;
  readonly steers: boolean;
  /** On the spinner: the tyre (rubber, band, the dark cover), hidden when punctured. */
  readonly tyre: Merged;
  /** On the spinner: the rim, the nut and a spoke, always shown. */
  readonly hub: Merged;
  /** On the pivot: the brake duct (steers with the wheel, never spins). */
  readonly duct: Merged;
  /** On the pivot: the loose tread of a puncture (shown only then). */
  readonly tread: THREE.BufferGeometry;
}

export interface CarModel {
  readonly body: Merged;
  /** The front wing's halves (left, right), each round its hinge at the nose. */
  readonly frontWing: readonly [Merged, Merged];
  readonly frontHinges: readonly [Vec3, Vec3];
  /** The rear wing round its axle: it tilts and breaks off as one. */
  readonly rearWing: Merged;
  readonly rearAxle: Vec3;
  /** The steering wheel, round its own centre; its mount's place and tilt. */
  readonly steeringWheel: Merged;
  readonly wheelMount: { readonly position: Vec3; readonly tilt: number };
  readonly wheels: readonly WheelModel[];
}

const FRONT_HINGE = (side: number): Vec3 => [side * 0.06, 0.12, -2.65];
const REAR_AXLE: Vec3 = [0, 1.0, 1.95];
const WHEEL_MOUNT = { position: [0, 0.79, -0.5] as Vec3, tilt: -0.35 };
/** Front and rear tyres' widths (m). */
const TYRE_WIDTH = { front: 0.37, rear: 0.45 } as const;

/** The fixed colours (sRGB), set for the web's lights. */
const COLOURS = {
  carbon: '#1d1d20',
  floor: '#161618',
  inlet: '#060606',
  seat: '#0b0b0b',
  glove: '#151515',
  helmet: '#f2c70d',
  visor: '#141416',
  titanium: '#202022',
  glass: '#a0a4a8',
  rubber: '#141414',
  cover: '#1f1f22',
  rim: '#8c8f94',
  nut: '#d91a14',
  display: '#268ce6',
  shiftGreen: '#1ae633',
  shiftRed: '#f21a1a',
  shiftBlue: '#334dff',
  lamp: '#ffffff',
} as const;

/** A colour from sRGB hex, `scale`d in sRGB (the race suit: the livery, darker). */
function colour(hex: string, scale = 1): THREE.Color {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Color().setRGB(
    (((n >> 16) & 255) / 255) * scale,
    (((n >> 8) & 255) / 255) * scale,
    ((n & 255) / 255) * scale,
    THREE.SRGBColorSpace,
  );
}

const fixed = Object.fromEntries(
  Object.entries(COLOURS).map(([name, hex]) => [name, colour(hex)]),
) as Record<keyof typeof COLOURS, THREE.Color>;

/** A lofted mesh as a geometry. */
function loftGeometry(mesh: LoftMesh): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
  geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  return geometry;
}

/** Collects parts (geometry, finish, colour), relative to `origin`, and merges them by finish. */
class Parts {
  private readonly pieces: { geometry: THREE.BufferGeometry; finish: Finish; tint: THREE.Color }[] =
    [];

  constructor(
    private readonly detail: number,
    private readonly origin: Vec3 = [0, 0, 0],
  ) {}

  /** `count` segments at full detail, fewer on Balanced. */
  n(count: number): number {
    return Math.max(6, Math.round(count * this.detail));
  }

  add(
    geometry: THREE.BufferGeometry,
    finish: Finish,
    tint: THREE.Color,
    matrix?: THREE.Matrix4,
  ): this {
    geometry.deleteAttribute('uv');
    // Merged only with others alike: every part indexed (RoundedBoxGeometry comes without).
    if (!geometry.index) {
      const count = geometry.getAttribute('position').count;
      geometry.setIndex(Array.from({ length: count }, (_, i) => i));
    }
    if (matrix) geometry.applyMatrix4(matrix);
    geometry.translate(-this.origin[0], -this.origin[1], -this.origin[2]);
    this.pieces.push({ geometry, finish, tint });
    return this;
  }

  loft(
    stations: readonly LoftStation[],
    rows: number,
    around: number,
    finish: Finish,
    tint: THREE.Color,
  ): this {
    return this.add(loftGeometry(loft(stations, this.n(rows), this.n(around))), finish, tint);
  }

  /**
   * A wing element across the car: at each station along its span (`x`, ascending), its chord,
   * thickness, height and fore-aft centre (`z`); an elliptical section, so it reads as an aerofoil.
   * Lofted along the span, then turned so the span runs across the car.
   */
  wing(
    stations: readonly { x: number; chord: number; thick: number; y: number; z: number }[],
    finish: Finish,
    tint: THREE.Color,
  ): this {
    const mesh = loft(
      stations.map((s) => ({
        z: s.x,
        width: s.chord,
        height: s.thick,
        centerY: s.y,
        centerX: -s.z,
        exponent: 2.2,
      })),
      this.n(24),
      this.n(20),
    );
    // +90° about Y: the loft's z (the span) becomes the car's x, its x the car's −z.
    return this.add(
      loftGeometry(mesh),
      finish,
      tint,
      new THREE.Matrix4().makeRotationY(Math.PI / 2),
    );
  }

  /** A box `size` with rounded edges (`radius`), at `position`, optionally turned. */
  box(
    size: Vec3,
    position: Vec3,
    radius: number,
    finish: Finish,
    tint: THREE.Color,
    rotation?: THREE.Euler,
  ): this {
    const r = Math.min(radius, Math.min(...size) / 2 - 1e-4);
    const geometry =
      r > 0.002
        ? new RoundedBoxGeometry(size[0], size[1], size[2], this.detail < 1 ? 1 : 2, r)
        : new THREE.BoxGeometry(...size);
    const matrix = new THREE.Matrix4().makeRotationFromEuler(rotation ?? new THREE.Euler());
    matrix.setPosition(...position);
    return this.add(geometry, finish, tint, matrix);
  }

  /** A bar from `a` to `b` (along it, `width` × `height` across), its ends rounded. */
  bar(a: Vec3, b: Vec3, width: number, height: number, finish: Finish, tint: THREE.Color): this {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...b);
    const length = from.distanceTo(to);
    const along = to.clone().sub(from).normalize();
    const up = Math.abs(along.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const matrix = new THREE.Matrix4().lookAt(from, to, up);
    matrix.setPosition(from.add(to).multiplyScalar(0.5));
    const r = Math.min(width, height) * 0.45;
    const geometry = new RoundedBoxGeometry(width, height, length + width * 0.6, 1, r);
    return this.add(geometry, finish, tint, matrix);
  }

  sphere(radius: number, position: Vec3, finish: Finish, tint: THREE.Color): this {
    const geometry = new THREE.SphereGeometry(radius, this.n(20), this.n(14));
    return this.add(geometry, finish, tint, new THREE.Matrix4().makeTranslation(...position));
  }

  /** A cylinder `radius` × `height` along `axis`, at `position`. */
  cylinder(
    radius: number,
    height: number,
    axis: 'x' | 'z',
    position: Vec3,
    finish: Finish,
    tint: THREE.Color,
  ): this {
    const geometry = new THREE.CylinderGeometry(radius, radius, height, this.n(32));
    const matrix =
      axis === 'x'
        ? new THREE.Matrix4().makeRotationZ(Math.PI / 2)
        : new THREE.Matrix4().makeRotationX(Math.PI / 2);
    matrix.setPosition(...position);
    return this.add(geometry, finish, tint, matrix);
  }

  /** The parts merged by finish, each vertex coloured by its part. */
  build(): Merged {
    const out: Merged = {};
    const finishes = new Set(this.pieces.map((p) => p.finish));
    for (const finish of finishes) {
      const pieces = this.pieces.filter((p) => p.finish === finish);
      for (const { geometry, tint } of pieces) {
        const count = geometry.getAttribute('position').count;
        const colours = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) colours.set([tint.r, tint.g, tint.b], i * 3);
        geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
      }
      const merged = mergeGeometries(pieces.map((p) => p.geometry));
      for (const { geometry } of pieces) geometry.dispose();
      if (merged) out[finish] = merged;
    }
    return out;
  }
}

/** The body's lofts: the spine, the sidepods, the cockpit's walls, the floor. */
function addBodies(parts: Parts, paint: THREE.Color): void {
  type S = LoftStation;
  const s = (z: number, width: number, height: number, centerY: number, exponent?: number): S => ({
    z,
    width,
    height,
    centerY,
    ...(exponent !== undefined && { exponent }),
  });
  // The spine: nose → bulkhead (top 0.76) → the open cockpit (down to 0.45) → the airbox behind
  // the head (1.02) → the engine cover → the gearbox.
  const spine: S[] = [
    s(-2.86, 0.14, 0.09, 0.27),
    s(-2.55, 0.24, 0.15, 0.31),
    s(-2.0, 0.36, 0.24, 0.39),
    s(-1.4, 0.52, 0.36, 0.47),
    s(-0.9, 0.74, 0.46, 0.53),
    s(-0.68, 0.82, 0.48, 0.52),
    s(-0.56, 0.82, 0.24, 0.33),
    s(0.1, 0.82, 0.24, 0.33),
    s(0.24, 0.8, 0.58, 0.5),
    s(0.42, 0.6, 0.82, 0.62),
    s(0.75, 0.52, 0.68, 0.58),
    s(1.2, 0.42, 0.5, 0.52),
    s(1.65, 0.32, 0.34, 0.44),
    s(2.1, 0.22, 0.22, 0.37),
  ];
  // The sidepods: wide at the inlets, narrowing and dropping to the rear (the coke bottle).
  const sidepods: S[] = [
    s(-0.72, 0.9, 0.2, 0.44, 3),
    s(-0.6, 1.52, 0.4, 0.46, 3.2),
    s(-0.1, 1.62, 0.42, 0.44, 3.2),
    s(0.5, 1.42, 0.34, 0.38, 3),
    s(1.0, 0.98, 0.26, 0.31, 3),
    s(1.55, 0.5, 0.16, 0.25, 3),
  ];
  // The cockpit's side walls, up to the driver's shoulders, open between them.
  const wall = (x: number): S[] => [
    { z: -0.66, width: 0.08, height: 0.3, centerY: 0.6, centerX: x * 0.96 },
    { z: -0.5, width: 0.13, height: 0.34, centerY: 0.6, centerX: x },
    { z: 0.12, width: 0.13, height: 0.34, centerY: 0.6, centerX: x },
    { z: 0.3, width: 0.1, height: 0.36, centerY: 0.62, centerX: x * 0.9 },
  ];
  // The floor: wide between the wheels, narrower past the rear ones.
  const floor: S[] = [
    s(-1.05, 1.1, 0.035, 0.075, 8),
    s(-0.7, 1.76, 0.035, 0.075, 8),
    s(0.85, 1.76, 0.035, 0.075, 8),
    s(1.1, 1.3, 0.035, 0.075, 8),
    s(1.9, 1.0, 0.035, 0.075, 8),
  ];
  parts
    .loft(spine, 90, 48, 'gloss', paint)
    .loft(sidepods, 90, 48, 'gloss', paint)
    .loft(wall(-0.36), 24, 24, 'gloss', paint)
    .loft(wall(0.36), 24, 24, 'gloss', paint)
    .loft(floor, 30, 32, 'matte', fixed.floor);
}

/** The body: everything that never moves on the car. */
function buildBody(detail: number, paint: THREE.Color, accent: THREE.Color, suit: THREE.Color) {
  const parts = new Parts(detail);
  const { carbon, inlet } = fixed;
  addBodies(parts, paint);
  // (size, position, corner radius, finish, colour)
  const boxes: [Vec3, Vec3, number, Finish, THREE.Color][] = [
    [[0.16, 0.08, 0.2], [0, 0.27, -2.82], 0.035, 'gloss', accent], // nose tip
    // Sidepod inlets.
    [[0.28, 0.16, 0.05], [-0.6, 0.53, -0.6], 0.04, 'matte', inlet],
    [[0.28, 0.16, 0.05], [0.6, 0.53, -0.6], 0.04, 'matte', inlet],
    // Airbox over the driver's head, its inlet and the T-cam on top.
    [[0.26, 0.15, 0.04], [0, 0.93, 0.3], 0.05, 'matte', inlet],
    [[0.2, 0.035, 0.06], [0, 1.065, 0.44], 0.012, 'gloss', carbon],
    [[0.02, 0.18, 0.75], [0, 0.9, 1.1], 0.008, 'gloss', paint], // shark fin
    // Rear wing's pylon and the crash structure under the gearbox, carrying the rain light.
    [[0.05, 0.55, 0.14], [0, 0.74, 1.98], 0.02, 'gloss', carbon],
    [[0.13, 0.12, 0.42], [0, 0.33, 2.1], 0.04, 'gloss', carbon],
    // The floor's edges, turned up.
    [[0.015, 0.06, 1.3], [-0.88, 0.11, 0.1], 0.006, 'gloss', carbon],
    [[0.015, 0.06, 1.3], [0.88, 0.11, 0.1], 0.006, 'gloss', carbon],
  ];
  for (const [size, position, radius, finish, tint] of boxes) {
    parts.box(size, position, radius, finish, tint);
  }
  // The rain light under the gearbox and its glow.
  parts.cylinder(0.055, 0.04, 'z', [0, 0.33, 2.32], 'lamp', fixed.lamp);
  parts.add(
    new THREE.PlaneGeometry(0.26, 0.26),
    'halo',
    fixed.lamp,
    new THREE.Matrix4().makeTranslation(0, 0.33, 2.36),
  );
  // Thin pylons from the nose down to the front wing.
  for (const side of [-1, 1]) {
    parts.bar([side * 0.07, 0.27, -2.45], [side * 0.12, 0.13, -2.62], 0.025, 0.06, 'gloss', carbon);
  }
  // The beam wing, low between the rear wheels.
  parts.wing(
    [-0.5, 0, 0.5].map((x) => ({
      x,
      chord: 0.22,
      thick: 0.035,
      y: 0.52 + (Math.abs(x) < 0.1 ? 0.01 : 0),
      z: 2.06,
    })),
    'gloss',
    carbon,
  );
  addDiffuser(parts);
  addSuspension(parts);
  addCockpit(parts, suit);
  addHalo(parts);
  addMirrors(parts, paint);
  return parts.build();
}

/** The diffuser: the floor's tail ramping up behind the rear axle, split by strakes. */
function addDiffuser(parts: Parts): void {
  const ramp = new THREE.Euler(-0.26, 0, 0);
  const pieces: [Vec3, Vec3][] = [
    [
      [1.0, 0.02, 0.62],
      [0, 0.17, 1.82],
    ],
    ...[-0.5, 0.5].map((x): [Vec3, Vec3] => [
      [0.014, 0.16, 0.56],
      [x, 0.24, 1.84],
    ]),
    ...[-0.3, 0.3, -0.12, 0.12].map((x): [Vec3, Vec3] => [
      [0.012, 0.12, 0.5],
      [x, 0.23, 1.84],
    ]),
  ];
  for (const [size, position] of pieces) {
    parts.box(size, position, 0.005, 'gloss', fixed.carbon, ramp);
  }
}

/** Wishbones and push rods from the chassis to each wheel's hub (the wheels steer inside). */
function addSuspension(parts: Parts): void {
  for (const wheel of CAR_WHEELS) {
    const side = Math.sign(wheel.side);
    const z = -wheel.ahead;
    const inner = wheel.ahead > 0 ? 0.3 : 0.2;
    const hub = (y: number): Vec3 => [side * 0.74, y, z];
    for (const [y, hubY] of [
      [0.55, 0.5],
      [0.3, 0.22],
    ] as const) {
      for (const dz of [-0.22, 0.22]) {
        parts.bar([side * inner, y, z + dz], hub(hubY), 0.03, 0.02, 'gloss', fixed.carbon);
      }
    }
    parts.bar([side * inner, 0.6, z + 0.1], hub(0.25), 0.025, 0.025, 'gloss', fixed.carbon);
  }
}

/** The driver in the open cockpit: seat, legs under the bulkhead, torso, arms to the grips, helmet. */
function addCockpit(parts: Parts, suit: THREE.Color): void {
  parts.box([0.46, 0.04, 0.55], [0, 0.46, 0], 0.02, 'matte', fixed.seat);
  // Legs: from the hips forward and slightly up, under the bulkhead to the pedals.
  for (const side of [-1, 1]) {
    parts.bar([side * 0.1, 0.53, 0.02], [side * 0.12, 0.62, -0.5], 0.15, 0.15, 'matte', suit);
    parts.bar([side * 0.12, 0.62, -0.5], [side * 0.1, 0.52, -1.2], 0.13, 0.13, 'matte', suit);
  }
  // Torso, reclined, and the arms reaching the grips.
  parts.bar([0, 0.52, 0.12], [0, 0.76, 0], 0.36, 0.2, 'matte', suit);
  for (const side of [-1, 1]) {
    const shoulder: Vec3 = [side * 0.19, 0.74, 0];
    const elbow: Vec3 = [side * 0.24, 0.7, -0.26];
    const grip: Vec3 = [side * 0.12, 0.78, -0.47];
    parts.bar(shoulder, elbow, 0.07, 0.07, 'matte', suit);
    parts.bar(elbow, grip, 0.06, 0.06, 'matte', suit);
    parts.sphere(0.045, grip, 'matte', fixed.glove);
  }
  parts.sphere(0.14, [0, 0.88, 0.04], 'gloss', fixed.helmet);
  parts.box([0.2, 0.06, 0.06], [0, 0.89, -0.08], 0.025, 'gloss', fixed.visor);
}

/**
 * The halo: a titanium hoop over the driver's head, from its two mounts behind the cockpit round
 * to the centre pillar ahead of it, which drops onto the bulkhead.
 */
function addHalo(parts: Parts): void {
  // Round the hoop: θ = 0 ahead, ±125° at the mounts; it rises towards the front.
  const point = (degrees: number): Vec3 => {
    const theta = (degrees * Math.PI) / 180;
    return [
      0.36 * Math.sin(theta),
      0.86 + 0.14 * Math.cos(theta * 0.75),
      -0.3 - 0.4 * Math.cos(theta),
    ];
  };
  const { titanium } = fixed;
  const steps = parts.n(20);
  let previous = point(-125);
  for (let step = 1; step <= steps; step++) {
    const next = point(-125 + (250 * step) / steps);
    parts.bar(previous, next, 0.07, 0.045, 'gloss', titanium);
    previous = next;
  }
  const front = point(0);
  parts.bar(front, [0, 0.72, front[2] - 0.18], 0.06, 0.05, 'gloss', titanium);
  for (const side of [-1, 1]) {
    const end = point(side * 125);
    parts.bar(end, [end[0] + side * 0.05, 0.74, end[2] + 0.05], 0.06, 0.05, 'gloss', titanium);
  }
}

/** The two wing mirrors on stalks over the sidepods, glass facing back. */
function addMirrors(parts: Parts, paint: THREE.Color): void {
  for (const side of [-1, 1]) {
    const x = side * 0.62;
    parts.bar([side * 0.42, 0.6, -0.45], [x, 0.84, -0.5], 0.025, 0.025, 'gloss', fixed.carbon);
    parts.box([0.22, 0.085, 0.09], [x, 0.86, -0.5], 0.03, 'gloss', paint);
    parts.box([0.19, 0.06, 0.005], [x, 0.86, -0.452], 0.01, 'gloss', fixed.glass);
  }
}

/**
 * One half of the front wing (`side` −1 left, 1 right), round its hinge at the nose: a main plane
 * and three flaps sweeping across, each element's height curving along the span, the endplate.
 */
function buildFrontWingHalf(
  detail: number,
  side: number,
  paint: THREE.Color,
  accent: THREE.Color,
): Merged {
  const parts = new Parts(detail, FRONT_HINGE(side));
  // Span stations from the nose out to the endplate (|x|).
  const span = [0.07, 0.3, 0.6, 0.85, 0.97];
  const element = (
    chord: number,
    thick: number,
    z: number,
    heights: number[],
    tint: THREE.Color,
  ): void => {
    const stations = span.map((x, i) => ({ x: side * x, chord, thick, y: heights[i]!, z }));
    if (side < 0) stations.reverse();
    parts.wing(stations, 'gloss', tint);
  };
  element(0.42, 0.032, -2.74, [0.105, 0.1, 0.095, 0.095, 0.1], fixed.carbon);
  element(0.2, 0.022, -2.58, [0.2, 0.17, 0.15, 0.155, 0.17], paint);
  element(0.16, 0.02, -2.48, [0.26, 0.22, 0.2, 0.205, 0.225], accent);
  element(0.12, 0.018, -2.4, [0.31, 0.27, 0.245, 0.25, 0.275], paint);
  // The endplate: carbon, its top edge in the paint.
  parts.box([0.022, 0.26, 0.56], [side * 0.985, 0.19, -2.62], 0.01, 'gloss', fixed.carbon);
  parts.box([0.026, 0.03, 0.4], [side * 0.985, 0.32, -2.6], 0.01, 'gloss', paint);
  return parts.build();
}

/**
 * The rear wing round its axle: the endplates with their lights, the main plane and the flap,
 * lofted with a slight spoon, the DRS pod between them.
 */
function buildRearWing(detail: number, paint: THREE.Color): Merged {
  const parts = new Parts(detail, REAR_AXLE);
  const span = [-0.69, -0.35, 0, 0.35, 0.69];
  const elements: [number, number, number, number[], THREE.Color][] = [
    [0.42, 0.055, 1.97, [0.99, 1.005, 1.015, 1.005, 0.99], fixed.carbon],
    [0.24, 0.035, 1.84, [1.165, 1.175, 1.18, 1.175, 1.165], paint],
  ];
  for (const [chord, thick, z, heights, tint] of elements) {
    parts.wing(
      span.map((x, i) => ({ x, chord, thick, y: heights[i]!, z })),
      'gloss',
      tint,
    );
  }
  for (const side of [-1, 1]) {
    parts.box([0.022, 0.52, 0.5], [side * 0.7, 1.0, 1.95], 0.1, 'gloss', fixed.carbon);
    parts.box([0.02, 0.22, 0.02], [side * 0.7, 0.72, 2.36], 0.008, 'lamp', fixed.lamp);
    parts.add(
      new THREE.PlaneGeometry(0.07, 0.5),
      'halo',
      fixed.lamp,
      new THREE.Matrix4().makeTranslation(side * 0.7, 0.72, 2.38),
    );
  }
  parts.box([0.07, 0.12, 0.12], [0, 1.09, 1.9], 0.02, 'gloss', fixed.carbon); // DRS pod
  return parts.build();
}

/** The steering wheel, round its centre: body, grips, display and shift lights (green, red, blue). */
function buildSteeringWheel(detail: number): Merged {
  const parts = new Parts(detail);
  parts
    .box([0.2, 0.1, 0.035], [0, 0, 0], 0.012, 'gloss', fixed.carbon)
    .box([0.045, 0.13, 0.05], [-0.12, -0.005, 0], 0.012, 'matte', fixed.glove)
    .box([0.045, 0.13, 0.05], [0.12, -0.005, 0], 0.012, 'matte', fixed.glove)
    .box([0.08, 0.04, 0.006], [0, 0.005, 0.02], 0.002, 'glow', fixed.display);
  const lights = [
    fixed.shiftGreen,
    fixed.shiftGreen,
    fixed.shiftRed,
    fixed.shiftRed,
    fixed.shiftBlue,
  ];
  lights.forEach((tint, i) => {
    parts.box([0.011, 0.008, 0.006], [(i - 2) * 0.017, 0.038, 0.02], 0, 'glow', tint);
  });
  return parts.build();
}

/**
 * A tyre `width` wide along its axle (x): full radius across the tread, rounded shoulders down to
 * the sidewalls.
 */
function tyreStations(width: number): LoftStation[] {
  const r = WHEEL_RADIUS;
  const profile = [
    [-0.5, 0.86],
    [-0.45, 0.94],
    [-0.36, 0.985],
    [-0.2, 1],
    [0.2, 1],
    [0.36, 0.985],
    [0.45, 0.94],
    [0.5, 0.86],
  ] as const;
  return profile.map(([along, k]) => ({
    z: along * width,
    width: 2 * r * k,
    height: 2 * r * k,
    centerY: 0,
    exponent: 2,
  }));
}

/**
 * A torn-off tread `width` wide along x (the axle): an open band 3 cm thick, wider than the wheel
 * (`LOOSE_TREAD`), its outside, inside and both edges.
 */
function looseTreadGeometry(width: number, around: number): THREE.BufferGeometry {
  const outer = WHEEL_RADIUS * LOOSE_TREAD;
  const inner = outer - 0.03;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  /** A strip round the axle from (radius a, x a) to (radius b, x b), facing `normal(θ)`. */
  const strip = (ra: number, xa: number, rb: number, xb: number, normal: (t: number) => Vec3) => {
    const first = positions.length / 3;
    for (let j = 0; j <= around; j++) {
      const theta = (2 * Math.PI * j) / around;
      const [c, s] = [Math.cos(theta), Math.sin(theta)];
      positions.push(xa, ra * s, ra * c, xb, rb * s, rb * c);
      normals.push(...normal(theta), ...normal(theta));
    }
    for (let j = 0; j < around; j++) {
      const a = first + 2 * j;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  };
  const half = width / 2;
  const out = (t: number): Vec3 => [0, Math.sin(t), Math.cos(t)];
  strip(outer, -half, outer, half, out); // the tread's face
  strip(inner, half, inner, -half, (t) => {
    const [x, y, z] = out(t);
    return [-x, -y, -z];
  }); // its inside, seen through the gap
  strip(inner, half, outer, half, () => [1, 0, 0]); // the edges
  strip(outer, -half, inner, -half, () => [-1, 0, 0]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** One wheel `width` wide on the car's `side` (−1 left, 1 right): see `WheelModel`. */
function buildWheel(detail: number, width: number, side: number) {
  const r = WHEEL_RADIUS;
  const tyre = new Parts(detail);
  tyre.add(
    loftGeometry(loft(tyreStations(width), tyre.n(16), tyre.n(56))),
    'matte',
    fixed.rubber,
    new THREE.Matrix4().makeRotationY(Math.PI / 2),
  );
  // The sidewall's band, the rim's rubber lip, the dark cover (all hidden when punctured).
  tyre
    .cylinder(r * 0.84, width + 0.004, 'x', [0, 0, 0], 'band', fixed.lamp)
    .cylinder(r * 0.77, width + 0.008, 'x', [0, 0, 0], 'matte', fixed.rubber)
    .cylinder(r * 0.64, width + 0.018, 'x', [0, 0, 0], 'gloss', fixed.cover);
  // The rim, the wheel nut and a spoke to show the wheel turn.
  const hub = new Parts(detail)
    .cylinder(r * 0.7, width + 0.012, 'x', [0, 0, 0], 'gloss', fixed.rim)
    .cylinder(r * 0.1, width + 0.032, 'x', [0, 0, 0], 'gloss', fixed.nut)
    .box([width + 0.024, 0.035, r * 1.1], [0, 0, 0], 0.01, 'gloss', fixed.cover);
  const duct = new Parts(detail).box(
    [0.1, 0.24, 0.3],
    [-side * (width / 2 + 0.06), 0, 0],
    0.03,
    'gloss',
    fixed.carbon,
  );
  return {
    tyre: tyre.build(),
    hub: hub.build(),
    duct: duct.build(),
    tread: looseTreadGeometry(width * 0.85, Math.max(16, Math.round(40 * detail))),
  };
}

const models = new Map<string, CarModel>();

/**
 * The car in `livery` at the graphics quality's detail (Balanced: fewer segments), made once per
 * page and livery: never dispose its geometries.
 */
export function carModel(livery: Livery): CarModel {
  const detail = qualitySettings().carDetail;
  const accentHex = livery.accent ?? '#f4f4f4';
  const key = `${detail}|${livery.body}|${accentHex}`;
  let model = models.get(key);
  if (model) return model;
  const paint = colour(livery.body);
  const accent = colour(accentHex);
  // The race suit: the team's colour, darker, so it reads apart from the bodywork.
  const suit = colour(livery.body, 0.55);
  model = {
    body: buildBody(detail, paint, accent, suit),
    frontWing: [
      buildFrontWingHalf(detail, -1, paint, accent),
      buildFrontWingHalf(detail, 1, paint, accent),
    ],
    frontHinges: [FRONT_HINGE(-1), FRONT_HINGE(1)],
    rearWing: buildRearWing(detail, paint),
    rearAxle: REAR_AXLE,
    steeringWheel: buildSteeringWheel(detail),
    wheelMount: WHEEL_MOUNT,
    wheels: CAR_WHEELS.map(({ ahead, side }) => {
      const steers = ahead > 0;
      const width = steers ? TYRE_WIDTH.front : TYRE_WIDTH.rear;
      return {
        position: [side, WHEEL_RADIUS, -ahead] as Vec3,
        steers,
        ...buildWheel(detail, width, Math.sign(side)),
      };
    }),
  };
  models.set(key, model);
  return model;
}
