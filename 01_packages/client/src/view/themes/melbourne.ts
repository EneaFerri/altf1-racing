import { landGroundHeight } from '../scenery/ground';
import { createTrees } from '../scenery/nature';
import { MELBOURNE_PROPS } from '../scenery/props/melbourne';
import {
  MELBOURNE_CITY,
  MELBOURNE_ISLANDS,
  MELBOURNE_OVAL,
  MELBOURNE_OVAL_WIDTH,
  MELBOURNE_PALMS,
  MELBOURNE_PIERS,
  MELBOURNE_PIT_BUILDINGS,
  MELBOURNE_PIT_LANE,
  MELBOURNE_POOLS,
  MELBOURNE_SEA,
  MELBOURNE_STANDS,
  MELBOURNE_TUNNEL,
  MELBOURNE_WOODS,
} from './melbourneLayout';
import { MELBOURNE_LAND } from './melbourneLand';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * Melbourne (Albert Park): a crisp early autumn light, the park's gums and plane trees round the
 * lake, concrete walls with catch fences (a street circuit), the city on the horizon. Its landmarks and
 * paint: `props/melbourne.ts`; positions in the generated melbourneLayout.ts. See 01_docs/themes.md.
 */
export const MELBOURNE_THEME = realCircuitTheme(
  {
    stands: MELBOURNE_STANDS,
    pitLane: MELBOURNE_PIT_LANE,
    pitBuildings: MELBOURNE_PIT_BUILDINGS,
    woods: MELBOURNE_WOODS,
    oval: MELBOURNE_OVAL,
    ovalWidth: MELBOURNE_OVAL_WIDTH,
    town: {
      city: MELBOURNE_CITY,
      sea: MELBOURNE_SEA,
      islands: MELBOURNE_ISLANDS,
      piers: MELBOURNE_PIERS,
      pools: MELBOURNE_POOLS,
      palms: [],
      trees: MELBOURNE_PALMS,
      tunnel: MELBOURNE_TUNNEL,
    },
  },
  withProps('melbourne', MELBOURNE_PROPS, {
    sky: '#8fc0e8',
    fog: { near: 420, far: 2300 },
    viewDistance: 4200,
    light: { sky: '#fffaf0', ground: '#66724a', intensity: 2.4, sun: 1.3 },
    ground: { margin: 1300 },
    trees: createTrees,
    parkTrees: 900,
    groundHeight: landGroundHeight(MELBOURNE_LAND, []),
    groundUnderRoutes: true,
    inlandWater: true,
    barrier: 'armcoFence',
  }),
);
