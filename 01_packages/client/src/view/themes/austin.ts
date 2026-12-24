import { createTrees } from '../scenery/nature';
import { landGroundHeight } from '../scenery/ground';
import { AUSTIN_PROPS } from '../scenery/props/austin';
import {
  AUSTIN_OVAL,
  AUSTIN_OVAL_WIDTH,
  AUSTIN_PIT_BUILDINGS,
  AUSTIN_PIT_LANE,
  AUSTIN_STANDS,
  AUSTIN_SURROUNDINGS,
  AUSTIN_WOODS,
} from './austinLayout';
import { AUSTIN_LAND } from './austinLand';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * Austin on its real land, up the hill to turn 1: a big Texan sky, dry prairie and live oaks, guard
 * rails beyond the painted run-offs. Its landmarks and
 * paint: `props/austin.ts`; positions in the generated austinLayout.ts. See 01_docs/themes.md.
 */
export const AUSTIN_THEME = realCircuitTheme(
  {
    stands: AUSTIN_STANDS,
    pitLane: AUSTIN_PIT_LANE,
    pitBuildings: AUSTIN_PIT_BUILDINGS,
    woods: AUSTIN_WOODS,
    oval: AUSTIN_OVAL,
    ovalWidth: AUSTIN_OVAL_WIDTH,
    surroundings: AUSTIN_SURROUNDINGS,
  },
  withProps('austin', AUSTIN_PROPS, {
    sky: '#7fb4e6',
    fog: { near: 460, far: 2700 },
    viewDistance: 5600,
    light: { sky: '#fff8ea', ground: '#75754a', intensity: 2.5, sun: 1.4 },
    ground: { margin: 1000 },
    trees: createTrees,
    parkTrees: 700,
    groundHeight: landGroundHeight(AUSTIN_LAND, []),
    groundUnderRoutes: true,
  }),
);
