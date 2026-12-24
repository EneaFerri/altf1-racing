import * as THREE from 'three';
import type { Vec2 } from '@altf1/shared';
import { createTrees } from '../scenery/nature';
import { landGroundHeight } from '../scenery/ground';
import { createPalms } from '../scenery/town';
import { SEPANG_PROPS } from '../scenery/props/sepang';
import {
  SEPANG_OVAL,
  SEPANG_OVAL_WIDTH,
  SEPANG_PIT_BUILDINGS,
  SEPANG_PIT_LANE,
  SEPANG_STANDS,
  SEPANG_SURROUNDINGS,
  SEPANG_WOODS,
} from './sepangLayout';
import { SEPANG_LAND } from './sepangLand';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/** Rainforest trees, a palm for every two of them. */
function palmsAndTrees(spots: readonly Vec2[], seed: number): THREE.Group {
  const group = new THREE.Group();
  group.add(
    createPalms(
      spots.filter((_, i) => i % 3 === 0),
      seed,
    ),
    createTrees(
      spots.filter((_, i) => i % 3 !== 0),
      seed + 1,
    ),
  );
  return group;
}

/**
 * Sepang on its real land: a bright humid sky, deep green lawns, palms and rainforest, guard rails
 * beyond the wide run-offs. Its landmarks and
 * paint: `props/sepang.ts`; positions in the generated sepangLayout.ts. See 01_docs/themes.md.
 */
export const SEPANG_THEME = realCircuitTheme(
  {
    stands: SEPANG_STANDS,
    pitLane: SEPANG_PIT_LANE,
    pitBuildings: SEPANG_PIT_BUILDINGS,
    woods: SEPANG_WOODS,
    oval: SEPANG_OVAL,
    ovalWidth: SEPANG_OVAL_WIDTH,
    surroundings: SEPANG_SURROUNDINGS,
  },
  withProps('sepang', SEPANG_PROPS, {
    sky: '#a5c8df',
    fog: { near: 340, far: 1900 },
    viewDistance: 2800,
    light: { sky: '#fffaf0', ground: '#4f6a3a', intensity: 2.5, sun: 1.2 },
    ground: { margin: 1000 },
    trees: palmsAndTrees,
    parkTrees: 1300,
    groundHeight: landGroundHeight(SEPANG_LAND, []),
    groundUnderRoutes: true,
  }),
);
