import { grassSurface } from '../textures/grounds';
import { landGroundHeight } from '../scenery/ground';
import { createTrees } from '../scenery/nature';
import {
  MONZA_OVAL,
  MONZA_OVAL_WIDTH,
  MONZA_PIT_BUILDINGS,
  MONZA_PIT_LANE,
  MONZA_STANDS,
  MONZA_WOODS,
} from './monzaLayout';
import { MONZA_LAND } from './monzaLand';
import { MONZA_PROPS } from '../scenery/props/monza';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * Monza, in the Parco di Monza: green park with broadleaf trees around the real grandstands, pit
 * lane and pit buildings, woods and the old high-speed oval from OpenStreetMap (positions in the
 * generated monzaLayout.ts); its kerbs, podium and main stand: `props/monza.ts`. The asphalt is the
 * dark one laid in 2024. See 01_docs/themes.md.
 */
export const MONZA_THEME = realCircuitTheme(
  {
    stands: MONZA_STANDS,
    pitLane: MONZA_PIT_LANE,
    pitBuildings: MONZA_PIT_BUILDINGS,
    woods: MONZA_WOODS,
    oval: MONZA_OVAL,
    ovalWidth: MONZA_OVAL_WIDTH,
  },
  withProps('monza', MONZA_PROPS, {
    sky: '#8ec5f0',
    fog: { near: 450, far: 2200 },
    viewDistance: 2600,
    light: { sky: '#ffffff', ground: '#4a5a3a', intensity: 2.2, sun: 1 },
    ground: { surface: () => grassSurface('park'), tile: 16, margin: 1500 },
    asphalt: '#b9babd',
    brakeBoards: true,
    trees: createTrees,
    groundHeight: landGroundHeight(MONZA_LAND, []),
    groundUnderRoutes: true,
  }),
);
