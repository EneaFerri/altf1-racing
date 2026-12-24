import { describe, expect, it } from 'vitest';
import { buildTrack, MONZA } from '@altf1/shared';
import { brakingPoints } from './brakeBoards';

describe('brakingPoints', () => {
  const track = buildTrack(MONZA);
  const bends = brakingPoints(track);

  it("finds Monza's big stops: Rettifilo, Roggia, both Lesmos, Ascari and the Parabolica", () => {
    const real = [885, 2095, 2505, 2828, 3898, 5075].map((m) => (m / 5766) * track.length);
    for (const at of real) {
      expect(bends.some((b) => Math.abs(b.turnIn - at) < 60)).toBe(true);
    }
    expect(bends.length).toBeLessThanOrEqual(9);
  });

  it('ends each at the slowest point of its bend', () => {
    for (const { apex } of bends) {
      expect(Math.abs(track.samples[apex]!.curvature)).toBeGreaterThan(1 / 200);
    }
  });
});
