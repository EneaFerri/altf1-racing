import { describe, expect, it } from 'vitest';
import { insidePolygon } from './placement';
import { hipRoof } from './roofs';

const block = [
  { x: 0, z: 0 },
  { x: 20, z: 0 },
  { x: 20, z: 10 },
  { x: 0, z: 10 },
];

describe('hipped roofs', () => {
  it('rise the same way in from every side, whichever way the outline runs', () => {
    for (const ring of [block, [...block].reverse()]) {
      const roof = hipRoof(ring)!;
      for (const p of roof.inner) {
        const reach = Math.min(p.x, 20 - p.x);
        expect(reach).toBeGreaterThan(2);
        expect(Math.min(p.z, 10 - p.z)).toBeCloseTo(reach);
        expect(roof.rise).toBeCloseTo(reach * 0.42);
      }
    }
  });

  it('follow an L-shaped house', () => {
    const ring = [
      { x: 0, z: 0 },
      { x: 30, z: 0 },
      { x: 30, z: 10 },
      { x: 10, z: 10 },
      { x: 10, z: 30 },
      { x: 0, z: 30 },
    ];
    const { inner } = hipRoof(ring)!;
    expect(inner).toHaveLength(6);
    // The inner corner's point is inside the house too.
    expect(inner[3]!.x).toBeLessThan(10);
    expect(inner[3]!.z).toBeLessThan(10);
  });

  it('never reach out of a house cut to a sharp corner', () => {
    // A long house cut along the street at 25°: its corner's bisector runs far.
    const ring = [
      { x: 0, z: 0 },
      { x: 40, z: 0 },
      { x: 38, z: -0.93 },
      { x: 60, z: -10 },
      { x: 0, z: -10 },
    ];
    const inner = hipRoof(ring)?.inner ?? [];
    expect(inner.filter((p) => !insidePolygon(p, ring))).toEqual([]);
  });

  it('stay flat on a spike', () => {
    const spike = [
      { x: 0, z: 0 },
      { x: 30, z: 0.2 },
      { x: 0, z: 0.4 },
    ];
    expect(hipRoof(spike)).toBeNull();
  });
});
