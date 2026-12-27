import { describe, expect, it } from 'vitest';
import { leanOf } from './CarView';

describe('leanOf', () => {
  it('leans the body out of a slide, a couple of degrees at most', () => {
    expect(leanOf(0)).toBe(0);
    expect(leanOf(0.3)).toBeCloseTo(0.0287, 3);
    expect(leanOf(-0.3)).toBeCloseTo(-0.0287, 3);
    for (let slip = -Math.PI; slip <= Math.PI; slip += 0.05) {
      expect(Math.abs(leanOf(slip))).toBeLessThan(0.06);
    }
  });

  it('keeps the car level in reverse, straight or turning', () => {
    for (const slip of [Math.PI, -Math.PI, 2.8, -2.8, 2, -2]) expect(leanOf(slip)).toBeCloseTo(0);
  });
});
