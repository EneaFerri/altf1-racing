import * as THREE from 'three';
import type { Track } from '@altf1/shared';
import { finishSurface } from '../textures/props';
import { signSheets, signSpots, type Sign } from '../textures/signs';
import { concreteSurface } from '../textures/track';
import { surfaceMaterial } from '../textures/surface';
import type { Ground } from './onGround';
import type { CircuitProps, Finish, P3, Prop, Solid } from './props/solids';

// A circuit's own props (props/<id>.ts) as meshes: one per finish (few draw calls). The Mac draws
// the same data with PBR materials (`PropsGeometry.swift`).

/** Metres per repeat of each pattern, unless the finish has its own `tile`. */
const TILE: Record<NonNullable<Finish['pattern']>, number> = {
  plain: 1,
  concrete: 4,
  glass: 3.4,
  windows: 3.4,
  crowd: 8.8,
  panels: 4,
  lattice: 4,
  screen: 1,
  brick: 3,
  tiles: 3,
  vitrine: 2.7,
};
/** Marks the finishes of the props on the horizon (`Prop.far`): their own meshes. */
const FAR = 'far:';
/** Bays per repeat of a lit facade (`drawLitWindows`). */
const LIT_BAYS = 8;

export function createProps(
  circuit: CircuitProps,
  props: readonly Prop[],
  ground: Ground,
): THREE.Group {
  const meshes = new Map<string, Mesh>();
  const signs: { sign: Sign; frame: THREE.Matrix4 }[] = [];
  for (const prop of props) {
    const level = prop.level ?? ground(prop.at);
    const frame = new THREE.Matrix4()
      .makeRotationY(prop.yaw)
      .setPosition(prop.at.x, level, prop.at.z);
    for (const solid of prop.solids) {
      if (solid.kind === 'sign') {
        signs.push({ sign: solid, frame });
        continue;
      }
      for (const part of parts(solid)) {
        const key = prop.far ? `${FAR}${part.finish}` : part.finish;
        const mesh = meshes.get(key) ?? new Mesh();
        meshes.set(key, mesh);
        const finish = circuit.finishes[part.finish]!;
        add(mesh, part, frame, tileOf(finish), finish.pattern === 'crowd');
      }
    }
  }
  const group = new THREE.Group();
  for (const [key, mesh] of meshes) {
    const far = key.startsWith(FAR);
    const made = material(circuit.finishes[far ? key.slice(FAR.length) : key]!);
    // On the horizon: hazy by its own colour, past the theme's fog.
    if (far) made.fog = false;
    group.add(mesh.build(made));
  }
  if (signs.length > 0) group.add(...createSigns(signs));
  return group;
}

/** Painted boards, one mesh per sheet of them (`textures/signs.ts`). */
function createSigns(signs: readonly { sign: Sign; frame: THREE.Matrix4 }[]): THREE.Mesh[] {
  const { spots, drawn } = signSpots(signs.map((s) => s.sign));
  const meshes = signSheets(drawn).map((map) => ({
    mesh: new Mesh(),
    material: new THREE.MeshLambertMaterial({ map }),
  }));
  signs.forEach(({ sign, frame }, i) => {
    const { sheet, u0, u1, v0, v1 } = spots[i]!;
    const board = new THREE.Matrix4()
      .makeRotationY(sign.yaw ?? 0)
      .setPosition(...sign.at)
      .premultiply(frame);
    const [w, h] = [sign.size[0] / 2, sign.size[1] / 2];
    const at = (x: number, y: number, z = 0): THREE.Vector3 =>
      new THREE.Vector3(x, y, z).applyMatrix4(board);
    meshes[sheet]!.mesh.face([at(-w, -h), at(w, -h), at(w, h), at(-w, h)], at(0, 0, -1), [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ]);
  });
  return meshes.map(({ mesh, material }) => mesh.build(material));
}

/** A circuit's props and the ground they cover, on its `track` (`RealCircuitLook.extra`). */
export function propsOf(circuit: CircuitProps, track: Track, ground: Ground) {
  const { props, covers } = circuit.build(track);
  return { objects: [createProps(circuit, props, ground)], covers };
}

function tileOf(f: Finish): number {
  const tile = f.tile ?? TILE[f.pattern ?? 'plain'];
  return f.lit !== undefined ? tile * LIT_BAYS : tile;
}

/** A solid of one of the circuit's finishes: every one but a painted board. */
type Finished = Exclude<Solid, Sign>;

/** `solid` in its finishes: a prism's roof apart when it has its own. */
function parts(solid: Finished): Finished[] {
  if (solid.kind !== 'prism' || !solid.roof || solid.roof === solid.finish) return [solid];
  return [
    { ...solid, roof: '' },
    { ...solid, finish: solid.roof, roof: undefined, bottom: solid.top },
  ];
}

