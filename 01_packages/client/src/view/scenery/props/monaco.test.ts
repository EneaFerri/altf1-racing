import { describe, expect, it } from 'vitest';
import { buildTrack, locateOnLoop, MONACO, type Vec2 } from '@altf1/shared';
import { MONACO_TUNNELS } from '../../themes/monacoLayout';
import { MONACO_PROPS } from './monaco';
import type { Prop } from './solids';

const track = buildTrack(MONACO, { pitLane: true });
const lane = track.routes.find((road) => road.pit)!;
const { props } = MONACO_PROPS.build(buildTrack(MONACO));

/** The props with a board reading `text`. */
const reading = (text: string): Prop[] =>
  props.filter((prop) => JSON.stringify(prop.solids).includes(`"${text}"`));
const front = ({ yaw }: Prop): Vec2 => ({ x: Math.sin(yaw), z: Math.cos(yaw) });

// The real ones (01_docs/pitlane.md#monaco): on the island between the straight and the lane, their
// doors to the harbour, across the lane from it.
describe("Monaco's garages", () => {
  const garages = ['MERCEDES', 'FERRARI', 'RED BULL', 'McLAREN'].flatMap(reading);

  it('stand between the straight and the lane, open towards the harbour', () => {
    expect(garages).toHaveLength(4);
    for (const garage of garages) {
      const box = locateOnLoop(lane, garage.at);
      const s = lane.samples[box.index]!;
      // On the lane's left, by its edge, facing across it.
      expect(box.lateral).toBeLessThan(-s.halfWidth);
      expect(box.lateral).toBeGreaterThan(-s.halfWidth - 3);
      expect(front(garage).x * s.normal.x + front(garage).z * s.normal.z).toBeGreaterThan(0.95);
      // Their backs, 9.6 m behind, still clear of the straight.
      const back = {
        x: garage.at.x - front(garage).x * 9.6,
        z: garage.at.z - front(garage).z * 9.6,
      };
      const road = locateOnLoop(track, back);
      expect(road.lateral).toBeGreaterThan(road.halfWidth);
    }
  });
});

describe("Monaco's tunnel", () => {
  it('starts some 90 m past Portier, the right-hander onto the sea front, open to the sea on its left further in', () => {
    const tunnel = MONACO_TUNNELS[1]!;
    const portier = track.samples
      .filter((s) => s.distance > 0.41 * track.length && s.distance < 0.44 * track.length)
      .reduce((a, b) => (Math.abs(b.curvature) > Math.abs(a.curvature) ? b : a));
    const past = tunnel.from * track.length - portier.distance;
    expect(past).toBeGreaterThan(75);
    expect(past).toBeLessThan(105);
    expect(tunnel.gallery!.side).toBe('left');
    expect(tunnel.gallery!.from).toBeGreaterThan(tunnel.from);
    expect(tunnel.gallery!.to).toBeLessThan(tunnel.to);
  });
});
