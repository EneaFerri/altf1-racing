import { describe, expect, it } from 'vitest';
import { TRACK_RULES } from '../config/track';
import { add, headingOf, scale } from '../math/vec2';
import { createCar } from '../sim/car';
import { buildTrack } from '../track/buildTrack';
import { MONZA } from '../track/layouts';
import { beyondTrackEdge, locateOnTrack } from '../track/query';
import { fullyOffTrack } from './trackLimits';

const track = buildTrack(MONZA);
const sample = track.samples[50]!;
const { halfWidth } = locateOnTrack(track, sample.position);
const at = (lateral: number) => add(sample.position, scale(sample.normal, lateral));
const car = (lateral: number) =>
  createCar({ position: at(lateral), heading: headingOf(sample.tangent) });

describe('beyondTrackEdge', () => {
  it('is false on the asphalt and true well beyond the edge, on either side', () => {
    expect(beyondTrackEdge(track, at(0))).toBe(false);
    expect(beyondTrackEdge(track, at(halfWidth - 0.1))).toBe(false);
    expect(beyondTrackEdge(track, at(halfWidth + TRACK_RULES.kerbOutset + 5))).toBe(true);
    expect(beyondTrackEdge(track, at(-halfWidth - TRACK_RULES.kerbOutset - 5))).toBe(true);
  });
});

describe('fullyOffTrack', () => {
  it('needs all four wheels beyond the edge', () => {
    expect(fullyOffTrack(track, car(0))).toBe(false);
    expect(fullyOffTrack(track, car(halfWidth))).toBe(false); // two wheels still on
    expect(fullyOffTrack(track, car(halfWidth + 10))).toBe(true);
    expect(fullyOffTrack(track, car(-halfWidth - 10))).toBe(true);
  });
});
