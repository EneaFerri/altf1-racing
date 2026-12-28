import { grassSurface } from '../textures/grounds';
import { landGroundHeight } from '../scenery/ground';
import { createTrees } from '../scenery/nature';
import { SINGAPORE_PROPS } from '../scenery/props/singapore';
import {
  SINGAPORE_CITY,
  SINGAPORE_ISLANDS,
  SINGAPORE_OVAL,
  SINGAPORE_OVAL_WIDTH,
  SINGAPORE_PALMS,
  SINGAPORE_PIERS,
  SINGAPORE_PIT_BUILDINGS,
  SINGAPORE_PIT_LANE,
  SINGAPORE_POOLS,
  SINGAPORE_SEA,
  SINGAPORE_STANDS,
  SINGAPORE_TUNNEL,
  SINGAPORE_WOODS,
} from './singaporeLayout';
import { SINGAPORE_LAND } from './singaporeLand';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * Singapore (Marina Bay Street Circuit), a night race: a deep navy sky with stars, the track bright
 * under floodlights on poles behind the walls (2.4c.2), the distance fading into the dark; concrete
 * walls with catch fences (a street circuit); the real pit lane, pit buildings and parks from
 * OpenStreetMap (positions in the generated singaporeLayout.ts). The town around the bay comes
 * next (2.4c.3). See 01_docs/themes.md.
 */
export const SINGAPORE_THEME = realCircuitTheme(
  {
    stands: SINGAPORE_STANDS,
    pitLane: SINGAPORE_PIT_LANE,
    pitBuildings: SINGAPORE_PIT_BUILDINGS,
    woods: SINGAPORE_WOODS,
    oval: SINGAPORE_OVAL,
    ovalWidth: SINGAPORE_OVAL_WIDTH,
    town: {
      city: SINGAPORE_CITY,
      sea: SINGAPORE_SEA,
      islands: SINGAPORE_ISLANDS,
      piers: SINGAPORE_PIERS,
      pools: SINGAPORE_POOLS,
      palms: SINGAPORE_PALMS,
      tunnel: SINGAPORE_TUNNEL,
    },
  },
  withProps('singapore', SINGAPORE_PROPS, {
    sky: '#0b1430',
    fog: { near: 250, far: 1500 },
    viewDistance: 2800,
    // Floodlights: a bright, slightly cool white from above, little from the dark ground.
    light: { sky: '#eef1ff', ground: '#2a2f45', intensity: 2.1, sun: 0.7 },
    ground: { surface: () => grassSurface('park'), tile: 16, margin: 1200, tint: '#4f5a66' },
    trees: createTrees,
    groundHeight: landGroundHeight(SINGAPORE_LAND, SINGAPORE_SEA),
    groundUnderRoutes: true,
    barrier: 'concrete',
    night: { floodlightSpacing: 30 },
  }),
);
