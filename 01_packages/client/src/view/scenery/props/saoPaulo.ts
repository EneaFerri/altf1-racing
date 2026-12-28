import type { Track } from '@altf1/shared';
import { across, COMMON, footbridge, paintOn, PropSet } from './kit';
import { box, type CircuitProps, type PaintBand } from './solids';

/**
 * Interlagos's paint, read off the city's aerial photographs (GeoSampa, 01_docs/circuits.md): kerbs
 * in white, yellow and green blocks, yellow where a raised one stands behind them, the turquoise
 * run-offs, the pale strips of the start straight, the hatching before the pits; its footbridge.
 */

/** The real lap (m): places are metres along it from the line. */
const LAP = 4286;
const { mural, kerbs } = paintOn(LAP);

const WHITE = '#f6f7f0';
const YELLOW = '#ecd23a';
const TURQUOISE = '#38b3ae';
const TEAL = '#3f6b75';
const PALE = '#dce8a8';
const ASPHALT = '#66635f';

const plain = (color: string): PaintBand[] => [{ to: 36, color }];

export const SAO_PAULO_PROPS: CircuitProps = {
  finishes: { ...COMMON, rust: { color: '#7d4636', roughness: 0.7 } },
  kerbs: [WHITE, YELLOW, '#3f8656'],
  kerbBlock: 0.9,
  kerbStretches: [
    kerbs('right', 400, 450, [YELLOW, YELLOW]),
    kerbs('right', 2290, 2325, [YELLOW, YELLOW]),
    kerbs('right', 2710, 2748, [YELLOW, YELLOW]),
  ],
  murals: [
    // The start straight's edges and pit wall.
    mural('left', 0, 305, plain(PALE)),
    mural('right', 0, 237, plain(PALE)),
    // The Senna S and Curva do Sol.
    mural('right', 345, 465, [
      { to: 13, color: ASPHALT },
      { to: 27, color: TURQUOISE },
      { to: 36, color: ASPHALT },
    ]),
    mural('left', 431, 532, plain(TURQUOISE)),
    mural('right', 627, 697, [
      { to: 10, color: TURQUOISE },
      { to: 36, color: ASPHALT },
    ]),
    // The yellow box on the turquoise.
    mural('right', 697, 723, [
      { to: 2, color: TURQUOISE },
      { to: 8, color: '#f2ec6c' },
      { to: 10, color: TURQUOISE },
      { to: 36, color: ASPHALT },
    ]),
    mural('right', 723, 945, [
      { to: 10, color: TURQUOISE },
      { to: 36, color: ASPHALT },
    ]),
    // Descida do Lago.
    mural('right', 1415, 1545, plain(TURQUOISE)),
    mural('right', 1545, 1600, [
      { to: 36, color: TURQUOISE, alt: TEAL, pattern: 'stripes', size: 12, slant: 1 },
    ]),
    mural('right', 1608, 1715, [
      { to: 3, color: TEAL },
      { to: 12, color: TURQUOISE },
      { to: 14.5, color: TEAL },
      { to: 36, color: ASPHALT },
    ]),
    mural('right', 1800, 1928, plain(TEAL)),
    mural('left', 1828, 1985, plain(TEAL)),
    // Ferradura and the road across the infield.
    mural('left', 1985, 2080, [
      { to: 4, color: TEAL },
      { to: 27, color: TURQUOISE },
      { to: 36, color: ASPHALT },
    ]),
    mural('right', 2065, 2110, plain(TEAL)),
    mural('left', 2285, 2385, plain(TURQUOISE)),
    // Junção.
    mural('left', 2800, 2816, plain(TEAL)),
    mural('right', 2924, 3200, [
      { to: 14, color: TURQUOISE },
      { to: 36, color: '#4d8d94' },
    ]),
    mural('left', 3034, 3090, plain(TEAL)),
    // The climb: teal by the guard rail, orange and blue hatching up to the pits.
    mural('right', 3600, 3885, plain('#3f9a94')),
    mural('left', 3675, 3885, [
      { to: 36, color: '#4a4540', alt: '#d59a3a', pattern: 'stripes', size: 1.5, slant: -1 },
    ]),
    mural('left', 3960, 4286, plain(PALE)),
    mural('right', 3885, 4286, plain(PALE)),
  ],
  build: (track: Track) => {
    const set = new PropSet();
    const bridge = across(track, 279 / LAP);
    set.put(
      bridge,
      footbridge(bridge.half, { steel: 'darkSteel', band: 'rust', deck: 'concrete' }),
    );
    // The gantry of the start straight.
    const gantry = across(track, 56 / LAP);
    const x = gantry.half + 1;
    return set.put(gantry, [
      box('darkSteel', [0, 7.6, 0], [2 * x + 0.6, 1.2, 1]),
      box('darkSteel', [-x, 3.8, 0], [0.6, 7.8, 0.8]),
      box('darkSteel', [x, 3.8, 0], [0.6, 7.8, 0.8]),
    ]);
  },
};
