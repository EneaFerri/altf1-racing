import { landGroundHeight } from '../scenery/ground';
import { createTrees } from '../scenery/nature';
import { SHANGHAI_PROPS } from '../scenery/props/shanghai';
import {
  SHANGHAI_OVAL,
  SHANGHAI_OVAL_WIDTH,
  SHANGHAI_PIT_BUILDINGS,
  SHANGHAI_PIT_LANE,
  SHANGHAI_STANDS,
  SHANGHAI_SURROUNDINGS,
  SHANGHAI_WOODS,
} from './shanghaiLayout';
import { SHANGHAI_LAND } from './shanghaiLand';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * Shanghai: a pale hazy sky over the drained marshes of Jiading, wide run-offs, guard rails far
 * out, the canals round the paddock. Its landmarks and
 * paint: `props/shanghai.ts`; positions in the generated shanghaiLayout.ts. See 01_docs/themes.md.
 */
export const SHANGHAI_THEME = realCircuitTheme(
  {
    stands: SHANGHAI_STANDS,
    pitLane: SHANGHAI_PIT_LANE,
    pitBuildings: SHANGHAI_PIT_BUILDINGS,
    woods: SHANGHAI_WOODS,
    oval: SHANGHAI_OVAL,
    ovalWidth: SHANGHAI_OVAL_WIDTH,
    surroundings: SHANGHAI_SURROUNDINGS,
  },
  withProps('shanghai', SHANGHAI_PROPS, {
    sky: '#c3d0d8',
    fog: { near: 320, far: 1900 },
    viewDistance: 2800,
    light: { sky: '#fbf8f0', ground: '#7a7a58', intensity: 2.4, sun: 0.9 },
    ground: { margin: 1200 },
    trees: createTrees,
    parkTrees: 700,
    groundHeight: landGroundHeight(SHANGHAI_LAND, []),
    groundUnderRoutes: true,
  }),
);
