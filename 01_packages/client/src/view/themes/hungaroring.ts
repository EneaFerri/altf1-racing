import { createTrees } from '../scenery/nature';
import { landGroundHeight } from '../scenery/ground';
import { HUNGARORING_PROPS } from '../scenery/props/hungaroring';
import {
  HUNGARORING_OVAL,
  HUNGARORING_OVAL_WIDTH,
  HUNGARORING_PIT_BUILDINGS,
  HUNGARORING_PIT_LANE,
  HUNGARORING_STANDS,
  HUNGARORING_SURROUNDINGS,
  HUNGARORING_WOODS,
} from './hungaroringLayout';
import { HUNGARORING_LAND } from './hungaroringLand';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * The Hungaroring on its real land: a hot hazy summer sky, dry grass, scattered woods on the
 * slopes, guard rails. Its landmarks and
 * paint: `props/hungaroring.ts`; positions in the generated hungaroringLayout.ts. See 01_docs/themes.md.
 */
export const HUNGARORING_THEME = realCircuitTheme(
  {
    stands: HUNGARORING_STANDS,
    pitLane: HUNGARORING_PIT_LANE,
    pitBuildings: HUNGARORING_PIT_BUILDINGS,
    woods: HUNGARORING_WOODS,
    oval: HUNGARORING_OVAL,
    ovalWidth: HUNGARORING_OVAL_WIDTH,
    surroundings: HUNGARORING_SURROUNDINGS,
  },
  withProps('hungaroring', HUNGARORING_PROPS, {
    sky: '#a9cbe4',
    fog: { near: 400, far: 2300 },
    viewDistance: 4200,
    light: { sky: '#fff6e4', ground: '#77754a', intensity: 2.5, sun: 1.35 },
    ground: { margin: 1000 },
    trees: createTrees,
    parkTrees: 800,
    steppedStands: true,
    groundHeight: landGroundHeight(HUNGARORING_LAND, []),
    groundUnderRoutes: true,
  }),
);
