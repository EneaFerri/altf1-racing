import type { Vec2 } from '@altf1/shared';
import { insidePolygon } from './placement';

// Tiled roofs over a town's real footprints (Piacenza's). Pure; the Mac's are in `TownRoofs.swift`.

/** How far in from the eaves a roof's slopes reach at most (m), and how much they rise per metre. */
const SLOPE_REACH = 4.5;
const SLOPE = 0.42;
/** The reach as a share of area / perimeter (a long block's ridge is at 2). */
const REACH_SHARE = 1.5;

export interface HipRoof {
  /** The slopes' upper edge: one point for each of the outline's, `rise` m over the eaves. */
  readonly inner: readonly Vec2[];
  readonly rise: number;
}

/**
 * The slopes of a hipped roof over `ring`: its outline moved in by the same distance all round. Null
 * where no such outline exists (a footprint with too short sides): its roof stays flat.
 */
export function hipRoof(ring: readonly Vec2[]): HipRoof | null {
  const n = ring.length;
  let area = 0;
  let perimeter = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % n]!;
    area += (a.x * b.z - b.x * a.z) / 2;
    perimeter += Math.hypot(b.x - a.x, b.z - a.z);
  });
  if (perimeter === 0) return null;
  const most = Math.min(SLOPE_REACH, (REACH_SHARE * Math.abs(area)) / perimeter);
  for (const reach of [most, most / 2, most / 4]) {
    const inner = inset(ring, reach * Math.sign(area));
    if (inner) return { inner, rise: reach * SLOPE };
  }
  return null;
}

/**
 * `ring` moved in by `by` (its sign: the ring's winding); null if a side turned round or vanished, or
 * a sharp corner's point left the house.
 */
function inset(ring: readonly Vec2[], by: number): Vec2[] | null {
  const n = ring.length;
  const sides = ring.map((a, i) => {
    const b = ring[(i + 1) % n]!;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    return { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
  });
  const inner = ring.map((p, i): Vec2 => {
    const [a, b] = [sides[(i - 1 + n) % n]!, sides[i]!];
    // Both sides' lines moved in: the corner goes along their bisector.
    const k = 1 + a.x * b.x + a.z * b.z;
    if (k < 0.15) return { x: NaN, z: NaN };
    return { x: p.x + ((-a.z - b.z) * by) / k, z: p.z + ((a.x + b.x) * by) / k };
  });
  const sound = inner.every((p, i) => {
    const q = inner[(i + 1) % n]!;
    const s = sides[i]!;
    return (q.x - p.x) * s.x + (q.z - p.z) * s.z > 0.05;
  });
  return sound && inner.every((p) => insidePolygon(p, ring)) ? inner : null;
}
