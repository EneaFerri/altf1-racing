import { createPines } from '../scenery/nature';
import { landGroundHeight } from '../scenery/ground';
import { MADRID_PROPS } from '../scenery/props/madrid';
import {
  MADRID_CITY,
  MADRID_ISLANDS,
  MADRID_OVAL,
  MADRID_OVAL_WIDTH,
  MADRID_PALMS,
  MADRID_PIERS,
  MADRID_PIT_BUILDINGS,
  MADRID_PIT_LANE,
  MADRID_POOLS,
  MADRID_SEA,
  MADRID_STANDS,
  MADRID_TUNNEL,
  MADRID_TUNNELS,
  MADRID_WOODS,
} from './madridLayout';
import { MADRID_LAND } from './madridLand';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * Madrid on its real land: a hard blue Castilian sky, dry esplanades and pines round the
 * fairground's halls, concrete walls with catch fences (a street circuit on half of its lap). Its landmarks and
 * paint: `props/madrid.ts`; positions in the generated madridLayout.ts. See 01_docs/themes.md.
 */
export const MADRID_THEME = realCircuitTheme(
  {
    stands: MADRID_STANDS,
    pitLane: MADRID_PIT_LANE,
    pitBuildings: MADRID_PIT_BUILDINGS,
    woods: MADRID_WOODS,
    oval: MADRID_OVAL,
    ovalWidth: MADRID_OVAL_WIDTH,
    town: {
      city: MADRID_CITY,
      sea: MADRID_SEA,
      islands: MADRID_ISLANDS,
      piers: MADRID_PIERS,
      pools: MADRID_POOLS,
      palms: [],
      trees: MADRID_PALMS,
      tunnel: MADRID_TUNNEL,
      tunnels: MADRID_TUNNELS,
    },
  },
  withProps('madrid', MADRID_PROPS, {
    sky: '#79aee4',
    fog: { near: 460, far: 2600 },
    viewDistance: 6000,
    light: { sky: '#fff8ea', ground: '#7d7450', intensity: 2.5, sun: 1.4 },
    ground: { margin: 1000 },
    trees: createPines,
    parkTrees: 500,
    barrier: 'concrete',
    groundHeight: landGroundHeight(MADRID_LAND, MADRID_SEA),
    groundUnderRoutes: true,
  }),
);
