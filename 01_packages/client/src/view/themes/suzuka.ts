import { createTrees } from '../scenery/nature';
import { landGroundHeight } from '../scenery/ground';
import { SUZUKA_PROPS } from '../scenery/props/suzuka';
import {
  SUZUKA_OVAL,
  SUZUKA_OVAL_WIDTH,
  SUZUKA_PIT_BUILDINGS,
  SUZUKA_PIT_LANE,
  SUZUKA_STANDS,
  SUZUKA_SURROUNDINGS,
  SUZUKA_WOODS,
} from './suzukaLayout';
import { SUZUKA_LAND } from './suzukaLand';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * Suzuka on its real land: a clear spring sky, lawns and dense woods round the S curves, guard
 * rails, the track crossing over itself after 130R's back straight. Its landmarks and
 * paint: `props/suzuka.ts`; positions in the generated suzukaLayout.ts. See 01_docs/themes.md.
 */
export const SUZUKA_THEME = realCircuitTheme(
  {
    stands: SUZUKA_STANDS,
    pitLane: SUZUKA_PIT_LANE,
    pitBuildings: SUZUKA_PIT_BUILDINGS,
    woods: SUZUKA_WOODS,
    oval: SUZUKA_OVAL,
    ovalWidth: SUZUKA_OVAL_WIDTH,
    surroundings: SUZUKA_SURROUNDINGS,
  },
  withProps('suzuka', SUZUKA_PROPS, {
    sky: '#93bfe6',
    fog: { near: 420, far: 2400 },
    viewDistance: 4600,
    light: { sky: '#fff9f0', ground: '#5f6d47', intensity: 2.4, sun: 1.25 },
    ground: { margin: 1000 },
    trees: createTrees,
    parkTrees: 1200,
    steppedStands: true,
    groundHeight: landGroundHeight(SUZUKA_LAND, []),
    groundUnderRoutes: true,
  }),
);
