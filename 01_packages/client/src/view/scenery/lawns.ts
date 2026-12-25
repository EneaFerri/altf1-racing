import type { Vec2 } from '@altf1/shared';
import { ShapeUtils, Vector2 } from 'three';
import type { GroundGrid } from './ground';
import { insidePolygon, polygonBounds } from './placement';

// Grass on a paved town's ground (Piacenza: the moats, the gardens): its outlines cut along the
// ground's own triangles, so that both lie in the same planes. Pure. See 01_docs/themes.md#lawns.

/** Pieces smaller than this are left out (m²). */
const LEAST_AREA = 0.01;

type Corner = readonly [x: number, y: number, z: number];

/** Triangles of the ground inside `rings`, each corner as [x, height, z], facing up. */
export function lawnTriangles(grid: GroundGrid, rings: readonly (readonly Vec2[])[]): number[] {
  const { minX, minZ, cell, cols, rows, heights } = grid;
  const out: number[] = [];
  const corner = (c: number, r: number): Corner => [
    minX + c * cell,
    heights[r * cols + c]!,
    minZ + r * cell,
  ];
  for (const ring of rings) {
    const b = polygonBounds(ring);
    const first = (v: number, min: number): number => Math.max(0, Math.floor((v - min) / cell));
    const last = (v: number, min: number, count: number): number =>
      Math.min(count - 2, Math.floor((v - min) / cell));
    for (let r = first(b.minZ, minZ); r <= last(b.maxZ, minZ, rows); r++) {
      // The row's strip of the outline first: each of its triangles then has little to cut.
      const z = minZ + r * cell;
      const strip = cut(cut(ring, 0, 1, -z), 0, -1, z + cell);
      if (strip.length < 3) continue;
      for (let c = first(b.minX, minX); c <= last(b.maxX, minX, cols); c++) {
        // The ground's two triangles: the same split as `gridTriangle`.
        const [p, q, s, t] = [
          corner(c, r),
          corner(c + 1, r),
          corner(c + 1, r + 1),
          corner(c, r + 1),
        ];
        for (const triangle of [
          [p, s, q],
          [p, t, s],
        ] as const) {
          out.push(...inTriangle(strip, triangle));
        }
      }
    }
  }
  return out;
}

/** The part of `ring` over one of the ground's triangles, lying in it. */
function inTriangle(ring: readonly Vec2[], triangle: readonly [Corner, Corner, Corner]): number[] {
  const [a, b, c] = triangle;
  let piece = ring;
  for (const [p, q] of [
    [a, b],
    [b, c],
    [c, a],
  ] as const) {
    // Its corners run so that its inside is on this side of each edge.
    const [nx, nz] = [q[2] - p[2], p[0] - q[0]];
    piece = cut(piece, nx, nz, -(p[0] * nx + p[2] * nz));
    if (piece.length < 3) return [];
  }
  if (Math.abs(ringArea(piece)) < LEAST_AREA) return [];
  // The plane through the triangle: y = a.y + u·(x - a.x) + v·(z - a.z).
  const [x1, y1, z1] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [x2, y2, z2] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const d = x1 * z2 - x2 * z1;
  const u = (y1 * z2 - y2 * z1) / d;
  const v = (x1 * y2 - x2 * y1) / d;
  // Counter-clockwise in x and -z: facing up.
  const upright = ringArea(piece) > 0 ? [...piece].reverse() : piece;
  const faces = ShapeUtils.triangulateShape(
    upright.map((p) => new Vector2(p.x, -p.z)),
    [],
  );
  // A hollow outline cut in two pieces keeps a seam between them: nothing over it.
  const sound = faces.filter((face) => {
    const [x, z] = [0, 1].map(
      (k) => face.reduce((sum, i) => sum + (k ? upright[i]!.z : upright[i]!.x), 0) / 3,
    ) as [number, number];
    return insidePolygon({ x, z }, ring);
  });
  return sound.flat().flatMap((i) => {
    const p = upright[i]!;
    return [p.x, a[1] + u * (p.x - a[0]) + v * (p.z - a[2]), p.z];
  });
}

/** The part of `ring` where `nx·x + nz·z + d` ≥ 0 (Sutherland–Hodgman). */
function cut(ring: readonly Vec2[], nx: number, nz: number, d: number): Vec2[] {
  const side = (p: Vec2): number => nx * p.x + nz * p.z + d;
  return ring.flatMap((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    const [a, b] = [side(p), side(q)];
    const kept = a >= 0 ? [p] : [];
    if (a >= 0 === b >= 0) return kept;
    const f = a / (a - b);
    return [...kept, { x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f }];
  });
}

/** Signed area (m²). */
function ringArea(ring: readonly Vec2[]): number {
  return ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    return sum + (p.x * q.z - q.x * p.z) / 2;
  }, 0);
}
