import { pavingSurface } from '../textures/grounds';
import { landGroundHeight } from '../scenery/ground';
import { createTrees } from '../scenery/nature';
import { JEDDAH_PROPS } from '../scenery/props/jeddah';
import {
  JEDDAH_CITY,
  JEDDAH_ISLANDS,
  JEDDAH_OVAL,
  JEDDAH_OVAL_WIDTH,
  JEDDAH_PALMS,
  JEDDAH_PIERS,
  JEDDAH_PIT_BUILDINGS,
  JEDDAH_PIT_LANE,
  JEDDAH_POOLS,
  JEDDAH_SEA,
  JEDDAH_STANDS,
  JEDDAH_TUNNEL,
  JEDDAH_WOODS,
} from './jeddahLayout';
import { JEDDAH_LAND } from './jeddahLand';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * Jeddah (Jeddah Corniche Circuit), a night race (Singapore's night look, 01_docs/themes.md): a
 * deep navy sky with stars, the track bright under floodlights, the Corniche's pale paving; concrete
 * walls with catch fences all round the lap, as the real one (no guard rails); its white and black
 * kerbs and its run-offs' murals (`props/jeddah.ts`); the Red Sea, the
 * lagoon inside the loop, the Yacht Club's marina with its yachts, the Corniche's palms, the towers
 * along the shore and the real pit lane and pit buildings from OpenStreetMap; on the horizon, the
 * Jeddah Tower to the north and King Fahd's Fountain to the south (positions in the generated
 * jeddahLayout.ts).
 */
export const JEDDAH_THEME = realCircuitTheme(
  {
    stands: JEDDAH_STANDS,
    pitLane: JEDDAH_PIT_LANE,
    pitBuildings: JEDDAH_PIT_BUILDINGS,
    woods: JEDDAH_WOODS,
    oval: JEDDAH_OVAL,
    ovalWidth: JEDDAH_OVAL_WIDTH,
    town: {
      city: JEDDAH_CITY,
      sea: JEDDAH_SEA,
      islands: JEDDAH_ISLANDS,
      piers: JEDDAH_PIERS,
      pools: JEDDAH_POOLS,
      palms: JEDDAH_PALMS,
      tunnel: JEDDAH_TUNNEL,
    },
  },
  withProps('jeddah', JEDDAH_PROPS, {
    sky: '#0b1430',
    fog: { near: 250, far: 1500 },
    // Far enough that the Jeddah Tower and King Fahd's Fountain stand on the horizon beyond the
    // track's ends (`onHorizon`); the fog still hides everything but what is lit.
    viewDistance: 8000,
    // Floodlights: a bright, slightly cool white from above, little from the dark ground.
    light: { sky: '#eef1ff', ground: '#2a2f45', intensity: 2.1, sun: 0.7 },
    // The Corniche's pale stone paving, darkened by the night.
    ground: { surface: pavingSurface, tile: 6, margin: 1200, tint: '#5c5a55' },
    trees: createTrees,
    parkTrees: 0,
    groundHeight: landGroundHeight(JEDDAH_LAND, JEDDAH_SEA),
    groundUnderRoutes: true,
    barrier: 'concrete',
    night: { floodlightSpacing: 30 },
  }),
);
