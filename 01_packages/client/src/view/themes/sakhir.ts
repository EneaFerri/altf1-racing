import { landGroundHeight } from '../scenery/ground';
import { createPalms } from '../scenery/town';
import { sandSurface } from '../textures/grounds';
import { SAKHIR_PROPS } from '../scenery/props/sakhir';
import {
  SAKHIR_OVAL,
  SAKHIR_OVAL_WIDTH,
  SAKHIR_PIT_BUILDINGS,
  SAKHIR_PIT_LANE,
  SAKHIR_STANDS,
  SAKHIR_SURROUNDINGS,
  SAKHIR_WOODS,
} from './sakhirLayout';
import { SAKHIR_LAND } from './sakhirLand';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * Sakhir at night on its real land: the floodlit track in the dark desert, sand all round, palms by
 * the complex, tyre barriers far out. Its landmarks and
 * paint: `props/sakhir.ts`; positions in the generated sakhirLayout.ts. See 01_docs/themes.md.
 */
export const SAKHIR_THEME = realCircuitTheme(
  {
    stands: SAKHIR_STANDS,
    pitLane: SAKHIR_PIT_LANE,
    pitBuildings: SAKHIR_PIT_BUILDINGS,
    woods: SAKHIR_WOODS,
    oval: SAKHIR_OVAL,
    ovalWidth: SAKHIR_OVAL_WIDTH,
    surroundings: SAKHIR_SURROUNDINGS,
  },
  withProps('sakhir', SAKHIR_PROPS, {
    sky: '#0a0f24',
    fog: { near: 300, far: 1700 },
    viewDistance: 2800,
    // Floodlights: a white, slightly warm light from above.
    light: { sky: '#fff6e8', ground: '#4a4234', intensity: 2.1, sun: 0.7 },
    ground: { surface: sandSurface, tile: 12, margin: 1100, tint: '#a3917a' },
    trees: createPalms,
    parkTrees: 160,
    night: { floodlightSpacing: 34 },
    groundHeight: landGroundHeight(SAKHIR_LAND, []),
    groundUnderRoutes: true,
  }),
);
