import type { Track } from '@altf1/shared';
import { across, alongWall, COMMON, footbridge, paintOn, PropSet, roadBridge } from './kit';
import {
  box,
  pipe,
  steps,
  tube,
  type CircuitProps,
  type P3,
  type PaintBand,
  type Solid,
} from './solids';

/**
 * Singapore's paint and bridges, read off aerial photographs and the race director's
 * (01_docs/circuits.md): red and white kerbs; the first and last corners' run-offs, navy with white
 * and yellow bands swooping from the road to the walls; turn 16's yellow island, yellow at the walls'
 * feet by the pits; the expressway's flyovers over turns 1 to 5 and the bay, the
 * footbridges of Raffles Boulevard and Anderson Bridge's white steel arches.
 */

/** The real lap (m): places are metres along it from the line. */
const LAP = 4909;
const { mural, sweep } = paintOn(LAP);

const WHITE = '#f1f2f0';
const NAVY = '#243174';
const YELLOW = '#dfd02f';
/** The pits' yellow, at the walls' feet too. */
const AMBER = '#efb320';

const plain = (color: string): PaintBand[] => [{ to: 36, color }];

/**
 * A city corner's escape road from `from` to `to` (m along the lap), widest between `start` and
 * `end`, in the circuit's colours: these are washed off after the race, no photograph shows them.
 */
const escape = (side: 'left' | 'right', from: number, start: number, end: number, to: number) =>
  sweep(
    side,
    [NAVY, WHITE, YELLOW, NAVY],
    [
      [from, 0.8, 1.2, 1.5],
      [start, 3.5, 5.5, 7.2],
      [end, 3, 4.6, 6],
      [to, 0.8, 1.2, 1.5],
    ],
  );

/**
 * The flyovers: where they cross the lap (m), how wide they are along it, how much further along it
 * they get per metre to the right, and their piers' distance from the track's middle (m): over the
 * first corners clear of the pit lane's exit.
 */
const FLYOVERS = [
  [311, 12, 0.3, 32],
  [344, 28, 0.05, 32],
  [373, 12, -0.05, 32],
  [617, 11, -0.38, 15],
  [726, 30, 0.28, 15],
  [784, 10, 0.35, 15],
  [1011, 10, -0.4, 15],
  [1082, 28, 0, 15],
  [1117, 15, 0.1, 15],
  [4391, 34, 0, 16],
] as const;

/** Anderson Bridge, from and to (m along the lap): steel girders behind the walls, arched portals. */
function andersonBridge(track: Track, from: number, to: number): Solid[] {
  const line = (side: 'left' | 'right', height: number, inset = 0) =>
    alongWall(track, (from + inset) / LAP, (to - inset) / LAP, side, 0.9, height);
  const out: Solid[] = [];
  for (const side of ['left', 'right'] as const) {
    const [foot, rail] = [line(side, 0), line(side, 3.4)];
    out.push(...pipe('white', line(side, 1), 0.3), ...pipe('white', rail, 0.22));
    out.push(...foot.map((p, i) => tube('white', p, rail[i]!, 0.12)));
    for (const [x, y, z] of [foot[0]!, foot[foot.length - 1]!]) {
      out.push(box('white', [x, y + 3, z], [1.6, 6, 1.6]));
    }
  }
  const [left, right] = [line('left', 0, 20), line('right', 0, 20)];
  for (const i of [0, 3, 6, 9]) {
    const [a, b] = [left[i], right[i]];
    if (!a || !b) continue;
    const arch = steps(8).map((f): P3 => {
      const y = a[1] + (b[1] - a[1]) * f + 5 + Math.sin(f * Math.PI) * 2.2;
      return [a[0] + (b[0] - a[0]) * f, y, a[2] + (b[2] - a[2]) * f];
    });
    out.push(
      tube('white', a, arch[0]!, 0.25),
      tube('white', b, arch[8]!, 0.25),
      ...pipe('white', arch, 0.22),
    );
  }
  return out;
}

