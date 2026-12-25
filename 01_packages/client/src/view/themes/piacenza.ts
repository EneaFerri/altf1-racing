import { landGroundHeight, withMoats } from '../scenery/ground';
import { createPlanes } from '../scenery/nature';
import { PIACENZA_PROPS } from '../scenery/props/piacenza';
import { pavingSurface, tonedGrassSurface } from '../textures/grounds';
import { PIACENZA_LAND } from './piacenzaLand';
import {
  PIACENZA_CITY,
  PIACENZA_LAWNS,
  PIACENZA_MOATS,
  PIACENZA_OVAL,
  PIACENZA_OVAL_WIDTH,
  PIACENZA_PALMS,
  PIACENZA_PIT_BUILDINGS,
  PIACENZA_PIT_LANE,
  PIACENZA_POOLS,
  PIACENZA_STANDS,
  PIACENZA_WOODS,
} from './piacenzaLayout';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * Piacenza (owner, 2026-12-25): a lap of our own on the town's real streets. Every house on its real
 * footprint under a tiled roof, the old centre's paving, the Facsal's planes, the Farnese walls
 * over their grassy moats, a soft light on the Po plain. Its monuments: `props/piacenza.ts`;
 * positions in the generated piacenzaLayout.ts. See 01_docs/piacenza.md.
 */
const land = landGroundHeight(PIACENZA_LAND, []);
const { grass } = PIACENZA_PROPS;

export const PIACENZA_THEME = realCircuitTheme(
  {
    stands: PIACENZA_STANDS,
    pitLane: PIACENZA_PIT_LANE,
    pitBuildings: PIACENZA_PIT_BUILDINGS,
    woods: PIACENZA_WOODS,
    oval: PIACENZA_OVAL,
    ovalWidth: PIACENZA_OVAL_WIDTH,
    town: {
      city: PIACENZA_CITY,
      sea: [],
      islands: [],
      piers: [],
      pools: PIACENZA_POOLS,
      palms: [],
      trees: PIACENZA_PALMS,
      tunnel: null,
    },
  },
  withProps('piacenza', PIACENZA_PROPS, {
    sky: '#a9cbe6',
    fog: { near: 420, far: 2300 },
    viewDistance: 3200,
    light: { sky: '#fff6e6', ground: '#8a7a62', intensity: 2.4, sun: 1.35 },
    ground: {
      surface: pavingSurface,
      tile: 6,
      margin: 900,
      depth: 12,
      lawns: {
        surface: () => tonedGrassSurface(grass!.dark, grass!.light),
        tile: 16,
        rings: PIACENZA_LAWNS,
      },
    },
    trees: createPlanes,
    parkTrees: 0,
    barrier: 'armcoFence',
    tiledRoofs: true,
    groundHeight: (track) => withMoats(land(track), PIACENZA_MOATS),
    groundUnderRoutes: true,
  }),
);
