import {
  createAsphaltTexture,
  createLusailRunoffTexture,
  createSandTexture,
} from '../pixelTexture';
import { createPalms } from '../scenery/town';
import {
  LUSAIL_OVAL,
  LUSAIL_OVAL_WIDTH,
  LUSAIL_PIT_BUILDINGS,
  LUSAIL_PIT_LANE,
  LUSAIL_STANDS,
  LUSAIL_SURROUNDINGS,
  LUSAIL_WOODS,
} from './lusailLayout';
import { realCircuitTheme } from './realCircuitTheme';

/**
 * Lusail (Lusail International Circuit, Qatar), a night race in the desert: a deep navy sky with
 * stars, the track bright under its floodlights; an open circuit (owner's choice): no guard rails
 * by the track, wide painted run-offs as the real one's (Qatar's maroon by the kerbs, an orange
 * line, a band of Sadu diamonds, pale paint; after the owner's photo), the desert's sand beyond, a
 * low tyre barrier far out; date palms round the complex, its buildings, the main
 * grandstand and the F1's stands at turns 1, 6, 10 and 16 (positions in the generated
 * lusailLayout.ts). See 01_docs/themes.md.
 */
export const LUSAIL_THEME = realCircuitTheme(
  {
    stands: LUSAIL_STANDS,
    pitLane: LUSAIL_PIT_LANE,
    pitBuildings: LUSAIL_PIT_BUILDINGS,
    woods: LUSAIL_WOODS,
    oval: LUSAIL_OVAL,
    ovalWidth: LUSAIL_OVAL_WIDTH,
    surroundings: LUSAIL_SURROUNDINGS,
  },
  {
    sky: '#0b1430',
    fog: { near: 300, far: 1700 },
    viewDistance: 2800,
    // Floodlights: a bright, slightly cool white from above, little from the dark ground.
    light: { sky: '#eef1ff', ground: '#2a2f45', intensity: 2.1, sun: 0.7 },
    // The desert, darkened by the night away from the floodlights.
    ground: { texture: createSandTexture, tile: 8, margin: 1400, tint: '#6b6358' },
    // Painted: maroon by the kerb, an orange line, Sadu diamonds, pale paint out to the barrier.
    runoff: { texture: createLusailRunoffTexture, tint: '#c4c4c4', painted: 20 },
    asphalt: createAsphaltTexture,
    kerb: { colors: ['#e10600', '#f4f4f4'], block: 1.5 },
    edgeLineInset: 0,
    trees: createPalms,
    parkTrees: 160,
    barrier: 'tyres',
    night: { floodlightSpacing: 30 },
  },
);