export const SINGAPORE_PROPS: CircuitProps = {
  finishes: COMMON,
  kerbs: ['#e10600', '#f4f4f4'],
  murals: [
    // The start straight: yellow by the white line, navy at the walls' feet; the pit lane's exit.
    sweep('left', [AMBER, NAVY], [[0, 2.2], [225, 1.8]]), // prettier-ignore
    mural('left', 225, 345, plain(AMBER)),
    sweep('right', [AMBER, NAVY], [[0, 2.6], [340, 2.4], [366, 2], [380, 0]]), // prettier-ignore
    // Turns 1 to 3: inside turn 1 the island before the pit lane's exit, then the wall's foot.
    mural('left', 362, 414, plain(NAVY)),
    mural('left', 430, 590, plain(NAVY)),
    sweep(
      'right',
      [NAVY, WHITE, YELLOW, WHITE, NAVY, WHITE, NAVY, YELLOW, NAVY],
      [
        [380, 2.5, 5, 7.5, 9.5, 20, 23, 25, 28],
        [388, 3.5, 6, 9, 11, 21, 23.5, 25.5, 28.5],
        [400, 4, 6.5, 9.7, 11.3, 21.5, 24, 26, 28.5],
        [420, 4.3, 5.5, 11, 12.7, 20, 23, 25, 28],
        [435, 2.5, 3, 10.5, 12, 18.5, 21.5, 24, 27],
        [450, 0, 1.3, 5.5, 7, 15, 18, 21, 24],
        [462, 0, 1.8, 2.6, 5.2, 12.5, 15.2, 18, 20.5],
        [475, 0, 3.8, 3.8, 4.2, 10.5, 13, 15.3, 17.6],
        [495, 1, 4, 4, 4, 11, 13.6, 15.5, 17.8],
        [510, 1.5, 4.5, 4.5, 4.5, 14, 17, 19, 21],
        [530, 2, 5, 5, 5, 16, 19, 21, 23],
        [548, 2.2, 4.4, 4.4, 4.4, 20, 22, 24, 26],
        [585, 1, 1.8, 1.8, 1.8, 20, 22, 24, 26],
      ],
    ),
    escape('left', 907, 928, 958, 995),
    escape('right', 1745, 1760, 1790, 1884),
    escape('left', 1952, 1963, 1980, 2000),
    escape('right', 2148, 2163, 2184, 2216),
    escape('right', 2599, 2611, 2632, 2651),
    escape('left', 2736, 2744, 2756, 2768),
    mural('right', 2722, 2768, plain(NAVY)),
    escape('right', 2943, 2965, 3016, 3031),
    escape('left', 3536, 3543, 3554, 3598),
    escape('left', 4268, 4284, 4300, 4311),
    // Turns 16 and 17: the yellow island and strips; yellow at the walls' feet up to turn 18.
    mural('left', 4311, 4345, plain(AMBER)),
    mural('right', 4286, 4640, plain(AMBER)),
    mural('left', 4440, 4629, plain(AMBER)),
    // Turns 18 and 19, then the pit wall behind its island.
    sweep(
      'right',
      [NAVY, WHITE, NAVY, WHITE, NAVY, WHITE, NAVY],
      [
        [4640, 2.5, 4, 11, 13, 14.5, 16],
        [4652, 3.2, 5.8, 13, 15.5, 17, 18.5],
        [4664, 3.5, 6.3, 14.3, 17, 18.3, 19.8],
        [4738, 3.5, 6.2, 14, 16.5, 18, 19.5],
        [4750, 2.9, 5.2, 10.5, 13, 14.5, 16],
        [4762, 2.2, 3.6, 8, 9.8, 11, 12.3],
        [4780, 1.9, 3.1, 6.4, 8.1, 9, 10],
        [4800, 1.5, 2.6, 5.2, 6.9, 7.6, 8.4],
        [4825, 1, 1.9, 3.9, 5.5, 6, 6.6],
        [4850, 0.5, 1.2, 2.4, 3.6, 4, 4.4],
        [4862, 0, 0.6, 1.8, 2.8, 3.4, 4],
      ],
    ),
    sweep('right', [AMBER, NAVY], [[4862, 0], [4880, 2.6], [4909, 2.6]]), // prettier-ignore
    sweep('left', [AMBER, NAVY], [[4725, 0.8], [4774, 0.8], [4780, 2.2], [4909, 2.2]]), // prettier-ignore
  ],
  build: (track: Track) => {
    const set = new PropSet();
    for (const [at, width, lean, pier] of FLYOVERS) {
      const place = across(track, at / LAP);
      const slant = Math.atan(lean);
      // Its x is the lap's right, its z back along it: leaning forward turns it left.
      const turned = { ...place, yaw: place.yaw + slant };
      const deck = { width: width * Math.cos(slant), length: 110, pier, height: 7 };
      set.put(turned, roadBridge('concrete', deck), [110, -width / 2, width / 2]);
    }
    for (const at of [1357, 1477, 1524, 4424]) {
      const place = across(track, at / LAP);
      set.put(place, footbridge(place.half, { steel: 'white', band: 'white', deck: 'concrete' }));
    }
    return set.put({ at: { x: 0, z: 0 }, yaw: 0, level: 0 }, andersonBridge(track, 2862, 2932));
  },
};
