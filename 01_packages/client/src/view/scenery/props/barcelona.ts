import type { Track } from '@altf1/shared';
import { across, COMMON, footbridge, paintOn, PropSet } from './kit';
import { box, sign, type CircuitProps, type PaintBand } from './solids';

/**
 * Barcelona's paint, read off ICGC's aerial photographs (01_docs/circuits.md): its red and white
 * kerbs, green ones on the outside of turns 5 and 7, the red and green strips behind them, the painted
 * run-offs of turns 7, 10 and 12, the stadium's infield; its footbridges and the red bridge.
 */

/** The real lap (m): places are metres along it from the line. */
const LAP = 4640;
const { mural, kerbs } = paintOn(LAP);

const WHITE = '#f4f4f2';
const RED = '#d2303a';
const GREEN = '#3d9a68';
const NAVY = '#1d2748';
const ASPHALT = '#6f6d6b';

const plain = (color: string): PaintBand[] => [{ to: 36, color }];

export const BARCELONA_PROPS: CircuitProps = {
  finishes: { ...COMMON, red: { color: '#c8202a', roughness: 0.5 } },
  kerbs: [WHITE, RED],
  kerbBlock: 1.7,
  kerbStretches: [
    kerbs('right', 2135, 2215, [WHITE, GREEN]),
    kerbs('right', 2535, 2620, [WHITE, GREEN]),
  ],
  murals: [
    // Turn 1, red, then green to turn 3; the old layout's exit beyond it.
    mural('left', 555, 773, plain(RED)),
    mural('left', 773, 1080, [
      { to: 8, color: GREEN },
      { to: 10.5, color: ASPHALT },
      { to: 36, color: GREEN },
    ]),
    mural('left', 1080, 1640, plain(RED)),
    mural('left', 2037, 2135, plain(RED)),
    // Turn 7's navy panel, its red strip by the kerb.
    mural('left', 2470, 2540, [
      { to: 2.5, color: RED },
      { to: 36, color: NAVY },
    ]),
    mural('left', 2640, 2770, plain(GREEN)),
    mural('left', 2920, 3055, plain(GREEN)),
    mural('left', 3105, 3145, plain(RED)),
    // Turn 10: the circuit's name on red.
    mural('left', 3405, 3465, plain(RED)),
    mural('left', 3465, 3590, [
      { to: 11, color: RED },
      { to: 14, color: WHITE, alt: RED, pattern: 'stripes', size: 1.5 },
    ]),
    mural('left', 3612, 3672, plain(GREEN)),
    // The stadium, its strips red and green in turn.
    mural('left', 3685, 3812, plain(RED)),
    mural('left', 3812, 3965, plain(GREEN)),
    mural('left', 3965, 4108, plain(RED)),
    mural('left', 4108, 4224, plain(GREEN)),
    mural('left', 4224, 4356, plain(RED)),
    mural('left', 4356, 4500, plain(GREEN)),
    // The pit lane's exit.
    mural('right', 315, 400, plain('#e6c12e')),
    mural('right', 625, 690, plain(RED)),
    mural('right', 938, 1000, plain(RED)),
    mural('right', 2135, 2215, plain(GREEN)),
    mural('right', 2287, 2533, plain(RED)),
    mural('right', 2533, 2620, plain(GREEN)),
    mural('right', 2800, 2905, plain(RED)),
    // Turn 10's old, longer line.
    mural('right', 3410, 3425, plain(RED)),
    mural('right', 3425, 3465, [
      { to: 2, color: RED },
      { to: 36, color: GREEN },
    ]),
    mural('right', 3465, 3606, plain(RED)),
    mural('right', 3655, 3748, plain(GREEN)),
    mural('right', 3748, 3808, [
      { to: 5.5, color: NAVY },
      { to: 36, color: GREEN },
    ]),
    mural('right', 3808, 4010, plain(GREEN)),
    mural('right', 4010, 4093, plain('#26282b')),
    mural('right', 4093, 4145, plain(GREEN)),
    mural('right', 4145, 4195, [
      { to: 36, color: GREEN, alt: '#e6c12e', pattern: 'stripes', size: 12, slant: 0.6 },
    ]),
  ],
  build: (track: Track) => {
    const set = new PropSet();
    const deck = { steel: 'steel', deck: 'concrete' };
    for (const at of [1590, 2270]) {
      const place = across(track, at / LAP);
      set.put(place, footbridge(place.half, { ...deck, band: 'white' }));
    }
    // The red bridge before turn 10, the circuit's name on both its faces.
    const place = across(track, 3315 / LAP);
    const x = place.half + 2;
    const name = (z: number, yaw: number) =>
      sign('Circuit de Barcelona-Catalunya', [0, 8.2, z], [22, 2], [WHITE, '#c8202a'], { yaw });
    return set.put(place, [
      box('red', [0, 8.2, 0], [2 * x + 4, 3.2, 14]),
      box('red', [-x, 3.3, 0], [2.4, 6.8, 14]),
      box('red', [x, 3.3, 0], [2.4, 6.8, 14]),
      name(7.06, 0),
      name(-7.06, Math.PI),
    ]);
  },
};