function material(f: Finish): THREE.MeshBasicMaterial | THREE.MeshLambertMaterial {
  const found = f.pattern === 'concrete' ? concreteSurface() : finishSurface(f);
  const params = {
    side: THREE.DoubleSide,
    ...(f.alpha !== undefined && { transparent: true, opacity: f.alpha, depthWrite: false }),
    ...(f.pattern === 'lattice' && { alphaTest: 0.5 }),
    // Lit from inside, by day too.
    ...(f.pattern === 'vitrine' &&
      found && { emissive: '#ffffff', emissiveMap: found.map, emissiveIntensity: 0.4 }),
  };
  if (f.glow !== undefined || f.lit !== undefined || f.pattern === 'screen') {
    return new THREE.MeshBasicMaterial({
      ...params,
      ...(found ? { map: found.map } : { color: f.color }),
    });
  }
  if (!found) {
    return new THREE.MeshLambertMaterial({
      ...params,
      color: f.color,
      ...(f.membrane && { emissive: f.color, emissiveIntensity: 0.35 }),
    });
  }
  return surfaceMaterial(found, { ...params, ...(f.pattern === 'concrete' && { color: f.color }) });
}

/** A mesh in the making: every solid of one finish. */
class Mesh {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];

  vertex(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number): number {
    this.positions.push(p.x, p.y, p.z);
    this.normals.push(n.x, n.y, n.z);
    this.uvs.push(u, v);
    return this.positions.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  /** A triangle wound so that its front is the side its corners' normals point to. */
  facing(a: number, b: number, c: number): void {
    const at = (list: readonly number[], i: number): THREE.Vector3 =>
      new THREE.Vector3().fromArray(list, i * 3);
    const [p, n] = [at(this.positions, a), at(this.normals, a)];
    const across = at(this.positions, b).sub(p).cross(at(this.positions, c).sub(p));
    if (across.dot(n.add(at(this.normals, b)).add(at(this.normals, c))) >= 0)
      this.triangle(a, b, c);
    else this.triangle(a, c, b);
  }

  /** A flat polygon (convex), its face away from `inside`. */
  face(points: readonly THREE.Vector3[], inside: THREE.Vector3, uv: readonly P2[]): void {
    const n = new THREE.Vector3()
      .subVectors(points[1]!, points[0]!)
      .cross(new THREE.Vector3().subVectors(points[2]!, points[0]!));
    if (n.lengthSq() < 1e-12) return;
    n.normalize();
    const flip = n.dot(new THREE.Vector3().subVectors(points[0]!, inside)) < 0;
    if (flip) n.negate();
    const first = points.map((p, i) => this.vertex(p, n, uv[i]![0], uv[i]![1]))[0]!;
    for (let k = 1; k < points.length - 1; k++) {
      if (flip) this.triangle(first, first + k + 1, first + k);
      else this.triangle(first, first + k, first + k + 1);
    }
  }

  build(material: THREE.Material): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setIndex(this.indices);
    return new THREE.Mesh(geometry, material);
  }
}

type P2 = readonly [number, number];

/** A box's faces: their corners (−1 or 1 per axis), anticlockwise from bottom left. */
const FACES: readonly (readonly P3[])[] = [
  [
    [-1, -1, 1],
    [1, -1, 1],
    [1, 1, 1],
    [-1, 1, 1],
  ],
  [
    [1, -1, -1],
    [-1, -1, -1],
    [-1, 1, -1],
    [1, 1, -1],
  ],
  [
    [1, -1, 1],
    [1, -1, -1],
    [1, 1, -1],
    [1, 1, 1],
  ],
  [
    [-1, -1, -1],
    [-1, -1, 1],
    [-1, 1, 1],
    [-1, 1, -1],
  ],
  [
    [-1, 1, 1],
    [1, 1, 1],
    [1, 1, -1],
    [-1, 1, -1],
  ],
  [
    [-1, -1, -1],
    [1, -1, -1],
    [1, -1, 1],
    [-1, -1, 1],
  ],
];

