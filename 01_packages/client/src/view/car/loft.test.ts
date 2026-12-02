import { describe, expect, it } from 'vitest';
import { loft, monotoneCubic } from './loft';

describe('monotoneCubic', () => {
  const f = monotoneCubic([0, 1, 2, 3], [0, 1, 1, 0.2]);

  it('passes through its points and holds the ends beyond them', () => {
    expect(f(0)).toBeCloseTo(0);
    expect(f(1)).toBeCloseTo(1);
    expect(f(3)).toBeCloseTo(0.2);
    expect(f(-5)).toBe(0);
    expect(f(9)).toBe(0.2);
  });

  it('never overshoots between two equal points', () => {
    for (let x = 1; x <= 2; x += 0.05) expect(f(x)).toBeCloseTo(1, 6);
  });

  it('stays monotone between rising points', () => {
    const g = monotoneCubic([0, 1, 1.1, 3], [0, 0.1, 2, 2.1]);
    let previous = -Infinity;
    for (let x = 0; x <= 3; x += 0.01) {
      expect(g(x)).toBeGreaterThanOrEqual(previous - 1e-9);
      previous = g(x);
    }
  });
});

describe('loft', () => {
  const stations = [
    { z: -1, width: 0.4, height: 0.2, centerY: 0.3 },
    { z: 0, width: 1, height: 0.5, centerY: 0.5, exponent: 4 },
    { z: 1, width: 0.6, height: 0.3, centerY: 0.4 },
  ];
  const rows = 10;
  const around = 16;
  const mesh = loft(stations, rows, around);

  it('has its rings and two capped ends', () => {
    expect(mesh.positions.length / 3).toBe((rows + 1) * around + 2 * (around + 1));
    expect(mesh.indices.length).toBe(rows * around * 6 + 2 * around * 3);
    expect(Math.max(...mesh.indices)).toBe(mesh.positions.length / 3 - 1);
  });

  it('sweeps from the first station to the last, as wide as each', () => {
    const ring = (i: number): number[] =>
      Array.from({ length: around }, (_, j) => mesh.positions[(i * around + j) * 3]!);
    expect(mesh.positions[2]).toBe(-1);
    expect(mesh.positions[rows * around * 3 + 2]).toBe(1);
    const middle = ring(rows / 2);
    expect(Math.max(...middle) - Math.min(...middle)).toBeCloseTo(1, 5);
  });

  it('has unit normals pointing outwards', () => {
    for (let v = 0; v < mesh.positions.length / 3; v++) {
      const [nx, ny, nz] = [
        mesh.normals[v * 3]!,
        mesh.normals[v * 3 + 1]!,
        mesh.normals[v * 3 + 2]!,
      ];
      expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 5);
    }
    // The middle ring's widest point (θ = 0, +x) faces +x.
    const i = (rows / 2) * around * 3;
    expect(mesh.normals[i]).toBeGreaterThan(0.9);
  });
});
