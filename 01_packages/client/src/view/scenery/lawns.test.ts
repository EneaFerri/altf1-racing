import { describe, expect, it } from 'vitest';
import { gridHeightAt, groundGrid } from './ground';
import { lawnTriangles } from './lawns';

const grid = groundGrid({ minX: 0, maxX: 80, minZ: 0, maxZ: 80 }, 8, (p) => p.x * 0.1 + p.z * 0.03);
const lawn = [
  { x: 10, z: 12 },
  { x: 61, z: 12 },
  { x: 61, z: 50 },
  { x: 10, z: 50 },
];
const corners = (flat: readonly number[]) =>
  Array.from(
    { length: flat.length / 3 },
    (_, i) => flat.slice(i * 3, i * 3 + 3) as [number, number, number],
  );

describe('lawns on the ground', () => {
  const points = corners(lawnTriangles(grid, [lawn]));

  it('lie in the ground, inside their outline', () => {
    expect(points.length).toBeGreaterThan(0);
    for (const [x, y, z] of points) {
      expect(y).toBeCloseTo(gridHeightAt(grid, x, z)!, 4);
      expect(x).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(x).toBeLessThanOrEqual(61 + 1e-9);
      expect(z).toBeGreaterThanOrEqual(12 - 1e-9);
      expect(z).toBeLessThanOrEqual(50 + 1e-9);
    }
  });

  it('cover their whole area once, facing up, whichever way the outline runs', () => {
    for (const ring of [lawn, [...lawn].reverse()]) {
      const p = corners(lawnTriangles(grid, [ring]));
      let area = 0;
      for (let i = 0; i < p.length; i += 3) {
        const [a, b, c] = [p[i]!, p[i + 1]!, p[i + 2]!];
        // The normal's y, twice the triangle's area seen from above.
        const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
        expect(up).toBeGreaterThanOrEqual(-1e-9);
        area += up / 2;
      }
      expect(area).toBeCloseTo(51 * 38, 3);
    }
  });

  it('follow an outline with a corner inwards', () => {
    const hollow = [
      { x: 5, z: 5 },
      { x: 60, z: 5 },
      { x: 60, z: 60 },
      { x: 32, z: 20 },
    ];
    for (const [x, , z] of corners(lawnTriangles(grid, [hollow]))) {
      // Never past the line from (32, 20) to (60, 60), nor from (5, 5) to (32, 20).
      expect((z - 20) * 28 - (x - 32) * 40).toBeLessThanOrEqual(x > 32 ? 1e-6 : Infinity);
      expect((z - 5) * 27 - (x - 5) * 15).toBeLessThanOrEqual(x < 32 ? 1e-6 : Infinity);
    }
  });
});
