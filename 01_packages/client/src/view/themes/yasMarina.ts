import { landGroundHeight } from '../scenery/ground';
import { createPalms } from '../scenery/town';
import { YAS_MARINA_PROPS } from '../scenery/props/yasMarina';
import {
  YAS_MARINA_CITY,
  YAS_MARINA_ISLANDS,
  YAS_MARINA_OVAL,
  YAS_MARINA_OVAL_WIDTH,
  YAS_MARINA_PALMS,
  YAS_MARINA_PIERS,
  YAS_MARINA_PIT_BUILDINGS,
  YAS_MARINA_PIT_LANE,
  YAS_MARINA_POOLS,
  YAS_MARINA_SEA,
  YAS_MARINA_STANDS,
  YAS_MARINA_TUNNEL,
  YAS_MARINA_WOODS,
} from './yasMarinaLayout';
import { YAS_MARINA_LAND } from './yasMarinaLand';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * Yas Marina at dusk: a violet sky, the track under its floodlights, the marina's yachts, palms,
 * guard rails behind the painted run-offs. Its landmarks and
 * paint: `props/yasMarina.ts`; positions in the generated yasMarinaLayout.ts. See 01_docs/themes.md.
 */
export const YAS_MARINA_THEME = realCircuitTheme(
  {
    stands: YAS_MARINA_STANDS,
    pitLane: YAS_MARINA_PIT_LANE,
    pitBuildings: YAS_MARINA_PIT_BUILDINGS,
    woods: YAS_MARINA_WOODS,
    oval: YAS_MARINA_OVAL,
    ovalWidth: YAS_MARINA_OVAL_WIDTH,
    town: {
      city: YAS_MARINA_CITY,
      sea: YAS_MARINA_SEA,
      islands: YAS_MARINA_ISLANDS,
      piers: YAS_MARINA_PIERS,
      pools: YAS_MARINA_POOLS,
      palms: YAS_MARINA_PALMS,
      tunnel: YAS_MARINA_TUNNEL,
    },
  },
  withProps('yasMarina', YAS_MARINA_PROPS, {
    sky: '#3a3566',
    fog: { near: 300, far: 2000 },
    viewDistance: 3000,
    // The last light and the floodlights together.
    light: { sky: '#f4ecff', ground: '#4a4258', intensity: 2.1, sun: 0.8 },
    ground: { margin: 1300, tint: '#8f8fa6' },
    trees: createPalms,
    parkTrees: 500,
    groundHeight: landGroundHeight(YAS_MARINA_LAND, YAS_MARINA_SEA),
    groundUnderRoutes: true,
    night: { floodlightSpacing: 34 },
  }),
);
