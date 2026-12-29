import { createPlanes } from '../scenery/nature';
import { CITTA_STUDI_PROPS } from '../scenery/props/cittaStudi';
import { cittaStudiGround } from '../scenery/props/cittaStudiBonardi';
import { pavingSurface, tonedGrassSurface } from '../textures/grounds';
import {
  CITTA_STUDI_CITY,
  CITTA_STUDI_LAWNS,
  CITTA_STUDI_OVAL,
  CITTA_STUDI_OVAL_WIDTH,
  CITTA_STUDI_PALMS,
  CITTA_STUDI_PIT_BUILDINGS,
  CITTA_STUDI_PIT_LANE,
  CITTA_STUDI_POOLS,
  CITTA_STUDI_STANDS,
  CITTA_STUDI_WOODS,
} from './cittaStudiLayout';
import { realCircuitTheme, withProps } from './realCircuitTheme';

/**
 * Città Studi (owner, 2026-12-28): a lap of our own on Milan's real streets, through the
 * Politecnico's campus and its tunnel under Via Bonardi. Every house on its real footprint, under
 * clay tiles or a flat roof as from above, the avenues' planes in their rows, a hazy summer light. The
 * campus and its surroundings: `props/cittaStudi.ts`; positions in the generated
 * cittaStudiLayout.ts. See 01_docs/cittaStudi.md.
 */
const { grass } = CITTA_STUDI_PROPS;

export const CITTA_STUDI_THEME = realCircuitTheme(
  {
    stands: CITTA_STUDI_STANDS,
    pitLane: CITTA_STUDI_PIT_LANE,
    pitBuildings: CITTA_STUDI_PIT_BUILDINGS,
    woods: CITTA_STUDI_WOODS,
    oval: CITTA_STUDI_OVAL,
    ovalWidth: CITTA_STUDI_OVAL_WIDTH,
    town: {
      city: CITTA_STUDI_CITY,
      sea: [],
      islands: [],
      piers: [],
      pools: CITTA_STUDI_POOLS,
      palms: [],
      trees: CITTA_STUDI_PALMS,
      tunnel: null,
    },
  },
  withProps('cittaStudi', CITTA_STUDI_PROPS, {
    sky: '#a4c8e8',
    fog: { near: 460, far: 2400 },
    viewDistance: 3200,
    light: { sky: '#fff8ec', ground: '#8a8472', intensity: 2.4, sun: 1.4 },
    ground: {
      surface: pavingSurface,
      tile: 6,
      margin: 900,
      depth: 12,
      lawns: {
        surface: () => tonedGrassSurface(grass!.dark, grass!.light),
        tile: 16,
        rings: CITTA_STUDI_LAWNS,
      },
    },
    trees: createPlanes,
    parkTrees: 0,
    barrier: 'armco',
    tiledRoofs: true,
    // Its blocks of flats of the 1920s to the 1960s, after a view over them of July 2025.
    facades: [
      ['#ddc79a', '#6b5440'], // cream, brown
      ['#c4b7a1', '#6f7468'], // beige, grey-green
      ['#875d50', '#d8d0c2'], // brick-red clinker, pale
      ['#b07c70', '#5a4a42'], // red plaster, brown
      ['#cfcbc1', '#5f6a70'], // pale grey, grey
      ['#c6ac78', '#4f6b52'], // ochre, green
      ['#e2d9c6', '#7a6a55'], // ivory, brown
      ['#75775b', '#c9c4b2'], // olive, pale
    ],
    groundHeight: cittaStudiGround,
    groundUnderRoutes: true,
    // The ramps run between buildings half a metre from the road.
    groundCell: 4,
  }),
);