function add(
  mesh: Mesh,
  solid: Finished,
  frame: THREE.Matrix4,
  tile: number,
  crowd: boolean,
): void {
  const world = (x: number, y: number, z: number): THREE.Vector3 =>
    new THREE.Vector3(x, y, z).applyMatrix4(frame);
  switch (solid.kind) {
    case 'box': {
      const turn = new THREE.Matrix4()
        .makeRotationFromEuler(
          new THREE.Euler(solid.pitch ?? 0, solid.yaw ?? 0, solid.roll ?? 0, 'YXZ'),
        )
        .setPosition(...solid.at)
        .premultiply(frame);
      const [w, h, d] = solid.size;
      const centre = new THREE.Vector3().applyMatrix4(turn);
      for (const face of FACES) {
        const points = face.map(([x, y, z]) =>
          new THREE.Vector3((x * w) / 2, (y * h) / 2, (z * d) / 2).applyMatrix4(turn),
        );
        const u = tile === 1 ? 1 : points[0]!.distanceTo(points[1]!) / tile;
        const v = tile === 1 ? 1 : points[1]!.distanceTo(points[2]!) / tile;
        mesh.face(points, centre, [
          [0, 0],
          [u, 0],
          [u, v],
          [0, v],
        ]);
      }
      return;
    }
    case 'tube': {
      const [a, b] = [world(...solid.from), world(...solid.to)];
      const axis = new THREE.Vector3().subVectors(b, a);
      const length = axis.length();
      if (length < 1e-6) return;
      axis.divideScalar(length);
      const side = new THREE.Vector3(
        Math.abs(axis.y) > 0.9 ? 1 : 0,
        Math.abs(axis.y) > 0.9 ? 0 : 1,
        0,
      )
        .cross(axis)
        .normalize();
      const up = new THREE.Vector3().crossVectors(axis, side);
      const { sides, r0, r1 } = solid;
      const out = (k: number): THREE.Vector3 => {
        const t = (k / sides) * 2 * Math.PI;
        return side.clone().multiplyScalar(Math.cos(t)).addScaledVector(up, Math.sin(t));
      };
      const around = (2 * Math.PI * Math.max(r0, r1)) / tile;
      let last: P2 | null = null;
      for (let k = 0; k <= sides; k++) {
        const n = out(k);
        const u = (k / sides) * around;
        const pair: P2 = [
          mesh.vertex(a.clone().addScaledVector(n, r0), n, u, 0),
          mesh.vertex(b.clone().addScaledVector(n, r1), n, u, length / tile),
        ];
        if (last) {
          mesh.triangle(last[0], pair[0], last[1]);
          mesh.triangle(pair[0], pair[1], last[1]);
        }
        last = pair;
      }
      const ring = (c: THREE.Vector3, r: number): THREE.Vector3[] =>
        Array.from({ length: sides }, (_, k) => c.clone().addScaledVector(out(k), r));
      const flat = Array.from({ length: sides }, (): P2 => [0, 0]);
      if (r0 > 0) mesh.face(ring(a, r0), b, flat);
      if (r1 > 0) mesh.face(ring(b, r1), a, flat);
      return;
    }
    case 'prism': {
      const { ring, bottom, top, roof } = solid;
      if (top > bottom) {
        const clockwise = ringArea(ring) < 0;
        ring.forEach(([x, z], i) => {
          const [bx, bz] = ring[(i + 1) % ring.length]!;
          const length = Math.hypot(bx - x, bz - z);
          if (length < 0.05) return;
          const u = Math.max(1, Math.round(length / tile));
          const v = (top - bottom) / tile;
          // A point just inside the outline, behind this wall.
          const k = (clockwise ? 1 : -1) / length;
          const inside = world(
            (x + bx) / 2 + (bz - z) * k,
            (bottom + top) / 2,
            (z + bz) / 2 - (bx - x) * k,
          );
          mesh.face(
            [world(x, bottom, z), world(bx, bottom, bz), world(bx, top, bz), world(x, top, z)],
            inside,
            [
              [0, 0],
              [u, 0],
              [u, v],
              [0, v],
            ],
          );
        });
      }
      if (roof === '') return;
      const up = new THREE.Vector3(0, 1, 0);
      const first = ring.map(([x, z]) => mesh.vertex(world(x, top, z), up, x / tile, z / tile))[0]!;
      const shape = ring.map(([x, z]) => new THREE.Vector2(x, z));
      for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(shape, [])) {
        mesh.facing(first + i!, first + j!, first + k!);
      }
      return;
    }
    case 'sheet': {
      const rows = solid.rows.map((row) => row.map((p) => world(...p)));
      const cols = rows[0]!.length;
      const at = (r: number, c: number): THREE.Vector3 =>
        rows[Math.min(rows.length - 1, Math.max(0, r))]![Math.min(cols - 1, Math.max(0, c))]!;
      const normals = rows.map((row, r) =>
        row.map((_, c) => {
          const n = new THREE.Vector3()
            .subVectors(at(r, c + 1), at(r, c - 1))
            .cross(new THREE.Vector3().subVectors(at(r + 1, c), at(r - 1, c)));
          return n.lengthSq() > 1e-12 ? n.normalize() : n.set(0, 0, 0);
        }),
      );
      // Its upper side is its front.
      const up = normals.flat().reduce((sum, n) => sum + n.y, 0);
      if (up < 0) normals.flat().forEach((n) => n.negate());
      const index: number[][] = [];
      let v = 0;
      rows.forEach((row, r) => {
        // A crowd: a row of seats each two rows of points; else metres.
        if (r > 0) {
          v += crowd ? 1 / 8 : at(r, cols >> 1).distanceTo(at(r - 1, cols >> 1)) / tile;
        }
        let u = 0;
        index.push(
          row.map((p, c) => {
            if (c > 0) u += p.distanceTo(row[c - 1]!) / tile;
            return mesh.vertex(p, normals[r]![c]!, u, v);
          }),
        );
      });
      for (let r = 0; r + 1 < rows.length; r++) {
        for (let c = 0; c + 1 < cols; c++) {
          const [a, b] = [index[r]![c]!, index[r]![c + 1]!];
          const [d, e] = [index[r + 1]![c]!, index[r + 1]![c + 1]!];
          mesh.facing(a, b, d);
          mesh.facing(b, e, d);
        }
      }
    }
  }
}

/** Signed area of an outline (its winding). */
function ringArea(ring: readonly P2[]): number {
  return ring.reduce((sum, [x, z], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length]!;
    return sum + (x * bz - bx * z) / 2;
  }, 0);
}
