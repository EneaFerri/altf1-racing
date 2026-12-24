import * as THREE from 'three';
import type { Vec2 } from '@altf1/shared';
import { createTrees, createSpruces } from '../scenery/nature';
import { landGroundHeight } from '../scenery/ground';
import { SPIELBERG_PROPS } from '../scenery/props/spielberg';
import {
  SPIELBERG_OVAL,
  SPIELBERG_OVAL_WIDTH,
  SPIELBERG_PIT_BUILDINGS,
  SPIELBERG_PIT_LANE,
  SPIELBERG_STANDS,
  SPIELBERG_SURROUNDINGS,
  SPIELBERG_WOODS,
} from './spielbergLayout';
import { SPIELBERG_LAND } from './spielbergLand';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/** Alpine woods: spruces, a broadleaf tree for every three of them. */
function sprucesAndTrees(spots: readonly Vec2[], seed: number): THREE.Group {
  const group = new THREE.Group();
  group.add(
    createTrees(
      spots.filter((_, i) => i % 4 === 0),
      seed,
    ),
    createSpruces(
      spots.filter((_, i) => i % 4 !== 0),
      seed + 1,
    ),
  );
  return group;
}

/**
 * Spielberg on its real land, 65 m from the lowest corner to the highest: alpine meadows, spruces,
 * the mountains all round, guard rails. Its landmarks and
 * paint: `props/spielberg.ts`; positions in the generated spielbergLayout.ts. See 01_docs/themes.md.
 */
export const SPIELBERG_THEME = realCircuitTheme(
  {
    stands: SPIELBERG_STANDS,
    pitLane: SPIELBERG_PIT_LANE,
    pitBuildings: SPIELBERG_PIT_BUILDINGS,
    woods: SPIELBERG_WOODS,
    oval: SPIELBERG_OVAL,
    ovalWidth: SPIELBERG_OVAL_WIDTH,
    surroundings: SPIELBERG_SURROUNDINGS,
  },
  withProps('spielberg', SPIELBERG_PROPS, {
    sky: '#8ebbe4',
    fog: { near: 460, far: 2600 },
    viewDistance: 6000,
    light: { sky: '#fffaf2', ground: '#58703f', intensity: 2.4, sun: 1.3 },
    ground: { margin: 1000 },
    trees: sprucesAndTrees,
    parkTrees: 900,
    steppedStands: true,
    groundHeight: landGroundHeight(SPIELBERG_LAND, []),
    groundUnderRoutes: true,
  }),
);
