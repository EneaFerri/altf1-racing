import * as THREE from 'three';
import { surfaceHeight, type Track, type TrackSample, type Vec2 } from '@altf1/shared';

/**
 * Lateral band of a strip at a sample: [from, to] signed offsets (positive = right). By the sample's
 * index too (a band can vary along the lap) and the segment's, whose start or end the sample is.
 */
export type Band = (
  sample: TrackSample,
  index: number,
  segment: number,
) => readonly [number, number];

/**
 * A strip's lines across it at a sample, from one side to the other: signed offsets (m, positive =
 * right) and their U. As many at every sample of a segment.
 */
export type Cuts = (
  sample: TrackSample,
  index: number,
  segment: number,
) => readonly (readonly [offset: number, u: number])[];

/** Pieces a strip is cut into across a banked road, whose tilt grows across it (Zandvoort's). */
const BANKED_PIECES = 8;
/** A `fine` strip's pieces across are this wide at most (m). */
const FINE_PIECE = 0.3;

/**
 * Strip along the track within `band`, `y` above the road (each sample at its own height: 0 on a
 * flat track; tilted with it in a banked corner). V runs along the track (`metresPerRepeat` per repeat);
 * U spans the strip 0..1, or world metres / `metresAcross` when given (from the road's edge with
 * `fromEdge`). `include(i)` picks segments; `height`: the surface's, if not the road's own. `fine`: cut
 * across too, so that strips over one another keep apart round tight bends on a slope.
 */
export function ribbon(
  track: Track,
  band: Band,
  y: number,
  material: THREE.Material,
  metresPerRepeat: number,
  {
    include = () => true,
    metresAcross,
    fromEdge = false,
    height = surfaceHeight,
    fine = false,
  }: {
    include?: (segment: number) => boolean;
    metresAcross?: number;
    fromEdge?: boolean;
    height?: (s: TrackSample, offset: number) => number;
    fine?: boolean;
  } = {},
): THREE.Mesh {
  const n = track.samples.length;
  // As many at every sample of the strip, whatever its width there.
  const widest = fine
    ? Math.max(...track.samples.map((s, i) => Math.abs(band(s, i, i)[1] - band(s, i, i)[0])))
    : 0;
  const cuts: Cuts = (s, i, segment) => {
    const [from, to] = band(s, i, segment);
    const banked =
      track.samples[segment]!.bank !== 0 || track.samples[(segment + 1) % n]!.bank !== 0;
    const pieces = fine ? Math.ceil(widest / FINE_PIECE) : banked ? BANKED_PIECES : 1;
    return Array.from({ length: pieces + 1 }, (_, piece) => {
      const f = piece / pieces;
      const offset = from + (to - from) * f;
      const across = fromEdge ? Math.abs(offset) - s.halfWidth : offset;
      return [offset, metresAcross ? across / metresAcross : f] as const;
    });
  };
  return cutRibbon(track, cuts, y, material, metresPerRepeat, { include, height });
}

/** `ribbon` along the lines `cuts` draws across it: bands of a width that changes along the lap. */
export function cutRibbon(
  track: Track,
  cuts: Cuts,
  y: number,
  material: THREE.Material,
  metresPerRepeat: number,
  {
    include = () => true,
    height = surfaceHeight,
  }: {
    include?: (segment: number) => boolean;
    height?: (s: TrackSample, offset: number) => number;
  } = {},
): THREE.Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const n = track.samples.length;

  for (let i = 0; i < n; i++) {
    if (!include(i)) continue;
    const a = track.samples[i]!;
    const b = track.samples[(i + 1) % n]!;
    const vA = a.distance / metresPerRepeat;
    const vB = (i + 1 === n ? track.length : b.distance) / metresPerRepeat;
    const corner = (s: TrackSample, offset: number): [number, number, number] => [
      s.position.x + s.normal.x * offset,
      y + height(s, offset),
      s.position.z + s.normal.z * offset,
    ];
    const across = cuts(a, i, i);
    const ahead = cuts(b, (i + 1) % n, i);
    for (let piece = 0; piece + 1 < across.length; piece++) {
      const [[a0, u0], [a1, u1]] = [across[piece]!, across[piece + 1]!];
      const [[b0, w0], [b1, w1]] = [ahead[piece]!, ahead[piece + 1]!];
      positions.push(
        ...corner(a, a0),
        ...corner(b, b0),
        ...corner(a, a1),
        ...corner(a, a1),
        ...corner(b, b0),
        ...corner(b, b1),
      );
      uvs.push(...[u0, vA, w0, vB, u1, vA], ...[u1, vA, w0, vB, w1, vB]);
    }
  }
  return flatMesh(positions, uvs, material);
}

/**
 * Flat strip `width` wide following an open polyline (e.g. a river), textured in world metres
 * (`metresPerRepeat` both ways, so pixels stay square).
 */
export function polylineRibbon(
  points: readonly Vec2[],
  width: number,
  y: number,
  material: THREE.Material,
  metresPerRepeat: number,
): THREE.Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const half = width / 2;
  // Normal at each point: perpendicular to the average direction of its two segments.
  const edges = points.map((p, i) => {
    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(points.length - 1, i + 1)]!;
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    return [
      [p.x - nx * half, p.z - nz * half],
      [p.x + nx * half, p.z + nz * half],
    ] as const;
  });
  let along = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const [a0, a1] = edges[i]!;
    const [b0, b1] = edges[i + 1]!;
    const v0 = along / metresPerRepeat;
    along += Math.hypot(points[i + 1]!.x - points[i]!.x, points[i + 1]!.z - points[i]!.z);
    const v1 = along / metresPerRepeat;
    const u = width / metresPerRepeat;
    positions.push(
      a0[0],
      y,
      a0[1],
      b0[0],
      y,
      b0[1],
      a1[0],
      y,
      a1[1],
      a1[0],
      y,
      a1[1],
      b0[0],
      y,
      b0[1],
      b1[0],
      y,
      b1[1],
    );
    uvs.push(0, v0, 0, v1, u, v0, u, v0, 0, v1, u, v1);
  }
  return flatMesh(positions, uvs, material);
}

/**
 * Surface joining two 3D polylines point by point (a deck between its edges, a wall between its
 * foot and its top). V runs along `a` (`metresPerRepeat` per repeat), U goes 0 → 1 from `a` to `b`.
 */
export function surfaceBetween(
  a: readonly THREE.Vector3[],
  b: readonly THREE.Vector3[],
  material: THREE.Material,
  metresPerRepeat: number,
): THREE.Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  let along = 0;
  for (let i = 0; i + 1 < a.length; i++) {
    const [a0, a1, b0, b1] = [a[i]!, a[i + 1]!, b[i]!, b[i + 1]!];
    const v0 = along / metresPerRepeat;
    along += a0.distanceTo(a1);
    const v1 = along / metresPerRepeat;
    positions.push(...a0.toArray(), ...a1.toArray(), ...b0.toArray());
    positions.push(...b0.toArray(), ...a1.toArray(), ...b1.toArray());
    uvs.push(0, v0, 0, v1, 1, v0, 1, v0, 0, v1, 1, v1);
  }
  return flatMesh(positions, uvs, material);
}

function flatMesh(positions: number[], uvs: number[], material: THREE.Material): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}
