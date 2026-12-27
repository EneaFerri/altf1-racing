import { describe, expect, it } from 'vitest';
import { add, distance, headingOf, scale, toWorld, vec2, type Vec2 } from '../math/vec2';
import { buildTrack } from './buildTrack';
import { GP_TRACKS } from './layouts';
import { TEST_TRACK } from './layouts/testTrack';
import { GRID_SLOTS, gridSlot, locateOnTrack, surfaceAt } from './query';

const track = buildTrack(TEST_TRACK);
/** Half-width of the asphalt at sample `i`. */
const hw = (i: number): number => track.samples[i]!.halfWidth;

/** Point `lateral` metres to the right (negative = left) of sample `i`. */
const beside = (i: number, lateral: number): Vec2 =>
  add(track.samples[i]!.position, scale(track.samples[i]!.normal, lateral));

const tightest = track.samples.reduce(
  (best, s, i) => (Math.abs(s.curvature) > Math.abs(track.samples[best]!.curvature) ? i : best),
  0,
);

describe('locateOnTrack', () => {
  it('measures the signed lateral offset (positive = right)', () => {
    const i = locateOnTrack(track, vec2(0, 0)).index;
    expect(locateOnTrack(track, beside(i, 3)).lateral).toBeCloseTo(3, 1);
    expect(locateOnTrack(track, beside(i, -4)).lateral).toBeCloseTo(-4, 1);
  });

  it('reports the local half-width', () => {
    const i = locateOnTrack(track, vec2(0, 0)).index;
    expect(locateOnTrack(track, beside(i, 1)).halfWidth).toBeCloseTo(hw(i), 1);
  });

  it('still answers far away from the track', () => {
    expect(locateOnTrack(track, vec2(5000, 5000)).index).toBeGreaterThanOrEqual(0);
  });
});

describe('surfaceAt', () => {
  const straight = locateOnTrack(track, vec2(0, 0)).index;

  it('is asphalt on the racing surface', () => {
    expect(surfaceAt(track, beside(straight, 0))).toBe('asphalt');
    expect(surfaceAt(track, beside(straight, hw(straight) - 0.1))).toBe('asphalt');
  });

  it('is grass just off a straight without kerbs', () => {
    expect(surfaceAt(track, beside(straight, hw(straight) + 2))).toBe('grass');
  });

  it('is kerb at the edge of a corner', () => {
    expect(['kerb', 'highKerb']).toContain(surfaceAt(track, beside(tightest, hw(tightest))));
  });

  it('is gravel outside the tightest corner', () => {
    const outside = track.samples[tightest]!.curvature > 0 ? -1 : 1;
    expect(surfaceAt(track, beside(tightest, outside * (hw(tightest) + 5)))).toBe('gravel');
  });

  it('has high kerbs somewhere (the chicane)', () => {
    const found = track.samples.some((_, i) =>
      [-1, 1].some((side) => surfaceAt(track, beside(i, side * hw(i))) === 'highKerb'),
    );
    expect(found).toBe(true);
  });

  it("uses the track's own kerb band when it declares one (real circuits: wider)", () => {
    const wide = buildTrack({ ...TEST_TRACK, kerbBand: { inset: 0.9, outset: 1.5 } });
    // The outside of the tightest corner: a low kerb, in the middle of its run.
    const i = tightest;
    const out = track.samples[i]!.curvature > 0 ? -1 : 1;
    // Further out than the default band (1.0 m), still inside the wide one (1.5 m)...
    expect(surfaceAt(track, beside(i, out * (hw(i) + 1.3)))).not.toBe('kerb');
    expect(surfaceAt(wide, beside(i, out * (hw(i) + 1.3)))).toBe('kerb');
    // ...and further in (default 0.6 m, wide 0.9 m).
    expect(surfaceAt(track, beside(i, out * (hw(i) - 0.8)))).toBe('asphalt');
    expect(surfaceAt(wide, beside(i, out * (hw(i) - 0.8)))).toBe('kerb');
  });
});

describe('gridSlot', () => {
  it('places slots behind the start line, on asphalt, not overlapping', () => {
    const slots = [0, 1, 2, 3].map((slot) => gridSlot(track, slot));
    for (const { position } of slots) {
      expect(surfaceAt(track, position)).toBe('asphalt');
      expect(locateOnTrack(track, position).distance).toBeGreaterThan(track.length - 50);
    }
    for (let a = 0; a < slots.length; a++) {
      for (let b = a + 1; b < slots.length; b++) {
        expect(distance(slots[a]!.position, slots[b]!.position)).toBeGreaterThan(4);
      }
    }
  });

  it.each(GP_TRACKS)('fits the whole painted grid on $name', (definition) => {
    const circuit = buildTrack(definition);
    for (let slot = 0; slot < GRID_SLOTS; slot++) {
      const { position, direction } = gridSlot(circuit, slot);
      const heading = headingOf(direction);
      const { lateral, halfWidth } = locateOnTrack(circuit, position);
      // In the middle of its half of the road.
      expect(Math.abs(lateral)).toBeCloseTo(halfWidth / 2, 1);
      // The slot and the grid box around the car (3.3 m ahead, 1.6 m to each side) are on asphalt,
      // clear of the edge lines (0.4 m).
      for (const [ahead, side] of [
        [0, 0],
        [3.3, -1.6],
        [3.3, 1.6],
        [-2.4, -1.6],
        [-2.4, 1.6],
      ]) {
        const corner = toWorld(position, heading, ahead!, side!);
        expect(surfaceAt(circuit, corner)).toBe('asphalt');
        const place = locateOnTrack(circuit, corner);
        expect(Math.abs(place.lateral)).toBeLessThan(place.halfWidth - 0.4);
      }
      expect(locateOnTrack(circuit, position).distance).toBeGreaterThan(circuit.length - 200);
    }
  });
});
