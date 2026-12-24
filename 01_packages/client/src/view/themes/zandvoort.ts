import { createTrees } from '../scenery/nature';
import { landGroundHeight } from '../scenery/ground';
import { ZANDVOORT_PROPS } from '../scenery/props/zandvoort';
import {
  ZANDVOORT_OVAL,
  ZANDVOORT_OVAL_WIDTH,
  ZANDVOORT_PIT_BUILDINGS,
  ZANDVOORT_PIT_LANE,
  ZANDVOORT_STANDS,
  ZANDVOORT_SURROUNDINGS,
  ZANDVOORT_WOODS,
} from './zandvoortLayout';
import { ZANDVOORT_LAND } from './zandvoortLand';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * Zandvoort on its real land: dunes of sand and marram grass under a wide North Sea sky, low
 * wind-bent trees, guard rails close to the road. Its landmarks and
 * paint: `props/zandvoort.ts`; positions in the generated zandvoortLayout.ts. See 01_docs/themes.md.
 */
export const ZANDVOORT_THEME = realCircuitTheme(
  {
    stands: ZANDVOORT_STANDS,
    pitLane: ZANDVOORT_PIT_LANE,
    pitBuildings: ZANDVOORT_PIT_BUILDINGS,
    woods: ZANDVOORT_WOODS,
    oval: ZANDVOORT_OVAL,
    ovalWidth: ZANDVOORT_OVAL_WIDTH,
    surroundings: ZANDVOORT_SURROUNDINGS,
  },
  withProps('zandvoort', ZANDVOORT_PROPS, {
    sky: '#a7c6dc',
    fog: { near: 420, far: 2400 },
    viewDistance: 5200,
    light: { sky: '#fbf9f2', ground: '#8a8560', intensity: 2.4, sun: 1.1 },
    ground: { margin: 1000 },
    trees: createTrees,
    parkTrees: 350,
    steppedStands: true,
    groundHeight: landGroundHeight(ZANDVOORT_LAND, []),
    groundUnderRoutes: true,
  }),
);
