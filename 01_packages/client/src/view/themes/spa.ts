import * as THREE from 'three';
import type { Vec2 } from '@altf1/shared';
import {
  createAsphaltTexture,
  createParkGrassTexture,
  createSpaRunoffTexture,
} from '../pixelTexture';
import { landGroundHeight } from '../scenery/ground';
import { createSpruces, createTrees } from '../scenery/nature';
import { realCircuitTheme } from './realCircuitTheme';
import { SPA_LAND } from './spaLand';
import {
  SPA_OVAL,
  SPA_OVAL_WIDTH,
  SPA_PIT_BUILDINGS,
  SPA_PIT_LANE,
  SPA_STANDS,
  SPA_WOODS,
} from './spaLayout';

/** The Ardennes' mixed forest: one tree in this many is a broadleaf, the rest Norway spruces. */
const BROADLEAF_SHARE = 4;

function ardennesTrees(spots: readonly Vec2[], seed: number): THREE.Object3D {
  const group = new THREE.Group();
  group.add(
    createSpruces(
      spots.filter((_, i) => i % BROADLEAF_SHARE !== 0),
      seed,
    ),
    createTrees(
      spots.filter((_, i) => i % BROADLEAF_SHARE === 0),
      seed + 1,
    ),
  );
  return group;
}

/**
 * Spa-Francorchamps, in the Ardennes' forest, with its real heights (Phase 3, 01_docs/elevation.md):
 * the track and the ground on the real land (EU-DEM 25 m, generated `spaLand.ts`: Eau Rouge,
 * Raidillon, the descent to Stavelot), a bright grey-blue sky, dense woods of dark spruces with a
 * few broadleaf trees (OSM's woods), Belgium's red and yellow kerbs and, at the corners, the run-off
 * painted in bands of red and yellow (after the owner's photo of Eau Rouge), OSM's grandstands, pit
 * lane and pit buildings (positions in the generated spaLayout.ts). See 01_docs/themes.md.
 */
export const SPA_THEME = realCircuitTheme(
  {
    stands: SPA_STANDS,
    pitLane: SPA_PIT_LANE,
    pitBuildings: SPA_PIT_BUILDINGS,
    woods: SPA_WOODS,
    oval: SPA_OVAL,
    ovalWidth: SPA_OVAL_WIDTH,
  },
  {
    sky: '#b4c6d6',
    fog: { near: 380, far: 2100 },
    viewDistance: 2600,
    light: { sky: '#f3f5f7', ground: '#4b5a3a', intensity: 2.3, sun: 0.9 },
    ground: { texture: createParkGrassTexture, tile: 16, margin: 900 },
    runoff: { texture: createSpaRunoffTexture, painted: 10, atKerbs: 25 },
    asphalt: createAsphaltTexture,
    kerb: { colors: ['#d8241a', '#f2c400'], block: 1.5 },
    edgeLineInset: 0,
    trees: ardennesTrees,
    // The forest comes up to the barriers all round, beyond OSM's woods too.
    parkTrees: 7000,
    forest: { trees: 9000, perWood: 1500 },
    // The stands down to Eau Rouge and up the Raidillon, stepped down the slope as the real ones.
    steppedStands: true,
    groundHeight: landGroundHeight(SPA_LAND, []),
    groundUnderRoutes: true,
  },
);
