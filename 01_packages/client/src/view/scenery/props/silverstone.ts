import type { Track } from '@altf1/shared';
import { across, COMMON, footbridge, paintOn, PropSet, roadBridge } from './kit';
import { box, type CircuitProps, type PaintBand } from './solids';

/**
 * Silverstone's paint, read off aerial photographs of 2025 (01_docs/circuits.md): white and black
 * kerbs, red and white at a few corners, green strips at Abbey, Aintree, Chapel and Club, the dark
 * panels of the run-offs; its bridges. The Wing is the theme's own (`themes/silverstone.ts`).
 */

/** The real lap (m): places are metres along it from the line. */
const LAP = 5857;
const { mural, kerbs } = paintOn(LAP);

const WHITE = '#f4f4f2';
const BLACK = '#1d1f22';
const RED = '#c9363c';
const GREEN = '#2f7a5c';
const PANEL = '#3a3b3d';

const plain = (color: string): PaintBand[] => [{ to: 36, color }];

export const SILVERSTONE_PROPS: CircuitProps = {
  finishes: COMMON,
  kerbs: [WHITE, BLACK],
  kerbBlock: 2.35,
  kerbStretches: [
    kerbs('left', 1000, 1023, [WHITE, RED]),
    kerbs('left', 3543, 3632, [WHITE, RED]),
    kerbs('left', 5470, 5486, [WHITE, RED]),
    kerbs('right', 5548, 5562, [WHITE, RED]),
    kerbs('right', 5720, 5742, [WHITE, RED]),
  ],
  murals: [
    mural('left', 0, 78, plain(GREEN)),
    mural('left', 893, 978, plain(PANEL)),
    mural('right', 1257, 1408, plain(GREEN)),
    mural('right', 2000, 2058, plain(PANEL)),
    mural('left', 2482, 2830, plain('#4d716a')),
    mural('left', 4050, 4106, plain(GREEN)),
    mural('left', 4929, 4993, plain(PANEL)),
    mural('left', 5121, 5168, plain(PANEL)),
    mural('left', 5757, 5857, plain(GREEN)),
  ],
  build: (track: Track) => {
    const set = new PropSet();
    // From the Wing to the grandstands, white; at the National pits; before Vale.
    for (const at of [108, 2829, 5317]) {
      const place = across(track, at / LAP);
      set.put(place, footbridge(place.half, { steel: 'steel', band: 'white', deck: 'concrete' }));
    }
    const gantry = across(track, 122 / LAP);
    const x = gantry.half + 1;
    set.put(gantry, [
      box('darkSteel', [0, 7.6, 0], [2 * x + 0.6, 1.2, 2]),
      box('darkSteel', [-x, 3.8, 0], [0.6, 7.8, 1.6]),
      box('darkSteel', [x, 3.8, 0], [0.6, 7.8, 1.6]),
    ]);
    // The roads over the Wellington and the Hangar Straight.
    for (const [at, width] of [
      [1592, 12],
      [4462, 7],
    ] as const) {
      const place = across(track, at / LAP);
      const length = 2 * place.half + 16;
      set.put(place, roadBridge('concrete', { width, length, pier: place.half + 3 }), [
        length,
        -width / 2,
        width / 2,
      ]);
    }
    return set;
  },
};
