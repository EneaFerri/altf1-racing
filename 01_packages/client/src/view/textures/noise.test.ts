import { describe, expect, it } from 'vitest';
import { fbm, field, hash, noise, normalMap } from './noise';

describe('texture noise', () => {
  it('is deterministic and in 0..1', () => {
    for (let i = 0; i < 100; i++) {
      const h = hash(i, i * 7 - 50, 3);
      expect(h).toBe(hash(i, i * 7 - 50, 3));
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(1);
    }
  });

  it('tiles: one period on, the same value', () => {
    expect(noise(0.3, 2.7, 8, 5)).toBeCloseTo(noise(8.3, 10.7, 8, 5), 12);
    expect(fbm(0.001, 0.4, 4, 4, 9)).toBeCloseTo(fbm(1.001, 1.4, 4, 4, 9), 12);
  });

  it('gives a flat normal map for a flat height', () => {
    const size = 8;
    const map = normalMap(
      size,
      5,
      field(size, () => 0.5),
    );
    for (let i = 0; i < size * size; i++) {
      expect([...map.slice(i * 4, i * 4 + 4)]).toEqual([128, 128, 255, 255]);
    }
  });
});
