import * as THREE from 'three';
import { locateOnTrack, roadOf, type Track } from '@altf1/shared';
import {
  createAsphaltTexture,
  createMownGrassTexture,
  createSilverstoneRunoffTexture,
} from '../pixelTexture';
import { createPitBuilding } from '../scenery/buildings';
import { createSilverstoneWing } from '../scenery/landmarks';
import { createTrees } from '../scenery/nature';
import type { Footprint } from '../scenery/placement';
import { realCircuitTheme } from './realCircuitTheme';
import {
  SILVERSTONE_OVAL,
  SILVERSTONE_OVAL_WIDTH,
  SILVERSTONE_PIT_BUILDINGS,
  SILVERSTONE_PIT_LANE,
  SILVERSTONE_STANDS,
  SILVERSTONE_WOODS,
} from './silverstoneLayout';

/** A pit building at least this long is the Wing (m); the others are plain garages. */
const WING_LENGTH = 150;

/**
 * The Wing along the Hamilton Straight, its media tower at the Club end (upstream: the roof sweeps
 * up to it, as in the owner's photo); any other OSM pit building drawn as usual.
 */
function pitBuilding(track: Track, box: Footprint): THREE.Object3D {
  if (box.length < WING_LENGTH) return createPitBuilding(box.length, Math.max(8, box.depth), 6);
  // The model's +x (see `face`) against the lap's direction beside it.
  const angle = Math.atan2(box.towardsTrack.x, box.towardsTrack.z);
  const loc = locateOnTrack(track, box.front);
  const { tangent } = roadOf(track, loc.route).samples[loc.index]!;
  const downstream = Math.cos(angle) * tangent.x - Math.sin(angle) * tangent.z > 0;
  return createSilverstoneWing(box.length, Math.max(20, box.depth), downstream ? -1 : 1);
}

/**
 * Silverstone, on the old airfield in the English countryside: a pale overcast sky, a soft light,
 * lawns mown in stripes, broadleaf trees in OSM's woods and hedgerows, the white and dark kerbs
 * and, at the corners, a strip painted by the kerb in striped teal and blue (after the owner's
 * photos); an open circuit: wide run-offs, gravel outside the slow corners, a low tyre barrier
 * far out; OSM's 22 grandstands and the Wing on the Hamilton Straight (positions in the generated
 * silverstoneLayout.ts). See 01_docs/themes.md.
 */
export const SILVERSTONE_THEME = realCircuitTheme(
  {
    stands: SILVERSTONE_STANDS,
    pitLane: SILVERSTONE_PIT_LANE,
    pitBuildings: SILVERSTONE_PIT_BUILDINGS,
    woods: SILVERSTONE_WOODS,
    oval: SILVERSTONE_OVAL,
    ovalWidth: SILVERSTONE_OVAL_WIDTH,
  },
  {
    sky: '#c3ccd6',
    fog: { near: 420, far: 2300 },
    viewDistance: 2600,
    // Overcast: a bright, even light from the clouds, a weak sun.
    light: { sky: '#f1f3f5', ground: '#55663f', intensity: 2.4, sun: 0.6 },
    ground: { texture: createMownGrassTexture, tile: 16, margin: 900 },
    runoff: { texture: createSilverstoneRunoffTexture, painted: 10, atKerbs: 25, across: 8 },
    asphalt: createAsphaltTexture,
    kerb: { colors: ['#f2f2f2', '#262b38'], block: 1.5 },
    edgeLineInset: 0,
    trees: createTrees,
    parkTrees: 900,
    // An open circuit (owner, 2026-12-01: "no walls where there are none"): a low tyre barrier far
    // out beyond the run-off (concrete by the stands and the pits), as Lusail's.
    barrier: 'tyres',
    pitBuilding,
  },
);
