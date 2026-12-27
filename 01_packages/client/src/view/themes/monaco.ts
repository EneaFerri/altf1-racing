import { pavingSurface } from '../textures/grounds';
import { landGroundHeight } from '../scenery/ground';
import { createPines } from '../scenery/nature';
import { MONACO_PROPS } from '../scenery/props/monaco';
import {
  MONACO_CITY,
  MONACO_ISLANDS,
  MONACO_OVAL,
  MONACO_OVAL_WIDTH,
  MONACO_PALMS,
  MONACO_PIERS,
  MONACO_PIT_BUILDINGS,
  MONACO_PIT_LANE,
  MONACO_POOLS,
  MONACO_SEA,
  MONACO_STANDS,
  MONACO_TUNNEL,
  MONACO_TUNNELS,
  MONACO_WOODS,
} from './monacoLayout';
import { MONACO_LAND } from './monacoLand';
import {
  realCircuitTheme,
  withProps,
  type RealCircuitLook,
  type RealCircuitScenery,
} from './realCircuitTheme';

/**
 * Monaco, a street circuit: the town from OpenStreetMap (every building with its real height, in
 * Riviera pastels), the sea and Port Hercule with its pontoons, the Rainier III pool, the palms,
 * the passage before Portier; guard rails with tall catch fences, three grandstands placed by
 * hand (B, K, T). Positions in the generated monacoLayout.ts. The pits and the tunnel under the
 * Fairmont are its own (`props/monaco.ts`). See 01_docs/themes.md#monaco.
 */
const MONACO_SCENERY: RealCircuitScenery = {
  stands: MONACO_STANDS,
  pitLane: MONACO_PIT_LANE,
  pitBuildings: MONACO_PIT_BUILDINGS,
  woods: MONACO_WOODS,
  oval: MONACO_OVAL,
  ovalWidth: MONACO_OVAL_WIDTH,
  town: {
    hills: true,
    city: MONACO_CITY,
    sea: MONACO_SEA,
    islands: MONACO_ISLANDS,
    piers: MONACO_PIERS,
    pools: MONACO_POOLS,
    palms: MONACO_PALMS,
    tunnel: MONACO_TUNNEL,
    tunnels: MONACO_TUNNELS,
  },
};

/**
 * Monaco's look: Riviera sky and light, stone paving (green-grey above the town: the slopes of the
 * Moyenne Corniche), pines, guard rails with catch fences. On the real land (Phase 3,
 * 01_docs/elevation.md; EU-DEM 25 m, `monacoLand.ts`): the town climbing from Port Hercule to the
 * Casino, every building, stand, palm and pine on the ground, the sea at 0 against its quays; round
 * the pit lane too in every mode, for its garages.
 */
const LAND = landGroundHeight(MONACO_LAND, MONACO_SEA);
const MONACO_LOOK: RealCircuitLook = withProps('monaco', MONACO_PROPS, {
  sky: '#9fd3f7',
  fog: { near: 500, far: 2400 },
  viewDistance: 2800,
  light: { sky: '#fffaf0', ground: '#8a7f6a', intensity: 2.4, sun: 1.3 },
  ground: {
    surface: pavingSurface,
    tile: 6,
    margin: 900,
    highland: { from: 55, to: 95, color: '#86956f' },
  },
  trees: createPines,
  parkTrees: 0,
  barrier: 'armcoFence',
  groundHeight: () => LAND(MONACO_PROPS.pitLane!.track()),
});

export const MONACO_THEME = realCircuitTheme(MONACO_SCENERY, MONACO_LOOK);
