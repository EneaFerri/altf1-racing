import * as THREE from 'three';
import type { Track, Vec2 } from '@altf1/shared';
import { grassSurface, miamiRunoffSurface } from '../textures/grounds';
import { landGroundHeight } from '../scenery/ground';
import { createHardRockStadium } from '../scenery/landmarks';
import type { Ground } from '../scenery/onGround';
import { clearance, type Mooring } from '../scenery/placement';
import { createPalms, createPiers, createSea } from '../scenery/town';
import { createYachts } from '../scenery/yachts';
import {
  MIAMI_OVAL,
  MIAMI_OVAL_WIDTH,
  MIAMI_PIT_BUILDINGS,
  MIAMI_PIT_LANE,
  MIAMI_STADIUMS,
  MIAMI_STANDS,
  MIAMI_SURROUNDINGS,
  MIAMI_WOODS,
} from './miamiLayout';
import { MIAMI_LAND } from './miamiLand';
import { realCircuitTheme, type CircuitExtra } from './realCircuitTheme';

/**
 * The marina inside turns 7–8 (m): where its apex is along the lap (a share of it: real 1620 m of
 * 5394), how far along the lap either side its two legs are taken, its water's largest half-sizes
 * (across the hairpin and along its axis), the deck round it, the least clearance from the walls
 * anywhere; the yachts' lengths and the gap between them.
 */
const MARINA = {
  apex: 1620 / 5394,
  legs: 120,
  maxHalfWidth: 45,
  maxHalfDepth: 30,
  deck: 5,
  clearance: 6,
  boats: [22, 26, 19, 30, 24, 20, 28, 21, 25, 18, 27, 23] as const,
  boatGap: 2.2,
};

/**
 * The fake marina of the Miami Grand Prix, inside the turn 7–8 hairpin: "water" (in reality a
 * painted vinyl floor) in a wooden deck, yachts moored side by side, their bows towards the apex.
 * Along the hairpin's axis (from the apex to the middle of its legs), where it is widest, as large
 * as the walls round it allow.
 */
function marina(track: Track, ground: Ground): CircuitExtra {
  const n = track.samples.length;
  const i = Math.round(MARINA.apex * n) % n;
  const k = Math.round(MARINA.legs / (track.length / n));
  const apex = track.samples[i]!.position;
  const a = track.samples[(i - k + n) % n]!.position;
  const b = track.samples[(i + k) % n]!.position;
  const toMid = { x: (a.x + b.x) / 2 - apex.x, z: (a.z + b.z) / 2 - apex.z };
  const reach = Math.hypot(toMid.x, toMid.z);
  const axis = { x: toMid.x / reach, z: toMid.z / reach };
  const across = { x: -axis.z, z: axis.x };
  const point = (c: Vec2, u: number, v: number): Vec2 => ({
    x: c.x + across.x * u + axis.x * v,
    z: c.z + across.z * u + axis.z * v,
  });
  // Its middle where the axis is furthest from the walls.
  let centre = apex;
  for (let t = 0; t <= reach; t += 4) {
    const c = point(apex, 0, t);
    if (clearance(track, c) > clearance(track, centre)) centre = c;
  }
  const rect = (u0: number, u1: number, v0: number, v1: number): Vec2[] => [
    point(centre, u0, v0),
    point(centre, u1, v0),
    point(centre, u1, v1),
    point(centre, u0, v1),
  ];
  // Clear when every point along its outline (deck included) is clear of the walls.
  const clear = (w: number, d: number): boolean => {
    const [e, f] = [w + MARINA.deck, d + MARINA.deck];
    for (let s = -1; s <= 1; s += 0.1) {
      for (const p of [
        point(centre, s * e, -f),
        point(centre, s * e, f),
        point(centre, -e, s * f),
        point(centre, e, s * f),
      ]) {
        if (clearance(track, p) < MARINA.clearance) return false;
      }
    }
    return true;
  };
  let [w, d] = [6, 6];
  for (let grown = true; grown;) {
    grown = false;
    if (w < MARINA.maxHalfWidth && clear(w + 2, d)) [w, grown] = [w + 2, true];
    if (d < MARINA.maxHalfDepth && clear(w, d + 2)) [d, grown] = [d + 2, true];
  }
  const e = MARINA.deck;
  const decks = [
    rect(-w - e, w + e, d, d + e),
    rect(-w - e, -w, -d, d),
    rect(w, w + e, -d, d),
    rect(-w - e, w + e, -d - e, -d),
  ].map((points) => ({ points, area: true }));
  // Side by side across it, sterns to the far deck, bows towards the apex.
  const boats: Mooring[] = [];
  let u = -w + MARINA.boatGap;
  for (const length of MARINA.boats) {
    const L = Math.min(length, 2 * d - 3);
    const beam = L * 0.22;
    if (u + beam > w - MARINA.boatGap) break;
    boats.push({
      at: point(centre, u + beam / 2, d - 1 - L / 2),
      bow: { x: -axis.x, z: -axis.z },
      length: L,
    });
    u += beam + MARINA.boatGap;
  }
  // Laid on the ground, level, as the real one is: at the highest point under it.
  const marina = new THREE.Group();
  marina.add(createSea([rect(-w, w, -d, d)], []), createPiers(decks), createYachts(boats, 29));
  const under: number[] = [];
  for (let s = -1; s <= 1; s += 0.25) {
    for (let t = -1; t <= 1; t += 0.25) under.push(ground(point(centre, s * (w + e), t * (d + e))));
  }
  marina.position.y = Math.max(...under);
  return {
    objects: [marina],
    covers: [rect(-w - e, w + e, -d - e, d + e)],
  };
}

/**
 * Miami (Miami International Autodrome, round the Hard Rock Stadium): a bright Florida sky and
 * sun, lawns and palms, the turquoise run-offs painted with palm shadows (after the owner's
 * photos), red and white kerbs, concrete walls; the stadium with its white canopy and four masts,
 * the marina's yachts inside turns 7–8, the campus's buildings and the F1's grandstands (positions
 * in the generated miamiLayout.ts). See 01_docs/themes.md.
 */
export const MIAMI_THEME = realCircuitTheme(
  {
    stands: MIAMI_STANDS,
    pitLane: MIAMI_PIT_LANE,
    pitBuildings: MIAMI_PIT_BUILDINGS,
    woods: MIAMI_WOODS,
    oval: MIAMI_OVAL,
    ovalWidth: MIAMI_OVAL_WIDTH,
    stadiums: MIAMI_STADIUMS,
    surroundings: MIAMI_SURROUNDINGS,
  },
  {
    sky: '#7fbce9',
    fog: { near: 450, far: 2400 },
    viewDistance: 2800,
    // Florida's sun: a warm, strong light, bright sky.
    light: { sky: '#fff8ea', ground: '#5d6b4a', intensity: 2.4, sun: 1.4 },
    ground: { surface: () => grassSurface('park'), tile: 16, margin: 1200 },
    // Painted turquoise all round, out to the wall.
    runoff: { surface: miamiRunoffSurface, painted: 20, across: 20, toBarrier: true },
    kerb: { colors: ['#e10600', '#f4f4f4'], block: 1.5 },
    edgeLineInset: 0,
    trees: createPalms,
    parkTrees: 700,
    // A temporary circuit in the stadium's car parks: concrete walls all round.
    barrier: 'concrete',
    groundHeight: landGroundHeight(MIAMI_LAND, []),
    groundUnderRoutes: true,
    stadium: createHardRockStadium,
    extra: marina,
  },
);
