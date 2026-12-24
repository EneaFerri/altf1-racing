import { landGroundHeight } from '../scenery/ground';
import { createTrees } from '../scenery/nature';
import { MONTREAL_PROPS } from '../scenery/props/montreal';
import {
  MONTREAL_CITY,
  MONTREAL_ISLANDS,
  MONTREAL_OVAL,
  MONTREAL_OVAL_WIDTH,
  MONTREAL_PALMS,
  MONTREAL_PIERS,
  MONTREAL_PIT_BUILDINGS,
  MONTREAL_PIT_LANE,
  MONTREAL_POOLS,
  MONTREAL_SEA,
  MONTREAL_STANDS,
  MONTREAL_TUNNEL,
  MONTREAL_WOODS,
} from './montrealLayout';
import { MONTREAL_LAND } from './montrealLand';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * Montréal on the Île Notre-Dame: a clear June sky, maples up to the concrete walls, the Saint
 * Lawrence and the rowing basin either side, the city across the river. Its landmarks and
 * paint: `props/montreal.ts`; positions in the generated montrealLayout.ts. See 01_docs/themes.md.
 */
export const MONTREAL_THEME = realCircuitTheme(
  {
    stands: MONTREAL_STANDS,
    pitLane: MONTREAL_PIT_LANE,
    pitBuildings: MONTREAL_PIT_BUILDINGS,
    woods: MONTREAL_WOODS,
    oval: MONTREAL_OVAL,
    ovalWidth: MONTREAL_OVAL_WIDTH,
    town: {
      city: MONTREAL_CITY,
      sea: MONTREAL_SEA,
      islands: MONTREAL_ISLANDS,
      piers: MONTREAL_PIERS,
      pools: MONTREAL_POOLS,
      palms: [],
      trees: MONTREAL_PALMS,
      tunnel: MONTREAL_TUNNEL,
    },
  },
  withProps('montreal', MONTREAL_PROPS, {
    sky: '#8dbde6',
    fog: { near: 420, far: 2500 },
    viewDistance: 5200,
    light: { sky: '#fffaf2', ground: '#5b6b45', intensity: 2.4, sun: 1.3 },
    ground: { margin: 1300 },
    trees: createTrees,
    parkTrees: 900,
    groundHeight: landGroundHeight(MONTREAL_LAND, []),
    groundUnderRoutes: true,
    inlandWater: true,
    barrier: 'concrete',
  }),
);
