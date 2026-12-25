/**
 * The pit lane of a circuit of our own (`CircuitConfig.ownLap`): OSM has none there, so it is laid
 * beside the track, and handled from then on like any circuit's (pitLane.ts).
 */
import type { CircuitConfig, OwnLap } from './circuits.ts';
import { widthAt } from './generate.ts';
import type { Point } from './geometry.ts';
import type { CircuitProfile } from './openf1.ts';

/** Its points are this far apart along the lap, and it steps out and back in over this long (m). */
const STEP = 10;
const EASE = 70;

/** Its centreline in driving order, in the profile's frame. */
export function ownPitLane(circuit: CircuitConfig, own: OwnLap, profile: CircuitProfile): Point[] {
  const { from, to, side, out } = own.pitLane;
  const { stations, spacing, length } = profile;
  const n = stations.length;
  const span = (to - from + length) % length;
  const sign = side === 'right' ? 1 : -1;
  return Array.from({ length: Math.floor(span / STEP) + 1 }, (_, k): Point => {
    const along = k * STEP;
    const i = Math.round((from + along) / spacing) % n;
    const [x, y] = stations[i]!;
    const [ax, ay] = stations[(i - 1 + n) % n]!;
    const [bx, by] = stations[(i + 1) % n]!;
    const step = Math.hypot(bx - ax, by - ay);
    const half = widthAt(circuit.widths, i * spacing, length) / 2;
    const f = Math.min(1, along / EASE, (span - along) / EASE);
    const offset = sign * (half + out * f * f * (3 - 2 * f));
    // y points north: the right of the direction (dx, dy) is (dy, −dx).
    return [x + ((by - ay) / step) * offset, y - ((bx - ax) / step) * offset];
  });
}
